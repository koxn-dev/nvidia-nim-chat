(function (root) {
  "use strict";

  const SEARCH_ENDPOINT = "https://s.jina.ai/";
  const READER_ENDPOINT = "https://r.jina.ai/";
  const MAX_QUERY_LENGTH = 400;
  const MAX_RESULTS = 8;
  const MAX_TEXT_LENGTH = 24000;
  const MAX_RESPONSE_BYTES = 1024 * 1024;
  const REQUEST_TIMEOUT_MS = 15000;
  const MAX_ATTEMPTS = 2;
  const MAX_AUTORETRY_DELAY_MS = 2500;
  const MAX_RETRY_AFTER_MS = 86400000;
  const CACHE_TTL_MS = 120000;
  const JAPANESE_PATTERN = /[ぁ-んァ-ヶ一-龠]/;
  const cache = new Map();

  function makeError(message, status, retryable, code) {
    const error = new Error(String(message || "検索に失敗しました。").slice(0, 700));
    if (status) error.status = status;
    if (typeof retryable === "boolean") error.retryable = retryable;
    if (code) error.code = String(code).slice(0, 80);
    return error;
  }

  function abortError() {
    const error = new Error("検索を中断しました。");
    error.name = "AbortError";
    error.retryable = false;
    return error;
  }

  function normalizeQuery(value) {
    const query = String(value || "").trim().replace(/\s+/g, " ");
    if (query.length < 2 || query.length > MAX_QUERY_LENGTH) {
      throw makeError("検索語は2〜400文字で指定してください。", 400, false);
    }
    return query;
  }

  function normalizeLimit(value, fallback = 6) {
    const limit = value === undefined || value === null ? fallback : Number(value);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
      throw makeError("検索件数は1〜8件で指定してください。", 400, false);
    }
    return limit;
  }

  function normalizeSearchType(value) {
    const type = String(value || "web").trim().toLowerCase();
    if (!["web", "news", "images"].includes(type)) {
      throw makeError("検索タイプはweb・news・imagesのいずれかです。", 400, false);
    }
    return type;
  }

  function normalizeRegion(value, fallback, label) {
    const result = String(value || fallback).trim().toLowerCase();
    if (!/^[a-z]{2}$/.test(result)) {
      throw makeError(label + "は2文字の国・言語コードで指定してください。", 400, false);
    }
    return result;
  }

  function normalizeSite(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    let url;
    try { url = new URL(raw); }
    catch (_) { throw makeError("siteはHTTPSの公開ドメインURLで指定してください。", 400, false); }
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash
      || (url.port && url.port !== "443") || isBlockedHost(url.hostname)) {
      throw makeError("siteはパスを含まないHTTPSの公開ドメインURLで指定してください。", 400, false);
    }
    return url.origin;
  }

  // API keys are reduced to a non-secret cache namespace; the raw key is never stored.
  function keyScope(value) {
    const input = String(value || "");
    let first = 2166136261;
    let second = 0x9e3779b9;
    for (let index = 0; index < input.length; index++) {
      const code = input.charCodeAt(index);
      first = Math.imul(first ^ code, 16777619);
      second = Math.imul(second ^ (code + index), 2246822519);
    }
    return (first >>> 0).toString(36) + "-" + (second >>> 0).toString(36);
  }

  function requireApiKey(value) {
    const key = String(value || "").trim();
    if (!key) throw makeError("Jina API Keyを設定画面で入力してください。", 401, false);
    if (key.length > 512 || /[\r\n]/.test(key)) {
      throw makeError("Jina API Keyの形式を確認してください。", 400, false);
    }
    return key;
  }

  function isBlockedHost(hostname) {
    const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
    const blockedSuffixes = [".localhost", ".local", ".localdomain", ".internal", ".intranet", ".private", ".corp", ".arpa", ".test", ".invalid", ".example", ".home", ".lan", ".onion"];
    return !host || host === "localhost" || !host.includes(".")
      || blockedSuffixes.some(suffix => host.endsWith(suffix))
      || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)
      || host.startsWith("[") || host.includes(":");
  }

  function safePublicHttpsUrl(value) {
    let url;
    try {
      url = new URL(String(value || "").trim());
    } catch (_) {
      throw makeError("有効なURLを指定してください。", 400, false);
    }
    if (url.protocol !== "https:") {
      throw makeError("URL取得はHTTPSの公開ページのみ対応します。", 400, false);
    }
    if (url.href.length > 4096) throw makeError("URLは4096文字以下で指定してください。", 400, false);
    if (url.username || url.password) {
      throw makeError("ユーザー名・パスワード付きURLには対応しません。", 400, false);
    }
    if (url.port && url.port !== "443") {
      throw makeError("HTTPSの標準ポート(443)以外は利用できません。", 400, false);
    }
    if (isBlockedHost(url.hostname)) {
      throw makeError("公開ドメインのURLを指定してください。IPアドレスやローカルURLには対応しません。", 400, false);
    }
    url.hash = "";
    return url;
  }

  function resultUrl(value) {
    try {
      const raw = String(value || "").trim();
      if (!raw || raw.length > 4096) return "";
      const url = new URL(raw);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
      if (isBlockedHost(url.hostname) || (url.port && url.port !== (url.protocol === "https:" ? "443" : "80"))) return "";
      url.hash = "";
      return url.href;
    } catch (_) {
      return "";
    }
  }

  function parseRetryAfter(value) {
    const raw = String(value || "").trim();
    if (!raw) return 0;
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(MAX_RETRY_AFTER_MS, seconds * 1000);
    const date = Date.parse(raw);
    return Number.isFinite(date) ? Math.max(0, Math.min(MAX_RETRY_AFTER_MS, date - Date.now())) : 0;
  }

  function sleep(ms, signal) {
    if (signal && signal.aborted) return Promise.reject(abortError());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(cleanupResolve, Math.max(0, ms));
      function cleanup() {
        clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
      }
      function cleanupResolve() { cleanup(); resolve(); }
      function onAbort() { cleanup(); reject(abortError()); }
      if (signal) {
        signal.addEventListener("abort", onAbort, { once: true });
        if (signal.aborted) onAbort();
      }
    });
  }

  async function readLimitedResponseText(response, label = "Jina API") {
    const declaredLength = Number(response.headers && response.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
      if (response.body) await response.body.cancel().catch(() => {});
      throw makeError(label + "の応答がサイズ上限（1 MiB）を超えています。", 413, false);
    }
    if (!response.body) {
      const raw = await response.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_RESPONSE_BYTES) {
        throw makeError(label + "の応答がサイズ上限（1 MiB）を超えています。", 413, false);
      }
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
        if (total > MAX_RESPONSE_BYTES) {
          await reader.cancel("Jina response exceeded 1 MiB.").catch(() => {});
          throw makeError(label + "の応答がサイズ上限（1 MiB）を超えています。", 413, false);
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

  function errorDetail(data, fallback) {
    if (!data || typeof data !== "object") return fallback;
    const error = data.error;
    if (typeof error === "string") return error;
    if (error && typeof error === "object") return error.message || error.detail || error.code || fallback;
    return data.detail || data.message || fallback;
  }

  function retryableStatus(status) {
    return status === 408 || status === 425 || status === 429 || (status >= 500 && status < 600);
  }

  async function requestText(url, init, label, signal) {
    let lastError = null;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      if (signal && signal.aborted) throw abortError();
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT_MS);
      const forwardAbort = () => controller.abort();
      if (signal) signal.addEventListener("abort", forwardAbort, { once: true });
      try {
        const response = await fetch(url, {
          ...init,
          mode: "cors",
          credentials: "omit",
          redirect: "follow",
          cache: "no-store",
          signal: controller.signal
        });
        const raw = await readLimitedResponseText(response, label);
        let data = null;
        try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
        if (!response.ok) {
          const status = response.status;
          const error = makeError(errorDetail(data, label + "がHTTP " + status + "を返しました。"), status, retryableStatus(status), data && (data.code || data.error_code));
          error.retryAfter = response.headers.get("Retry-After") || "";
          throw error;
        }
        if (!data || typeof data !== "object" || Array.isArray(data)) {
          throw makeError(label + "のJSON応答を解析できませんでした。", 502, false);
        }
        const providerStatus = Number(data.status);
        const providerCode = Number(data.code);
        if ((providerCode >= 400 && providerCode < 600) || providerStatus >= 40000) {
          const mappedProviderStatus = providerStatus >= 40000 ? Math.floor(providerStatus / 100) : 0;
          const status = providerCode >= 400 && providerCode < 600
            ? providerCode
            : (mappedProviderStatus >= 400 && mappedProviderStatus < 600 ? mappedProviderStatus : 502);
          throw makeError(errorDetail(data, label + "でエラーが発生しました。"), status, retryableStatus(status), data.code);
        }
        return data;
      } catch (caught) {
        if (signal && signal.aborted) throw abortError();
        let error = caught instanceof Error ? caught : new Error(String(caught));
        if (timedOut || error.name === "AbortError") {
          error = makeError(label + "が15秒でタイムアウトしました。", 504, true);
        } else if (error instanceof TypeError && typeof error.retryable !== "boolean") {
          error.retryable = true;
          error.failureKind = "network";
        }
        lastError = error;
        if (!error.retryable || attempt + 1 >= MAX_ATTEMPTS) throw error;
        const retryAfterMs = parseRetryAfter(error.retryAfter);
        if (retryAfterMs > MAX_AUTORETRY_DELAY_MS) {
          error.retryable = false;
          error.retryAfterMs = retryAfterMs;
          error.message += "（Jina APIの指定により約" + Math.ceil(retryAfterMs / 1000) + "秒後に再試行してください）";
          throw error;
        }
        const delay = retryAfterMs > 0 ? retryAfterMs : 300 * (attempt + 1);
        await sleep(delay, signal);
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", forwardAbort);
      }
    }
    throw lastError || makeError(label + "への接続に失敗しました。", 502, true);
  }

  async function requestJson(url, init, label, signal) {
    return requestText(url, init, label, signal);
  }

  function normalizeSearchResults(payload, limit, type = "web") {
    const data = payload && payload.data;
    const imagePayload = (data && data.images) || (payload && payload.images);
    let source = type === "images" && Array.isArray(imagePayload) ? imagePayload
      : type === "images" && imagePayload && typeof imagePayload === "object"
        ? Object.entries(imagePayload).map(([title, imageUrl]) => ({ title, imageUrl }))
      : Array.isArray(data) ? data
      : Array.isArray(payload && payload.results) ? payload.results
      : data && Array.isArray(data.results) ? data.results
      : data && Array.isArray(data.items) ? data.items
      : data && typeof data === "object" ? [data] : [];
    const seen = new Set();
    return source.map(item => {
      if (!item || typeof item !== "object") return null;
      const pageUrl = resultUrl(item.url || item.link || item.sourceUrl || item.source_url || item.pageUrl);
      const imageValue = item.imageUrl || item.image_url || item.thumbnailUrl || item.thumbnail_url
        || item.thumbnail || item.image || "";
      const rawImage = typeof imageValue === "string" ? imageValue
        : imageValue && typeof imageValue === "object" ? (imageValue.url || imageValue.src || imageValue.imageUrl || "") : "";
      let imageUrl = resultUrl(rawImage);
      let resolvedPageUrl = pageUrl;
      if (type === "images" && !imageUrl && pageUrl) {
        try {
          const pathname = new URL(pageUrl).pathname;
          if (/\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(pathname)) {
            imageUrl = pageUrl;
            resolvedPageUrl = "";
          }
        } catch (_) {}
      }
      const url = resolvedPageUrl || (type === "images" ? imageUrl : "");
      if (!url) return null;
      const dedupeKey = (type === "images" ? imageUrl || url : url).toLowerCase();
      if (seen.has(dedupeKey)) return null;
      seen.add(dedupeKey);
      const title = String(item.title || item.name || item.alt || url).trim().slice(0, 300);
      if (!title) return null;
      const snippet = String(item.description || item.snippet || item.content || item.text || "").trim().slice(0, 1600);
      const publishedDate = item.publishedTime || item.published_time || item.publishedDate || item.published_at || item.date || item.timestamp || null;
      let sourceName = String(item.siteName || item.site_name || item.source || "").trim();
      if (!sourceName) {
        try { sourceName = new URL(pageUrl || url).hostname; } catch (_) {}
      }
      const result = { title, url, snippet, publishedDate, source: sourceName || "Jina Search" };
      if (imageUrl) result.imageUrl = imageUrl;
      if (resolvedPageUrl && imageUrl && resolvedPageUrl !== imageUrl) result.sourceUrl = resolvedPageUrl;
      const width = Number(item.imageWidth || item.image_width || item.width);
      const height = Number(item.imageHeight || item.image_height || item.height);
      if (Number.isFinite(width) && width > 0) result.imageWidth = width;
      if (Number.isFinite(height) && height > 0) result.imageHeight = height;
      return result;
    }).filter(Boolean).slice(0, limit);
  }

  function cacheRead(key) {
    const entry = cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) { cache.delete(key); return null; }
    return {...JSON.parse(JSON.stringify(entry.value)), cached: true, cacheAgeMs: Math.max(0, Date.now() - entry.createdAt)};
  }

  function cacheWrite(key, value, ttlMs = CACHE_TTL_MS) {
    cache.delete(key);
    if (cache.size >= 64) cache.delete(cache.keys().next().value);
    cache.set(key, {value: JSON.parse(JSON.stringify(value)), createdAt: Date.now(), expiresAt: Date.now() + ttlMs});
  }

  async function search(options, signal, apiKey) {
    const body = options && typeof options === "object" ? options : {};
    const query = normalizeQuery(body.query);
    const limit = normalizeLimit(body.limit, 6);
    const type = normalizeSearchType(body.type);
    const site = normalizeSite(body.site);
    const gl = normalizeRegion(body.gl, "JP", "gl");
    const hl = normalizeRegion(body.hl, JAPANESE_PATTERN.test(query) ? "ja" : "en", "hl");
    const key = requireApiKey(apiKey);
    const cacheKey = "search|" + JSON.stringify({query:query.toLowerCase(),limit,type,site,gl,hl,keyScope:keyScope(key)});
    if (!(signal && signal.aborted)) {
      const cached = cacheRead(cacheKey);
      if (cached) return cached;
    }
    const url = new URL(SEARCH_ENDPOINT + encodeURIComponent(query));
    url.searchParams.set("num", String(limit));
    url.searchParams.set("type", type);
    if (site) url.searchParams.set("site", site);
    url.searchParams.set("gl", gl.toUpperCase());
    url.searchParams.set("hl", hl);
    const payload = await requestJson(url.href, {
      method: "GET",
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + key,
        "X-Respond-With": "no-content"
      }
    }, "Jina Search", signal);
    const results = normalizeSearchResults(payload, limit, type);
    const result = {
      ok: true,
      provider: "Jina Search (GitHub Pages direct)",
      query,
      type,
      site: site || null,
      fetchedAt: new Date().toISOString(),
      results,
      imageCount: type === "images" ? results.filter(item => item.imageUrl).length : undefined,
      empty: results.length === 0,
      note: results.length
        ? "検索結果は候補情報です。重要な主張はリンク先の本文と別の情報源でも確認してください。"
        : "該当する検索結果がありませんでした。別の表現・固有名詞・検索タイプで再検索してください。"
    };
    if (results.length) cacheWrite(cacheKey, result);
    else cacheWrite(cacheKey, result, 30000);
    return result;
  }

  async function fetchUrl(value, signal, apiKey) {
    const target = safePublicHttpsUrl(value);
    const key = requireApiKey(apiKey);
    const cacheKey = "reader|" + target.href + "|" + keyScope(key);
    if (!(signal && signal.aborted)) {
      const cached = cacheRead(cacheKey);
      if (cached) return cached;
    }
    const url = new URL(READER_ENDPOINT);
    url.searchParams.set("url", target.href);
    const payload = await requestJson(url.href, {
      method: "GET",
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + key,
        "X-Respond-With": "markdown",
        "X-Token-Budget": "8000"
      }
    }, "Jina Reader", signal);
    const data = payload.data && typeof payload.data === "object" ? payload.data : payload;
    const content = String(data.content || data.text || "").trim();
    if (!content) throw makeError("Jina Readerから本文テキストが返されませんでした。", 502, false);
    const result = {
      ok: true,
      provider: "Jina Reader (GitHub Pages direct)",
      requestedUrl: target.href,
      url: resultUrl(data.url) || target.href,
      contentType: "text/markdown",
      fetchedAt: new Date().toISOString(),
      text: content.slice(0, MAX_TEXT_LENGTH),
      truncated: content.length > MAX_TEXT_LENGTH
    };
    cacheWrite(cacheKey, result, 180000);
    return result;
  }

  root.NimJinaSearch = Object.freeze({
    search,
    fetchUrl,
    normalizeQuery,
    normalizeLimit,
    normalizeSearchType,
    normalizeSite,
    requireApiKey,
    safePublicHttpsUrl,
    normalizeSearchResults,
    readLimitedResponseText,
    clearCache: () => cache.clear()
  });
})(globalThis);
