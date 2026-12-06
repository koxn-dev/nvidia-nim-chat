const UPSTREAM = "https://integrate.api.nvidia.com";
const ALLOWED_ORIGINS = new Set([
  "https://koxn-dev.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000"
]);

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

function jsonResponse(payload, status, origin) {
  const headers = corsHeaders(origin);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(payload), { status, headers });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    const routeMethod = path === "/v1/models"
      ? "GET"
      : path === "/v1/chat/completions"
        ? "POST"
        : null;
    const origin = request.headers.get("Origin") || "";

    if (!routeMethod) return jsonResponse({ error: { message: "Not found" } }, 404, origin);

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

    if (request.method === "POST") {
      const contentType = request.headers.get("Content-Type") || "";
      if (!contentType.toLowerCase().includes("application/json")) {
        return jsonResponse({ error: { message: "Content-Type must be application/json." } }, 415, origin);
      }
    }

    const upstreamHeaders = new Headers(request.headers);
    upstreamHeaders.delete("Origin");
    upstreamHeaders.delete("Referer");
    upstreamHeaders.delete("Cookie");
    upstreamHeaders.delete("Host");
    upstreamHeaders.delete("Content-Length");

    const init = { method: request.method, headers: upstreamHeaders, redirect: "manual" };
    if (request.method === "POST") init.body = request.body;

    try {
      const upstreamRequest = new Request(UPSTREAM + path + url.search, init);
      const upstreamResponse = await fetch(upstreamRequest);
      const responseHeaders = new Headers(upstreamResponse.headers);
      responseHeaders.delete("Access-Control-Allow-Origin");
      responseHeaders.delete("Access-Control-Allow-Credentials");
      responseHeaders.delete("Content-Length");
      responseHeaders.delete("Set-Cookie");
      responseHeaders.set("Vary", "Origin");
      responseHeaders.set("Access-Control-Allow-Origin", origin);
      responseHeaders.set("Cache-Control", "no-store");
      responseHeaders.set("X-Content-Type-Options", "nosniff");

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