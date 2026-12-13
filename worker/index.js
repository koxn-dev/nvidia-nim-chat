import { handleSearchRequest } from "./search.js";
import { handleFetchUrlRequest } from "./fetch.js";

const UPSTREAM = "https://integrate.api.nvidia.com";
const ALLOWED_ORIGINS = new Set([
  "https://koxn-dev.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000"
]);
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;
const MAX_ASSET_BYTES = 25 * 1024 * 1024;
const NVCF_ASSET_API = "https://api.nvcf.nvidia.com/v2/nvcf/assets";

function corsHeaders(origin) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, NVCF-INPUT-ASSET-REFERENCES",
    "Access-Control-Max-Age": "86400",
    "Access-Control-Expose-Headers": "Retry-After, X-NIM-Rate-Limit"
  });
  if (ALLOWED_ORIGINS.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

function jsonResponse(payload, status, origin, extraHeaders = {}) {
  const headers = corsHeaders(origin);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value);
  return new Response(JSON.stringify(payload), { status, headers });
}

function mergeVary(headers, value) {
  const current = headers.get("Vary");
  if (current && current.trim() === "*") return;
  const values = new Set((current || "").split(",").map((part) => part.trim()).filter(Boolean));
  values.add(value);
  headers.set("Vary", Array.from(values).join(", "));
}

async function fingerprintApiKey(authorization) {
  const token = authorization.replace(/^Bearer\s+/i, "");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token)
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

async function readRequestBodyLimited(stream, maxBytes) {
  const reader = stream.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (!part.value) continue;
      totalBytes += part.value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel("Request body exceeds the upload limit.").catch(() => {});
        return { tooLarge: true, bytes: null };
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (totalBytes === 0) return { tooLarge: false, bytes: new Uint8Array(0) };
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { tooLarge: false, bytes };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const routeKind = path === "/v1/search"
      ? "search"
      : path === "/v1/fetch-url"
        ? "fetch-url"
      : path === "/v1/models"
        ? "models"
      : path === "/v1/chat/completions"
        ? "chat"
        : path === "/v1/assets/upload"
          ? "asset"
          : null;
    const routeMethod = routeKind === "models" ? "GET" : routeKind ? "POST" : null;
    const origin = request.headers.get("Origin") || "";

    if (!routeMethod) {
      return jsonResponse({ error: { message: "Not found" } }, 404, origin);
    }

    if (!ALLOWED_ORIGINS.has(origin)) {
      return new Response("Origin not allowed", {
        status: 403,
        headers: { "Vary": "Origin", "Cache-Control": "no-store" }
      });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method !== routeMethod) {
      const headers = corsHeaders(origin);
      headers.set("Allow", routeMethod + ", OPTIONS");
      return new Response(null, { status: 405, headers });
    }

    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    const limiter = routeKind === "models"
      ? env.NIM_MODELS_LIMIT
      : routeKind === "asset"
        ? env.NIM_ASSET_LIMIT
        : routeKind === "search" || routeKind === "fetch-url"
          ? (env.NIM_SEARCH_LIMIT || env.NIM_CHAT_LIMIT)
          : env.NIM_CHAT_LIMIT;
    if (!limiter || typeof limiter.limit !== "function") {
      return jsonResponse({ error: { message: "Rate limiter is not configured." } }, 503, origin);
    }

    try {
      const { success } = await limiter.limit({ key: clientIp });
      if (!success) {
        return jsonResponse(
          { error: { message: "Rate limit exceeded. Please retry in about one minute." } },
          429,
          origin,
          { "Retry-After": "60", "X-NIM-Rate-Limit": "worker" }
        );
      }
    } catch {
      return jsonResponse({ error: { message: "Rate limiter is temporarily unavailable." } }, 503, origin);
    }

    if (routeKind === "search") {
      const contentType = (request.headers.get("Content-Type") || "").toLowerCase().split(";")[0].trim();
      if (contentType !== "application/json") {
        return jsonResponse({ error: { message: "Content-Type must be application/json." } }, 415, origin);
      }
      const received = await readRequestBodyLimited(request.body, 16 * 1024);
      if (received.tooLarge) {
        return jsonResponse({ error: { message: "Search request exceeds the 16 KiB limit." } }, 413, origin);
      }
      let payload;
      try {
        payload = JSON.parse(new TextDecoder().decode(received.bytes));
      } catch {
        return jsonResponse({ error: { message: "Search request must contain valid JSON." } }, 400, origin);
      }
      try {
        const result = await handleSearchRequest(payload, env);
        return jsonResponse({ ok: true, ...result }, 200, origin);
      } catch (error) {
        const message = String(error && error.message || "Search provider failed.").slice(0, 900);
        const invalid = /検索語|検索件数|providerは|languageは|year_from|year_to|形式が不正/i.test(message);
        const upstreamStatus = Number(error && error.status);
        const retryable = typeof (error && error.retryable) === "boolean"
          ? error.retryable
          : upstreamStatus === 408 || upstreamStatus === 425 || upstreamStatus === 429 || upstreamStatus >= 500 || (!upstreamStatus && error instanceof TypeError);
        return jsonResponse({ error: { message, status: upstreamStatus || (invalid ? 400 : 502), retryable } }, invalid ? 400 : 502, origin);
      }
    }

    if (routeKind === "fetch-url") {
      const contentType = (request.headers.get("Content-Type") || "").toLowerCase().split(";")[0].trim();
      if (contentType !== "application/json") return jsonResponse({ error: { message: "Content-Type must be application/json." } }, 415, origin);
      const received = await readRequestBodyLimited(request.body, 16 * 1024);
      if (received.tooLarge) return jsonResponse({ error: { message: "Fetch request exceeds the 16 KiB limit." } }, 413, origin);
      let payload;
      try { payload = JSON.parse(new TextDecoder().decode(received.bytes)); }
      catch { return jsonResponse({ error: { message: "Fetch request must contain valid JSON." } }, 400, origin); }
      try {
        const result = await handleFetchUrlRequest(payload, request.signal);
        return jsonResponse({ ok: true, ...result }, 200, origin);
      } catch (error) {
        const message = String(error && error.message || "Page fetch failed.").slice(0, 900);
        const status = Number(error && error.status);
        const responseStatus = status === 400 || status === 413 || status === 415 ? status : (status === 504 ? 504 : 502);
        console.error(JSON.stringify({ message: "fetch-url failed", status: status || responseStatus, error: message }));
        return jsonResponse({ error: { message, status: status || responseStatus, retryable: !!(error && error.retryable) } }, responseStatus, origin);
      }
    }

    const authorization = request.headers.get("Authorization") || "";
    if (!/^Bearer\s+\S+$/i.test(authorization)) {
      return jsonResponse({ error: { message: "A Bearer NVIDIA API key is required." } }, 401, origin);
    }

    // Bucket requests by a one-way fingerprint; never use the raw API key as a limiter key.
    try {
      const fingerprint = await fingerprintApiKey(authorization);
      const credentialLimit = await limiter.limit({ key: "api-key:" + fingerprint });
      if (!credentialLimit.success) {
        return jsonResponse(
          { error: { message: "This NVIDIA API key has reached its request limit. Please retry in about one minute." } },
          429,
          origin,
          { "Retry-After": "60", "X-NIM-Rate-Limit": "api-key" }
        );
      }
    } catch {
      return jsonResponse(
        { error: { message: "Credential rate limiter is temporarily unavailable." } },
        503,
        origin
      );
    }

    if (routeKind === "asset") {
      const contentType = (request.headers.get("Content-Type") || "").toLowerCase().split(";")[0].trim();
      const contentLengthHeader = request.headers.get("Content-Length");
      if (!["image/png", "image/jpeg"].includes(contentType)) {
        return jsonResponse({ error: { message: "NVCFの直接アップロードはPNGまたはJPEG画像に対応しています。" } }, 415, origin);
      }
      if (contentLengthHeader !== null) {
        const declaredLength = Number(contentLengthHeader);
        if (!Number.isSafeInteger(declaredLength) || declaredLength < 0 || declaredLength > MAX_ASSET_BYTES) {
          return jsonResponse({ error: { message: "画像ファイルは25 MiB以下にしてください。" } }, 413, origin);
        }
      }
      if (!request.body) {
        return jsonResponse({ error: { message: "アップロードする画像データがありません。" } }, 400, origin);
      }

      let uploadBytes;
      try {
        const received = await readRequestBodyLimited(request.body, MAX_ASSET_BYTES);
        if (received.tooLarge) {
          return jsonResponse({ error: { message: "画像ファイルは25 MiB以下にしてください。" } }, 413, origin);
        }
        uploadBytes = received.bytes;
      } catch {
        return jsonResponse({ error: { message: "アップロードする画像データを読み取れませんでした。" } }, 400, origin);
      }
      if (!uploadBytes || uploadBytes.byteLength === 0) {
        return jsonResponse({ error: { message: "アップロードする画像データがありません。" } }, 400, origin);
      }

      const description = "NIM Studio image attachment";
      try {
        const assetResponse = await fetch(NVCF_ASSET_API, {
          method: "POST",
          headers: {
            Authorization: authorization,
            Accept: "application/json",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ contentType, description })
        });
        if (!assetResponse.ok) {
          const status = assetResponse.status === 401 || assetResponse.status === 403 ? assetResponse.status : 502;
          return jsonResponse({
            error: {
              message: "NVIDIA Asset APIでアップロード準備に失敗しました (HTTP " +
                assetResponse.status + ")。APIキーに invoke_function 権限があるか確認してください。"
            }
          }, status, origin);
        }

        const asset = await assetResponse.json();
        const assetId = asset.assetId || asset.asset_id || asset.id;
        const uploadUrl = asset.uploadUrl || asset.upload_url;
        if (typeof assetId !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assetId) ||
            typeof uploadUrl !== "string") {
          return jsonResponse({ error: { message: "NVIDIA Asset APIから必要なアップロード情報を取得できませんでした。" } }, 502, origin);
        }

        const signedUrl = new URL(uploadUrl);
        if (signedUrl.protocol !== "https:" ||
            !(signedUrl.hostname === "amazonaws.com" || signedUrl.hostname.endsWith(".amazonaws.com"))) {
          return jsonResponse({ error: { message: "NVIDIA Asset APIが返したアップロード先を検証できませんでした。" } }, 502, origin);
        }

        const uploadResponse = await fetch(signedUrl.toString(), {
          method: "PUT",
          headers: {
            "Content-Type": contentType,
            "x-amz-meta-nvcf-asset-description": description
          },
          body: uploadBytes
        });
        if (!uploadResponse.ok) {
          return jsonResponse({ error: { message: "NVIDIAの一時アップロード先への転送に失敗しました (HTTP " + uploadResponse.status + ")。" } }, 502, origin);
        }

        return jsonResponse({ assetId, contentType, uploaded: true, size: uploadBytes.byteLength }, 201, origin);
      } catch {
        return jsonResponse({
          error: { message: "NVCFへの画像アップロード中に通信エラーが発生しました。" }
        }, 502, origin);
      }
    }

    let requestBody;
    if (request.method === "POST") {
      const contentType = request.headers.get("Content-Type") || "";
      if (!contentType.toLowerCase().includes("application/json")) {
        return jsonResponse({ error: { message: "Content-Type must be application/json." } }, 415, origin);
      }
      const contentLength = Number(request.headers.get("Content-Length") || 0);
      if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
        return jsonResponse({ error: { message: "Request body exceeds the 8 MiB limit." } }, 413, origin);
      }
      if (!request.body) {
        return jsonResponse({ error: { message: "A JSON request body is required." } }, 400, origin);
      }
      try {
        const reader = request.body.getReader();
        const chunks = [];
        let totalBytes = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          totalBytes += part.value.byteLength;
          if (totalBytes > MAX_REQUEST_BYTES) {
            await reader.cancel("Request body exceeds the 8 MiB limit.");
            return jsonResponse({ error: { message: "Request body exceeds the 8 MiB limit." } }, 413, origin);
          }
          chunks.push(part.value);
        }
        requestBody = new Uint8Array(totalBytes);
        let offset = 0;
        for (const chunk of chunks) {
          requestBody.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } catch {
        return jsonResponse({ error: { message: "The request body could not be read." } }, 400, origin);
      }
    }

    // Only forward the NVIDIA credential and protocol headers the upstream needs.
    // Cookies, browser metadata, and arbitrary caller-supplied headers stay at the edge.
    const upstreamHeaders = new Headers();
    for (const name of ["Authorization", "Content-Type", "Accept", "NVCF-INPUT-ASSET-REFERENCES"]) {
      const value = request.headers.get(name);
      if (value) upstreamHeaders.set(name, value);
    }

    const init = {
      method: request.method,
      headers: upstreamHeaders,
      redirect: "manual",
      signal: request.signal
    };
    if (request.method === "POST") init.body = requestBody;

    try {
      const upstreamRequest = new Request(UPSTREAM + path + url.search, init);
      const upstreamResponse = await fetch(upstreamRequest);

      if (upstreamResponse.status >= 300 && upstreamResponse.status < 400) {
        return jsonResponse(
          { error: { message: "The NVIDIA API returned an unexpected redirect." } },
          502,
          origin
        );
      }

      const responseHeaders = new Headers(upstreamResponse.headers);
      [
        "Access-Control-Allow-Origin", "Access-Control-Allow-Credentials",
        "Content-Length", "Set-Cookie", "Connection", "Keep-Alive",
        "Proxy-Authenticate", "Proxy-Authorization", "TE", "Trailer",
        "Transfer-Encoding", "Upgrade"
      ].forEach((name) => responseHeaders.delete(name));
      mergeVary(responseHeaders, "Origin");
      responseHeaders.set("Access-Control-Allow-Origin", origin);
      responseHeaders.set("Cache-Control", "no-store");
      responseHeaders.set("X-Content-Type-Options", "nosniff");

      // The response body remains a ReadableStream, so SSE is not buffered.
      return new Response(upstreamResponse.body, {
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        headers: responseHeaders
      });
    } catch {
      return jsonResponse({
        error: { message: "The proxy could not reach the NVIDIA API. Please try again." }
      }, 502, origin);
    }
  }
};