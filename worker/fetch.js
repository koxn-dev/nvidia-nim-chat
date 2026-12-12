const MAX_URL_LENGTH = 2048;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 12000;
const USER_AGENT = "NIM-Studio-Fetch/2.8.23 (+https://koxn-dev.github.io/nvidia-nim-chat/)";
function httpError(message, status = 502, retryable = false) {
  const error = new Error(message); error.status = status; error.retryable = retryable; return error;
}
function validateTargetUrl(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > MAX_URL_LENGTH) throw httpError("URLが空、または長すぎます。", 400);
  let url;
  try { url = new URL(raw); } catch (_) { throw httpError("有効なURLを指定してください。", 400); }
  if (url.protocol !== "https:") throw httpError("URL取得はHTTPSの公開ページのみ対応します。", 400);
  if (url.username || url.password) throw httpError("ユーザー名・パスワード付きURLには対応しません。", 400);
  if (url.port && url.port !== "443") throw httpError("HTTPSの標準ポート(443)以外は利用できません。", 400);
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const blockedSuffixes = [".localhost", ".local", ".localdomain", ".internal", ".test", ".invalid", ".example", ".home", ".lan", ".onion"];
  if (!host || host === "localhost" || !host.includes(".") || blockedSuffixes.some(suffix => host.endsWith(suffix))) {
    throw httpError("公開ドメインのURLを指定してください。", 400);
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.startsWith("[") || host.includes(":")) {
    throw httpError("IPアドレスを直接指定したURLには対応しません。", 400);
  }
  if (host === "metadata.google.internal" || host.endsWith(".metadata.google.internal")) {
    throw httpError("内部メタデータ用ホストへのアクセスは禁止されています。", 400);
  }
  url.hash = ""; return url;
}
function decodeHtml(value) {
  return String(value || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#([0-9]+);/g, (_, code) => String.fromCodePoint(parseInt(code, 10)))
    .replace(/&nbsp;/gi, " ").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
}
function htmlToText(value) {
  return decodeHtml(String(value || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|canvas|iframe|nav|footer|header|form)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/[\t\r]+/g, " ").replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?，。；：！？])/g, "$1").trim();
}
async function readLimitedText(response, maxBytes = MAX_RESPONSE_BYTES) {
  const reader = response.body && response.body.getReader();
  if (!reader) throw httpError("ページ本文を読み取れませんでした。", 502, true);
  const chunks = []; let total = 0;
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("Fetch response exceeded the size limit.").catch(() => {});
        throw httpError("取得本文が1 MiBの上限を超えました。", 413);
      }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}
async function handleFetchUrlRequest(body, signal) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw httpError("取得リクエストの形式が不正です。", 400);
  const requested = validateTargetUrl(body.url), controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", forwardAbort, { once: true });
  }
  try {
    let current = requested, response = null;
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      try {
        response = await fetch(current.href, {
          method: "GET", redirect: "manual", signal: controller.signal,
          headers: { "User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml,text/plain,application/json,text/xml,text/markdown,text/csv;q=0.9" }
        });
      } catch (error) {
        if (error && error.name === "AbortError") throw httpError("ページ取得がタイムアウトしました。", 504, true);
        throw httpError("ページ取得時にネットワークエラーが発生しました: " + String(error && error.message || error).slice(0, 220), 502, true);
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("Location");
        if (response.body) await response.body.cancel().catch(() => {});
        if (!location) throw httpError("リダイレクト先が返されませんでした。", 502);
        if (redirects >= MAX_REDIRECTS) throw httpError("リダイレクト回数が上限を超えました。", 502);
        current = validateTargetUrl(new URL(location, current).href); continue;
      }
      break;
    }
    if (!response) throw httpError("ページ取得に失敗しました。", 502, true);
    if (!response.ok) {
      const retryable = response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500;
      throw httpError("ページ取得に失敗しました (HTTP " + response.status + ")。", response.status, retryable);
    }
    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    if (!/(?:text\/html|application\/xhtml\+xml|text\/plain|application\/json|text\/xml|text\/markdown|text\/csv)/i.test(contentType)) {
      if (response.body) await response.body.cancel().catch(() => {});
      throw httpError("本文抽出に対応していない形式です: " + (contentType || "Content-Type不明"), 415);
    }
    const raw = await readLimitedText(response);
    const text = contentType.includes("text/html") || contentType.includes("xhtml")
      ? htmlToText(raw) : raw.replace(/[\t\r]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (!text) throw httpError("ページから本文テキストを抽出できませんでした。", 502);
    return { requestedUrl: requested.href, url: current.href, contentType: contentType.split(";")[0],
      fetchedAt: new Date().toISOString(), text: text.slice(0, 24000), truncated: text.length > 24000 };
  } catch (error) {
    if (error && error.name === "AbortError") throw httpError("ページ取得がタイムアウトしました。", 504, true);
    throw error;
  } finally {
    clearTimeout(timer); if (signal) signal.removeEventListener("abort", forwardAbort);
  }
}
export const fetchInternals = Object.freeze({ validateTargetUrl, htmlToText });
export { handleFetchUrlRequest };
