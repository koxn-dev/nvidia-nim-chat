const UPSTREAM = "https://integrate.api.nvidia.com";
const ALLOWED_ORIGINS = new Set([
  "https://koxn-dev.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000"
]);
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;

function corsHeaders(origin) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
    "Access-Control-Max-Age": "86400"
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const routeMethod = path === "/v1/models"
      ? "GET"
      : path === "/v1/chat/completions"
        ? "POST"
        : null;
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

    const authorization = request.headers.get("Authorization") || "";
    if (!/^Bearer\s+\S+$/i.test(authorization)) {
      return jsonResponse({ error: { message: "A Bearer NVIDIA API key is required." } }, 401, origin);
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

    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    const limiter = request.method === "POST" ? env.NIM_CHAT_LIMIT : env.NIM_MODELS_LIMIT;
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
          { "Retry-After": "60" }
        );
      }
    } catch {
      return jsonResponse({ error: { message: "Rate limiter is temporarily unavailable." } }, 503, origin);
    }

    const upstreamHeaders = new Headers(request.headers);
    [
      "Origin", "Referer", "Cookie", "Host", "Content-Length",
      "CF-Connecting-IP", "CF-Ray", "CF-Visitor", "X-Forwarded-For"
    ].forEach((name) => upstreamHeaders.delete(name));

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