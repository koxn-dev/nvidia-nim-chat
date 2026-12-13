(function (root) {
  "use strict";

  const MAX_QUERY_LENGTH = 400;
  const MAX_OUTPUT_CHARS = 22000;

  function cleanQuery(value, jina) {
    if (!jina || typeof jina.normalizeQuery !== "function") {
      throw new Error("Jina Searchクライアントが正しく読み込まれていません。");
    }
    return jina.normalizeQuery(value);
  }

  function contextualQuery(value, context, jina) {
    const query = cleanQuery(value, jina);
    const suffix = String(context || "").trim().replace(/\s+/g, " ");
    if (!suffix) return query;
    if (suffix.length + 3 > MAX_QUERY_LENGTH) throw new Error("Jina Searchの検索条件が長すぎます。");
    const maxBaseLength = MAX_QUERY_LENGTH - suffix.length - 1;
    if (query.length <= maxBaseLength) return query + " " + suffix;
    let base = query.slice(0, maxBaseLength);
    const cut = Math.max(base.lastIndexOf(" "), base.lastIndexOf("。"), base.lastIndexOf("、"), base.lastIndexOf(";"), base.lastIndexOf("；"));
    if (cut >= Math.floor(maxBaseLength * 0.55)) base = base.slice(0, cut);
    return base.trim() + " " + suffix;
  }

  function validateYearFilters(args) {
    const currentYear = new Date().getUTCFullYear();
    const from = args.year_from === undefined ? null : Number(args.year_from);
    const to = args.year_to === undefined ? null : Number(args.year_to);
    for (const [name, year] of [["year_from", from], ["year_to", to]]) {
      if (year !== null && (!Number.isInteger(year) || year < 1800 || year > currentYear + 1)) {
        throw new Error(name + "は1800〜翌年の整数で指定してください。");
      }
    }
    if (from !== null && to !== null && from > to) throw new Error("year_fromはyear_to以下にしてください。");
    return { yearFrom: from, yearTo: to };
  }

  function wikipediaLanguage(value, query) {
    const requested = String(value || "auto").trim().toLowerCase();
    if (!["auto", "ja", "en"].includes(requested)) throw new Error("Wikipediaのlanguageはauto・ja・enのいずれかです。");
    if (requested !== "auto") return requested;
    return /[\u3040-\u30ff\u3400-\u9fff]/.test(query) ? "ja" : "en";
  }

  function isWikipediaResult(item, language) {
    try {
      const url = new URL(String(item && item.url || ""));
      return url.protocol === "https:" && url.hostname.toLowerCase() === language + ".wikipedia.org";
    } catch (_) {
      return false;
    }
  }

  function warningText(error) {
    return String(error && error.message || error || "補完情報を取得できませんでした。")
      .replace(/\s+/g, " ").slice(0, 240);
  }

  function compactResult(item, mode = "web", snippetLimit = 650, urlLimit = 1400) {
    if (!item || typeof item !== "object") return null;
    const out = {};
    if (item.title) out.title = String(item.title).trim().slice(0, 220);
    for (const key of ["url", "sourceUrl", "imageUrl", "openAccessUrl"]) {
      const value = String(item[key] || "").trim();
      if (value && value.length <= urlLimit) out[key] = value;
    }
    if (mode !== "images" && item.snippet) out.snippet = String(item.snippet).slice(0, snippetLimit);
    if (item.publishedDate) out.publishedDate = String(item.publishedDate).slice(0, 80);
    if (item.source) out.source = String(item.source).slice(0, 120);
    for (const key of ["imageWidth", "imageHeight"]) {
      if (Number.isFinite(item[key])) out[key] = item[key];
    }
    return out;
  }

  function compactMetadata(item, urlLimit = 1200) {
    if (!item || typeof item !== "object") return null;
    const out = {};
    if (item.title) out.title = String(item.title).slice(0, 220);
    if (item.year !== null && item.year !== undefined) out.year = item.year;
    if (item.publicationDate) out.publicationDate = String(item.publicationDate).slice(0, 40);
    if (Array.isArray(item.authors)) out.authors = item.authors.slice(0, 5).map(name => String(name).slice(0, 100));
    if (item.doi) out.doi = String(item.doi).slice(0, 300);
    for (const key of ["url", "openAccessUrl"]) {
      const value = String(item[key] || "");
      if (value && value.length <= urlLimit) out[key] = value;
    }
    for (const key of ["venue", "publisher", "type"]) if (item[key]) out[key] = String(item[key]).slice(0, 140);
    if (item.citations !== null && item.citations !== undefined) out.citations = item.citations;
    if (Array.isArray(item.sources)) out.sources = item.sources.slice(0, 3);
    return out;
  }

  function serializeResult(payload, maxChars = MAX_OUTPUT_CHARS) {
    const source = payload && typeof payload === "object" ? payload : { error: "検索結果が不正です。" };
    const mode = source.type === "images" ? "images" : "web";
    const take = (value, count) => Array.isArray(value) ? value.slice(0, count) : [];
    const output = {
      ok: source.ok !== false,
      provider: String(source.provider || source.searchProvider || "Jina Search"),
      query: String(source.query || "").slice(0, MAX_QUERY_LENGTH)
    };
    for (const key of ["type", "language", "site", "empty", "cached", "scopeMatched", "fetchedAt", "note", "imageCount"]) {
      if (source[key] !== undefined && source[key] !== null) {
        output[key] = typeof source[key] === "string" ? source[key].slice(0, 800) : source[key];
      }
    }
    if (source.primarySearch && typeof source.primarySearch === "object") {
      output.primarySearch = {
        provider: String(source.primarySearch.provider || "Jina Search").slice(0, 100),
        query: String(source.primarySearch.query || "").slice(0, MAX_QUERY_LENGTH),
        type: source.primarySearch.type || "web",
        empty: source.primarySearch.empty === true,
        cached: source.primarySearch.cached === true,
        results: take(source.primarySearch.results, 6).map(item => compactResult(item, "web", 500)).filter(Boolean)
      };
    }
    if (source.metadataEnrichment && typeof source.metadataEnrichment === "object") {
      const metadata = source.metadataEnrichment;
      output.metadataEnrichment = {
        provider: String(metadata.provider || "OpenAlex + Crossref").slice(0, 100),
        providerStatus: metadata.providerStatus || undefined,
        filters: metadata.filters || undefined,
        warnings: take(metadata.warnings, 4).map(item => String(item).slice(0, 240)),
        results: take(metadata.results, 5).map(item => compactMetadata(item)).filter(Boolean),
        empty: metadata.empty === true
      };
    }
    if (Array.isArray(source.results)) {
      output.results = take(source.results, 8).map(item => compactResult(item, mode, mode === "images" ? 160 : 650, 1200)).filter(Boolean);
    }
    if (Array.isArray(source.unscopedCandidates) && source.unscopedCandidates.length) {
      output.unscopedCandidates = take(source.unscopedCandidates, 3).map(item => compactResult(item, "web", 240, 900)).filter(Boolean);
    }
    if (source.article && typeof source.article === "object") {
      output.article = {
        title: String(source.article.title || "").slice(0, 220),
        url: String(source.article.url || "").length <= 1400 ? String(source.article.url || "") : "",
        provider: String(source.article.provider || "Jina Reader").slice(0, 100),
        text: String(source.article.text || "").slice(0, 5200),
        truncated: Boolean(source.article.truncated)
      };
    }
    if (Array.isArray(source.warnings) && source.warnings.length) {
      output.warnings = take(source.warnings, 5).map(item => String(item).slice(0, 240));
    }
    let json = JSON.stringify(output);
    if (json.length <= maxChars) return json;

    output.truncated = true;
    if (output.primarySearch) {
      output.primarySearch.results = output.primarySearch.results.slice(0, 4);
      output.primarySearch.results.forEach(item => { if (item.snippet) item.snippet = item.snippet.slice(0, 220); });
    }
    if (output.metadataEnrichment) output.metadataEnrichment.results = output.metadataEnrichment.results.slice(0, 3);
    if (output.results) {
      output.results = output.results.slice(0, 4);
      output.results.forEach(item => { if (item.snippet) item.snippet = item.snippet.slice(0, 220); });
    }
    if (output.unscopedCandidates) output.unscopedCandidates = output.unscopedCandidates.slice(0, 2);
    if (output.article) output.article.text = output.article.text.slice(0, 2400);
    json = JSON.stringify(output);
    if (json.length <= maxChars) return json;

    const fallbackResults = source.primarySearch && Array.isArray(source.primarySearch.results)
      ? source.primarySearch.results : (Array.isArray(source.results) ? source.results : []);
    const minimal = {
      ok: source.ok !== false,
      provider: String(source.provider || "Jina Search").slice(0, 100),
      query: String(source.query || "").slice(0, MAX_QUERY_LENGTH),
      truncated: true,
      results: take(fallbackResults, 4).map(item => compactResult(item, mode, 100, 600)).filter(Boolean),
      note: "検索結果が大きいため、主要項目だけを返しました。必要なURLを指定して追加取得してください。"
    };
    if (source.metadataEnrichment && Array.isArray(source.metadataEnrichment.results)) {
      minimal.metadata = take(source.metadataEnrichment.results, 3).map(item => compactMetadata(item, 600)).filter(Boolean);
    }
    json = JSON.stringify(minimal);
    if (json.length <= maxChars) return json;
    return JSON.stringify({ ok: false, query: String(source.query || "").slice(0, 400), truncated: true, error: "検索結果が出力上限を超えました。検索件数を減らして再試行してください。" });
  }

  async function execute(toolName, args, dependencies) {
    const input = args && typeof args === "object" && !Array.isArray(args) ? args : {};
    const deps = dependencies && typeof dependencies === "object" ? dependencies : {};
    const jina = deps.jina;
    const research = deps.research;
    const signal = deps.signal;
    const apiKey = deps.apiKey;
    if (!jina || typeof jina.search !== "function" || typeof jina.fetchUrl !== "function") {
      throw new Error("Jina Search／Readerクライアントが読み込まれていません。ページを再読み込みしてください。");
    }
    if (!["search_web", "search_papers", "search_wikipedia"].includes(toolName)) {
      throw new Error("未対応の検索ツールです: " + String(toolName || ""));
    }

    const query = cleanQuery(input.query, jina);
    const limit = jina.normalizeLimit(input.limit, 6);

    if (toolName === "search_web") {
      const type = typeof jina.normalizeSearchType === "function" ? jina.normalizeSearchType(input.type) : (input.type || "web");
      return jina.search({ query, limit, type }, signal, apiKey);
    }

    if (toolName === "search_papers") {
      const filters = validateYearFilters(input);
      const primaryQuery = contextualQuery(query, "research paper scholarly article", jina);
      const primarySearch = await jina.search({ query: primaryQuery, limit, type: "web" }, signal, apiKey);
      let metadataEnrichment = null;
      const warnings = [];
      if (research && typeof research.searchPapers === "function") {
        try {
          metadataEnrichment = await research.searchPapers({
            query, limit, year_from: input.year_from, year_to: input.year_to
          }, signal);
        } catch (error) {
          if ((signal && signal.aborted) || (error && error.name === "AbortError")) throw error;
          warnings.push("書誌情報の補完（OpenAlex／Crossref）: " + warningText(error));
        }
      } else {
        warnings.push("書誌情報の補完クライアントが利用できません。");
      }
      return {
        ok: true,
        provider: "Jina Search (primary) + OpenAlex/Crossref (metadata enrichment)",
        searchProvider: "Jina Search",
        query, filters, primarySearch, metadataEnrichment, warnings,
        note: "Jina Searchが論文候補の発見元です。OpenAlex／Crossrefは書誌情報の補完専用です。出版年の指定は書誌情報側に適用し、JinaのWeb候補では日付が不明な資料も含まれる場合があります。"
      };
    }

    const language = wikipediaLanguage(input.language, query);
    const site = "https://" + language + ".wikipedia.org";
    const primarySearch = await jina.search({ query, limit, type: "web", site, hl: language }, signal, apiKey);
    const results = (Array.isArray(primarySearch.results) ? primarySearch.results : [])
      .filter(item => isWikipediaResult(item, language));
    let article = null;
    const warnings = [];
    if (results.length) {
      try {
        const page = await jina.fetchUrl(results[0].url, signal, apiKey);
        article = {
          title: results[0].title,
          url: page.url || results[0].url,
          provider: "Jina Reader",
          fetchedAt: page.fetchedAt,
          text: String(page.text || "").slice(0, 10000),
          truncated: Boolean(page.truncated)
        };
      } catch (error) {
        if ((signal && signal.aborted) || (error && error.name === "AbortError")) throw error;
        warnings.push("記事本文の取得（Jina Reader）: " + warningText(error));
      }
    }
    return {
      ok: true,
      provider: "Jina Search + Jina Reader",
      searchProvider: "Jina Search",
      query, language, site, results,
      unscopedCandidates: results.length ? [] : (Array.isArray(primarySearch.results) ? primarySearch.results : []),
      scopeMatched: results.length > 0, article, warnings,
      note: results.length
        ? "Wikipediaの記事候補はJina Search、本文はJina Readerで取得しています。重要な記述は記事内の出典や独立した資料でも確認してください。"
        : "Jina Searchは成功しましたが、指定言語のWikipediaドメインに一致する記事候補はありませんでした。返却候補はWikipedia記事として確認できていません。"
    };
  }

  root.NimJinaSearchRouter = Object.freeze({
    execute,
    contextualQuery,
    wikipediaLanguage,
    isWikipediaResult,
    serializeResult,
    compactResult,
    compactMetadata
  });
})(globalThis);
