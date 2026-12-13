(function (root) {
  "use strict";

  const SEARCH_ENDPOINT = "https://s.jina.ai/";
  const READER_ENDPOINT = "https://r.jina.ai/";
  const MAX_QUERY_LENGTH = 400;
  const MAX_RESULTS = 8;
  const MAX_TEXT_LENGTH = 24000;
  const MAX_RESPONSE_BYTES = 1024 * 1024;
  const JAPANESE_PATTERN = /[ぁ-んァ-ヶ一-龠]/;

  function makeError(message, status, retryable) {
    const error = new Error(message);
    if (status) error.status = status;
    if (typeof retryable === "boolean") error.retryable = retryable;
    return error;
  }

  function normalizeQuery(value) {
    const query = String(value || "").trim().replace(/\s+/g, " ");
    if (query.length < 2 || query.length > MAX_QUERY_LENGTH) {
      throw makeError("検索語は2〜400文字で指定してください。", 400, false);
    }
    return query;
  }

  function normalizeLimit(value, fallback) {
    const limit = value === undefined || value === null ? fallback : Number(value);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
      throw makeError("検索件数は1〜8件で指定してください。", 400, false);
    }
    return limit;
  }

  function requireApiKey(value) {
    const key = String(value || "").trim();
    if (!key) throw makeError("Jina API Keyを設定画面で入力してください。", 401, false);
    if (key.length > 512 || /[\r\n]/.test(key)) {
      throw makeError("Jina API Keyの形式を確認してください。", 400, false);
    }
    return key;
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
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const blockedSuffixes = [".localhost", ".local", ".localdomain", ".internal", ".intranet", ".private", ".corp", ".arpa", ".test", ".invalid", ".example", ".home", ".lan", ".onion"];
    if (!host || host === "localhost" || !host.includes(".") || blockedSuffixes.some(suffix => host.endsWith(suffix))) {
      throw makeError("公開ドメインのURLを指定してください。", 400, false);
    }
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.startsWith("[") || host.includes(":")) {
      throw makeError("IPアドレスを直接指定したURLには対応しません。", 400, false);
    }
    url.hash = "";
    return url;
  }

  async function readLimitedResponseText(response, label) {
    const declaredLength = Number(response.headers && response.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
      if (response.body) await response.body.cancel().catch(() => {});
      throw makeError(label + "の応答がサイズ上限（1 MiB）を超えています。", 413, false);
    }
    if (!response.body) return response.text();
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
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
  }

  async function readJsonResponse(response, label) {
    const raw = await readLimitedResponseText(response, label);
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
    if (!response.ok) {
      const detail = data && (data.detail || data.message || (data.error && data.error.message));
      const message = detail || (label + "がHTTP " + response.status + "を返しました。");
      const retryable = response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500;
      throw makeError(String(message).slice(0, 700), response.status, retryable);
    }
    if (!data || typeof data !== "object") {
      throw makeError(label + "のJSON応答を解析できませんでした。", 502, false);
    }
    if (Number(data.code) >= 400 || Number(data.status) >= 40000) {
      throw makeError(String(data.detail || data.message || label + "でエラーが発生しました。").slice(0, 700), Number(data.code) || 502, false);
    }
    return data;
  }

  function resultUrl(value) {
    try {
      const url = new URL(String(value || ""));
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
      url.hash = "";
      return url.href;
    } catch (_) {
      return "";
    }
  }

  function normalizeSearchResults(payload, limit) {
    const source = Array.isArray(payload.data) ? payload.data
      : Array.isArray(payload.results) ? payload.results
      : payload.data && Array.isArray(payload.data.results) ? payload.data.results
      : payload.data && typeof payload.data === "object" ? [payload.data] : [];
    return source.map(item => {
      const url = resultUrl(item && (item.url || item.link));
      if (!url) return null;
      const title = String(item.title || item.name || url).trim().slice(0, 300);
      const snippet = String(item.description || item.snippet || item.content || item.text || "").trim().slice(0, 1600);
      const publishedDate = item.publishedTime || item.published_time || item.publishedDate || item.published_at || item.date || item.timestamp || null;
      let sourceName = String(item.siteName || item.site_name || item.source || "").trim();
      if (!sourceName) {
        try { sourceName = new URL(url).hostname; } catch (_) {}
      }
      return { title, url, snippet, publishedDate, source: sourceName || "Jina Search" };
    }).filter(Boolean).slice(0, limit);
  }

  async function search(options, signal, apiKey) {
    const body = options && typeof options === "object" ? options : {};
    const query = normalizeQuery(body.query);
    const limit = normalizeLimit(body.limit, 6);
    const key = requireApiKey(apiKey);
    const url = new URL(SEARCH_ENDPOINT + encodeURIComponent(query));
    url.searchParams.set("num", String(limit));
    url.searchParams.set("type", "web");
    url.searchParams.set("gl", "JP");
    url.searchParams.set("hl", JAPANESE_PATTERN.test(query) ? "ja" : "en");

    const response = await fetch(url.href, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      redirect: "follow",
      cache: "no-store",
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + key,
        "X-Respond-With": "no-content"
      },
      signal
    });
    const payload = await readJsonResponse(response, "Jina Search");
    const results = normalizeSearchResults(payload, limit);
    if (!results.length) {
      throw makeError("Jina Searchから検索結果が返されませんでした。検索語を変えて再度お試しください。", 502, false);
    }
    return {
      ok: true,
      provider: "Jina Search (GitHub Pages direct)",
      query,
      fetchedAt: new Date().toISOString(),
      results,
      note: "検索結果はJina Searchから直接取得しています。重要な主張はリンク先の本文と別の情報源でも確認してください。"
    };
  }

  async function fetchUrl(value, signal, apiKey) {
    const target = safePublicHttpsUrl(value);
    const key = requireApiKey(apiKey);
    const url = new URL(READER_ENDPOINT);
    url.searchParams.set("url", target.href);
    const response = await fetch(url.href, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      redirect: "follow",
      cache: "no-store",
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + key,
        "X-Respond-With": "markdown",
        "X-Token-Budget": "8000"
      },
      signal
    });
    const payload = await readJsonResponse(response, "Jina Reader");
    const data = payload.data && typeof payload.data === "object" ? payload.data : payload;
    const content = String(data.content || data.text || "").trim();
    if (!content) throw makeError("Jina Readerから本文テキストが返されませんでした。", 502, false);
    return {
      ok: true,
      provider: "Jina Reader (GitHub Pages direct)",
      requestedUrl: target.href,
      url: resultUrl(data.url) || target.href,
      contentType: "text/markdown",
      fetchedAt: new Date().toISOString(),
      text: content.slice(0, MAX_TEXT_LENGTH),
      truncated: content.length > MAX_TEXT_LENGTH
    };
  }

  root.NimJinaSearch = Object.freeze({
    search,
    fetchUrl,
    normalizeQuery,
    normalizeLimit,
    requireApiKey,
    safePublicHttpsUrl,
    normalizeSearchResults,
    readLimitedResponseText
  });
})(globalThis);
