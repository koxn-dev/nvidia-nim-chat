(function (root) {
  "use strict";

const MAX_QUERY_LENGTH = 400;
const MAX_SEARCH_RESULTS = 8;
const MAX_RESPONSE_BYTES = 900 * 1024;
const USER_AGENT = "NIM-Studio-Search/2.17.1 (+https://koxn-dev.github.io/nvidia-nim-chat/)";

function normalizeQuery(value) {
  const query = String(value || "").trim().replace(/\s+/g, " ");
  if (query.length < 2 || query.length > MAX_QUERY_LENGTH) {
    throw new Error("検索語は2〜400文字で指定してください。");
  }
  return query;
}

function normalizeLimit(value, fallback = 6) {
  if (value === undefined || value === null) return fallback;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_SEARCH_RESULTS) {
    throw new Error("検索件数は1〜8件で指定してください。");
  }
  return limit;
}

function decodeHtml(value) {
  return String(value || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#([0-9]+);/g, (_, code) => String.fromCodePoint(parseInt(code, 10)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function htmlToText(value) {
  return decodeHtml(String(value || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?，。；：！？])/g, "$1")
    .trim();
}

function safeResultUrl(value) {
  try {
    const url = new URL(String(value || ""));
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const blockedSuffixes = [".localhost", ".local", ".localdomain", ".internal", ".intranet", ".private", ".corp", ".arpa", ".test", ".invalid", ".example", ".home", ".lan", ".onion"];
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    if (!host || !host.includes(".") || host === "localhost" || blockedSuffixes.some(suffix => host.endsWith(suffix))) return "";
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.startsWith("[") || host.includes(":")) return "";
    if (url.port && url.port !== (url.protocol === "https:" ? "443" : "80")) return "";
    url.hash = "";
    return url.href;
  } catch (_) {
    return "";
  }
}

async function readLimited(response, maxBytes = MAX_RESPONSE_BYTES) {
  if (!response.body) {
    const raw = await response.text();
    if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new Error("検索プロバイダーの応答がサイズ上限を超えました。");
    return raw;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("Search response exceeded the size limit.").catch(() => {});
        throw new Error("検索プロバイダーの応答がサイズ上限を超えました。");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

async function requestText(url, init = {}, maxBytes = MAX_RESPONSE_BYTES) {
  const maxAttempts = 2;
  let lastError = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const parentSignal = init.signal;
    const forwardAbort = () => controller.abort();
    if (parentSignal) {
      if (parentSignal.aborted) controller.abort();
      else parentSignal.addEventListener("abort", forwardAbort, { once: true });
    }
    try {
      if (parentSignal && parentSignal.aborted) {
        const aborted = new Error("検索を中断しました。");
        aborted.name = "AbortError";
        throw aborted;
      }
      const response = await fetch(url, {
        ...init,
        mode: "cors",
        credentials: "omit",
        redirect: "follow",
        signal: controller.signal,
        headers: { "Accept": "application/json", ...(init.headers || {}) }
      });
      if (response.status >= 300 && response.status < 400) {
        if (response.body) await response.body.cancel().catch(() => {});
        const error = new Error("検索プロバイダーが予期しないリダイレクトを返しました。");
        error.status = 502;
        error.retryable = false;
        throw error;
      }
      if (!response.ok) {
        const error = new Error("検索プロバイダーがHTTP " + response.status + "を返しました。");
        error.status = response.status;
        error.retryAfter = response.headers.get("Retry-After") || "";
        throw error;
      }
      return await readLimited(response, maxBytes);
    } catch (error) {
      if (parentSignal && parentSignal.aborted) throw error;
      lastError = error && error.name === "AbortError"
        ? Object.assign(new Error("検索がタイムアウトしました。"), { status: 504, retryable: true })
        : error;
      const status = Number(lastError && lastError.status);
      const retryable = typeof lastError.retryable === "boolean" ? lastError.retryable
        : status === 408 || status === 425 || status === 429 || status >= 500
          || (!status && (lastError instanceof TypeError || /network|fetch failed|接続|タイムアウト/i.test(String(lastError && lastError.message || ""))));
      if (!retryable || attempt + 1 >= maxAttempts) throw lastError;
      const retryAfterRaw = String(lastError.retryAfter || "").trim();
      const retryAfterSeconds = Number(retryAfterRaw);
      const retryAfterDate = Date.parse(retryAfterRaw);
      const retryAfterMs = Number.isFinite(retryAfterSeconds) && retryAfterRaw !== ""
        ? retryAfterSeconds * 1000
        : (Number.isFinite(retryAfterDate) ? Math.max(0, retryAfterDate - Date.now()) : 0);
      const delayMs = Math.min(2500, retryAfterMs || 300 * (attempt + 1));
      await new Promise(resolve => setTimeout(resolve, delayMs));
    } finally {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener("abort", forwardAbort);
    }
  }
  throw lastError || new Error("検索プロバイダーへの接続に失敗しました。");
}

async function requestJson(url, init = {}, maxBytes = MAX_RESPONSE_BYTES) {
  const text = await requestText(url, init, maxBytes);
  try {
    return JSON.parse(text);
  } catch (_) {
    throw new Error("検索プロバイダーのJSON応答を解析できませんでした。");
  }
}

function unwrapDuckDuckGoUrl(value) {
  const url = safeResultUrl(value);
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (parsed.hostname.endsWith("duckduckgo.com") && parsed.pathname === "/l/") {
      return safeResultUrl(parsed.searchParams.get("uddg") || "");
    }
  } catch (_) {}
  return url;
}

function parseDuckDuckGoResults(html, limit) {
  const links = [];
  const linkPattern = /<a\b(?=[^>]*\bclass=["'][^"']*\bresult__a\b[^"']*["'])([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = linkPattern.exec(html)) && links.length < limit) {
    const href = (match[1].match(/\bhref=["']([^"']+)["']/i) || [])[1] || "";
    const title = htmlToText(match[2]);
    const url = unwrapDuckDuckGoUrl(href);
    if (url && title.length > 1) links.push({ title, url, snippet: "" });
  }
  const snippets = [];
  const snippetPattern = /<(?:a|div)[^>]*class=["'][^"']*\bresult__snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div)>/gi;
  while ((match = snippetPattern.exec(html)) && snippets.length < limit) {
    snippets.push(htmlToText(match[1]));
  }
  return links.map((item, index) => ({ ...item, snippet: snippets[index] || "" }));
}


let crossrefQueue = Promise.resolve();
let crossrefLastStarted = 0;
const RESULT_CACHE_TTL_MS = 120000;
const resultCache = new Map();

function abortableDelay(ms, signal) {
  if (signal && signal.aborted) {
    const error = new Error("検索を中断しました。");
    error.name = "AbortError";
    return Promise.reject(error);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, ms);
    function cleanup() {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
    function done() { cleanup(); resolve(); }
    function onAbort() {
      cleanup();
      const error = new Error("検索を中断しました。");
      error.name = "AbortError";
      reject(error);
    }
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function requestCrossrefJson(url, signal) {
  const run = async () => {
    if (signal && signal.aborted) {
      const error = new Error("検索を中断しました。");
      error.name = "AbortError";
      throw error;
    }
    const waitMs = Math.max(0, 1100 - (Date.now() - crossrefLastStarted));
    if (waitMs) await abortableDelay(waitMs, signal);
    crossrefLastStarted = Date.now();
    return requestJson(url, { signal });
  };
  const pending = crossrefQueue.then(run, run);
  crossrefQueue = pending.catch(() => {});
  return pending;
}

function readCachedResult(key) {
  const entry = resultCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    resultCache.delete(key);
    return null;
  }
  return {...JSON.parse(JSON.stringify(entry.value)), cached: true, cacheAgeMs: Math.max(0, Date.now() - entry.createdAt)};
}

function writeCachedResult(key, value) {
  resultCache.delete(key);
  if (resultCache.size >= 64) resultCache.delete(resultCache.keys().next().value);
  resultCache.set(key, {value: JSON.parse(JSON.stringify(value)), createdAt: Date.now(), expiresAt: Date.now() + RESULT_CACHE_TTL_MS});
}

function normalizedPaperTitle(value) {
  return String(value || "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function openAlexWork(item) {
  const authors = Array.isArray(item.authorships)
    ? item.authorships.slice(0, 6).map(entry => entry.author && entry.author.display_name).filter(Boolean)
    : [];
  const doiValue = String(item.doi || "").replace(/^https?:\/\/doi\.org\//i, "");
  const oaUrl = item.open_access && item.open_access.oa_url ? safeResultUrl(item.open_access.oa_url) : "";
  const landing = item.primary_location && item.primary_location.landing_page_url
    ? safeResultUrl(item.primary_location.landing_page_url)
    : "";
  return {
    title: String(item.title || "").slice(0, 500),
    year: item.publication_year || null,
    publicationDate: item.publication_date || null,
    authors,
    doi: doiValue || null,
    url: doiValue ? "https://doi.org/" + doiValue : (landing || oaUrl || ""),
    openAccessUrl: oaUrl || null,
    venue: item.primary_location && item.primary_location.source
      ? String(item.primary_location.source.display_name || "").slice(0, 200)
      : null,
    citations: Number.isFinite(item.cited_by_count) ? item.cited_by_count : null,
    type: item.type || null,
    sources: ["OpenAlex"]
  };
}

function crossrefWork(item) {
  const dateParts = item.published && item.published["date-parts"] && item.published["date-parts"][0];
  const year = Array.isArray(dateParts) && dateParts.length ? Number(dateParts[0]) : null;
  const doi = String(item.DOI || "").trim();
  const authors = Array.isArray(item.author)
    ? item.author.slice(0, 6).map(author => [author.given, author.family].filter(Boolean).join(" ")).filter(Boolean)
    : [];
  return {
    title: String(Array.isArray(item.title) ? item.title[0] || "" : item.title || "").slice(0, 500),
    year: Number.isFinite(year) ? year : null,
    publicationDate: Array.isArray(dateParts) && dateParts.length
      ? dateParts.map(part => String(part).padStart(2, "0")).join("-")
      : null,
    authors,
    doi: doi || null,
    url: doi ? "https://doi.org/" + doi : safeResultUrl(item.URL),
    openAccessUrl: null,
    venue: Array.isArray(item["container-title"]) ? item["container-title"][0] || null : null,
    publisher: item.publisher || null,
    citations: Number.isFinite(item["is-referenced-by-count"]) ? item["is-referenced-by-count"] : null,
    type: item.type || null,
    sources: ["Crossref"]
  };
}

function mergePaperResults(openAlexItems, crossrefItems, limit) {
  const open = openAlexItems.map(openAlexWork);
  const cross = crossrefItems.map(crossrefWork);
  const ordered = [];
  const maxLength = Math.max(open.length, cross.length);
  for (let index = 0; index < maxLength; index++) {
    if (open[index]) ordered.push(open[index]);
    if (cross[index]) ordered.push(cross[index]);
  }
  const merged = [];
  const byDoi = new Map();
  const byTitle = new Map();
  for (const item of ordered) {
    if (!item.title) continue;
    const doiKey = item.doi ? String(item.doi).replace(/^https?:\/\/doi\.org\//i, "").toLowerCase() : "";
    const titleKey = normalizedPaperTitle(item.title);
    const existing = (doiKey && byDoi.get(doiKey)) || (titleKey && byTitle.get(titleKey));
    if (!existing) {
      merged.push(item);
      if (doiKey) byDoi.set(doiKey, item);
      if (titleKey) byTitle.set(titleKey, item);
      continue;
    }
    existing.sources = Array.from(new Set([...existing.sources, ...item.sources]));
    for (const field of ["year", "publicationDate", "doi", "url", "openAccessUrl", "venue", "publisher", "citations", "type"]) {
      if ((existing[field] === null || existing[field] === undefined || existing[field] === "") && item[field] !== null && item[field] !== undefined && item[field] !== "") {
        existing[field] = item[field];
      }
    }
    if (!existing.authors.length && item.authors.length) existing.authors = item.authors;
    if (existing.doi) byDoi.set(String(existing.doi).replace(/^https?:\/\/doi\.org\//i, "").toLowerCase(), existing);
    if (titleKey) byTitle.set(titleKey, existing);
  }
  return merged.slice(0, limit);
}

async function searchPapersUncached(body, signal) {
  const query = normalizeQuery(body.query);
  const limit = normalizeLimit(body.limit, 6);
  const currentYear = new Date().getUTCFullYear();
  const yearFrom = body.year_from === undefined ? null : Number(body.year_from);
  const yearTo = body.year_to === undefined ? null : Number(body.year_to);
  if (yearFrom !== null && (!Number.isInteger(yearFrom) || yearFrom < 1800 || yearFrom > currentYear + 1)) {
    throw new Error("year_fromは1800〜翌年の整数で指定してください。");
  }
  if (yearTo !== null && (!Number.isInteger(yearTo) || yearTo < 1800 || yearTo > currentYear + 1)) {
    throw new Error("year_toは1800〜翌年の整数で指定してください。");
  }
  if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) throw new Error("year_fromはyear_to以下にしてください。");

  const openAlexUrl = new URL("https://api.openalex.org/works");
  openAlexUrl.searchParams.set("search", query);
  openAlexUrl.searchParams.set("per_page", String(limit));
  openAlexUrl.searchParams.set("sort", "relevance_score:desc");
  openAlexUrl.searchParams.set("select", "id,doi,title,publication_year,publication_date,cited_by_count,authorships,primary_location,open_access,type");
  if (yearFrom !== null || yearTo !== null) {
    const filters = [];
    if (yearFrom !== null) filters.push("from_publication_date:" + yearFrom + "-01-01");
    if (yearTo !== null) filters.push("to_publication_date:" + yearTo + "-12-31");
    openAlexUrl.searchParams.set("filter", filters.join(","));
  }

  const crossrefUrl = new URL("https://api.crossref.org/works");
  crossrefUrl.searchParams.set("query.bibliographic", query);
  crossrefUrl.searchParams.set("rows", String(limit));
  crossrefUrl.searchParams.set("select", "DOI,title,author,published,container-title,publisher,type,is-referenced-by-count,URL");
  if (yearFrom !== null || yearTo !== null) {
    const filters = [];
    if (yearFrom !== null) filters.push("from-pub-date:" + yearFrom + "-01-01");
    if (yearTo !== null) filters.push("until-pub-date:" + yearTo + "-12-31");
    crossrefUrl.searchParams.set("filter", filters.join(","));
  }

  const settled = await Promise.allSettled([
    requestJson(openAlexUrl.href, { signal }),
    requestCrossrefJson(crossrefUrl.href, signal)
  ]);
  const openAlex = settled[0].status === "fulfilled" ? settled[0].value : null;
  const crossref = settled[1].status === "fulfilled" ? settled[1].value : null;
  const openItems = openAlex && Array.isArray(openAlex.results) ? openAlex.results : [];
  const crossItems = crossref && crossref.message && Array.isArray(crossref.message.items) ? crossref.message.items : [];
  const results = mergePaperResults(openItems, crossItems, limit);
  const providerStatus = { openAlex: settled[0].status === "fulfilled" ? "ok" : "failed",
    crossref: settled[1].status === "fulfilled" ? "ok" : "failed" };
  const warnings = settled.map((item, index) => item.status === "rejected"
    ? (index === 0 ? "OpenAlex" : "Crossref") + ": " + String(item.reason && item.reason.message || "接続に失敗").slice(0, 240) : null).filter(Boolean);
  if (!results.length) {
    const failures = settled.filter(item => item.status === "rejected").map(item => item.reason).filter(Boolean);
    const errors = failures.map(error => error && error.message).filter(Boolean);
    if (errors.length) {
      const error = new Error("論文データベースに接続できませんでした: " + errors.join(" / "));
      const statuses = failures.map(item => Number(item && item.status)).filter(Boolean);
      error.status = statuses[0] || 502;
      error.retryable = failures.some(item => item && item.retryable === true
        || [408,425,429].includes(Number(item && item.status))
        || Number(item && item.status) >= 500
        || (!Number(item && item.status) && item instanceof TypeError));
      throw error;
    }
    return { provider: "OpenAlex + Crossref", transport: "GitHub Pages direct", providerStatus, query, filters: { yearFrom, yearTo },
      fetchedAt: new Date().toISOString(), warnings, empty: true, results: [] };
  }
  return { provider: "OpenAlex + Crossref", transport: "GitHub Pages direct", providerStatus, query, filters: { yearFrom, yearTo },
    fetchedAt: new Date().toISOString(), warnings, results };
}

async function searchWikipediaUncached(body, signal) {
  const query = normalizeQuery(body.query);
  const limit = normalizeLimit(body.limit, 5);
  const requestedLanguage = String(body.language || "auto").toLowerCase();
  if (!["auto", "ja", "en"].includes(requestedLanguage)) throw new Error("Wikipediaのlanguageはauto・ja・enのいずれかです。");
  const language = requestedLanguage === "auto"
    ? (/[\u3040-\u30ff\u3400-\u9fff]/.test(query) ? "ja" : "en")
    : requestedLanguage;
  const api = "https://" + language + ".wikipedia.org/w/api.php";
  const searchUrl = new URL(api);
  Object.entries({
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: String(limit),
    srprop: "snippet|timestamp",
    origin: "*",
    format: "json",
    formatversion: "2",
    utf8: "1"
  }).forEach(([key, value]) => searchUrl.searchParams.set(key, value));

  const searchData = await requestJson(searchUrl.href, {
    headers: { "Accept": "application/json" },
    signal
  }, 350 * 1024);
  const hits = searchData.query && Array.isArray(searchData.query.search) ? searchData.query.search : [];
  if (!hits.length) return { provider: "Wikipedia (" + language + ")", transport: "GitHub Pages direct", query, language, fetchedAt: new Date().toISOString(), results: [] };

  const detailsUrl = new URL(api);
  Object.entries({
    action: "query",
    prop: "extracts|info",
    exintro: "1",
    explaintext: "1",
    exchars: "1800",
    inprop: "url",
    pageids: hits.map(item => item.pageid).join("|"),
    origin: "*",
    format: "json",
    formatversion: "2",
    utf8: "1"
  }).forEach(([key, value]) => detailsUrl.searchParams.set(key, value));
  const detailsData = await requestJson(detailsUrl.href, {
    headers: { "Accept": "application/json" },
    signal
  }, 450 * 1024);
  const pages = detailsData.query && Array.isArray(detailsData.query.pages) ? detailsData.query.pages : [];
  const pageMap = new Map(pages.map(page => [page.pageid, page]));
  const results = hits.map(hit => {
    const page = pageMap.get(hit.pageid) || {};
    return {
      title: String(hit.title || page.title || "").slice(0, 300),
      url: safeResultUrl(page.fullurl) || "https://" + language + ".wikipedia.org/wiki/" + encodeURIComponent(String(hit.title || "").replace(/ /g, "_")),
      snippet: htmlToText(hit.snippet || "").slice(0, 600),
      extract: String(page.extract || "").slice(0, 1800),
      timestamp: hit.timestamp || null,
      pageId: hit.pageid,
      language,
      source: "Wikipedia"
    };
  }).filter(item => item.title && item.url);
  return {
    provider: "Wikipedia (" + language + ")",
    transport: "GitHub Pages direct",
    query,
    language,
    fetchedAt: new Date().toISOString(),
    results
  };
}


async function searchPapers(body, signal) {
  const options = body && typeof body === "object" ? body : {};
  const query = normalizeQuery(options.query);
  const limit = normalizeLimit(options.limit, 6);
  const key = "papers|" + JSON.stringify([query.toLowerCase(), limit, options.year_from ?? null, options.year_to ?? null]);
  if (!(signal && signal.aborted)) {
    const cached = readCachedResult(key);
    if (cached) return cached;
  }
  const result = await searchPapersUncached(options, signal);
  if (result.results.length) writeCachedResult(key, result);
  return result;
}

async function searchWikipedia(body, signal) {
  const options = body && typeof body === "object" ? body : {};
  const query = normalizeQuery(options.query);
  const limit = normalizeLimit(options.limit, 5);
  const language = String(options.language || "auto").toLowerCase();
  if (!["auto", "ja", "en"].includes(language)) throw new Error("Wikipediaのlanguageはauto・ja・enのいずれかです。");
  const key = "wikipedia|" + JSON.stringify([query.toLowerCase(), limit, language]);
  if (!(signal && signal.aborted)) {
    const cached = readCachedResult(key);
    if (cached) return cached;
  }
  const result = await searchWikipediaUncached(options, signal);
  if (result.results.length) writeCachedResult(key, result);
  return result;
}

  async function searchPapersDirect(body, signal) {
    return searchPapers(body, signal);
  }
  async function searchWikipediaDirect(body, signal) {
    return searchWikipedia(body, signal);
  }
  root.NimResearchSearch = Object.freeze({
    searchPapers: searchPapersDirect,
    searchWikipedia: searchWikipediaDirect,
    internals: Object.freeze({ normalizeQuery, normalizeLimit, htmlToText, safeResultUrl, mergePaperResults, requestText, requestCrossrefJson }),
    clearCache: () => resultCache.clear()
  });
})(globalThis);
