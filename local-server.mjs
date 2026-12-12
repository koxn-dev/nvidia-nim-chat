import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { handleSearchRequest } from "./local/search.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const NVIDIA_UPSTREAM = "https://integrate.api.nvidia.com";
const NVCF_ASSET_API = "https://api.nvcf.nvidia.com/v2/nvcf/assets";
const MAX_CHAT_BYTES = 8 * 1024 * 1024;
const MAX_SEARCH_BYTES = 16 * 1024;
const MAX_ASSET_BYTES = 25 * 1024 * 1024;
const LIMITS = Object.freeze({ models: 60, chat: 160, search: 30, asset: 10 });
const RATE_WINDOW_MS = 60_000;

const MIME_TYPES = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".pdf": "application/pdf"
});

const BLOCKED_PATHS = new Set([
  ".git", ".github", "node_modules", "tests", "local", "worker"
]);
const BLOCKED_FILES = new Set([
  "local-server.mjs", "package.json", "package-lock.json",
  "npm-shrinkwrap.json", "README.md", "wrangler.toml"
]);

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendJson(response, status, payload, extraHeaders = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders
  });
  response.end(JSON.stringify(payload));
}

function sendError(response, status, message, extraHeaders = {}) {
  sendJson(response, status, { error: { message } }, extraHeaders);
}

function getBearerToken(request) {
  const authorization = String(request.headers.authorization || "");
  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : "";
}

function fingerprintToken(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function allowRateLimit(buckets, scope, key, maxRequests) {
  const now = Date.now();
  const bucketKey = scope + ":" + key;
  let bucket = buckets.get(bucketKey);

  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + RATE_WINDOW_MS };
    buckets.set(bucketKey, bucket);
  }

  if (bucket.count >= maxRequests) {
    return { success: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }

  bucket.count += 1;
  if (buckets.size > 5000) {
    for (const [name, value] of buckets) {
      if (now >= value.resetAt) buckets.delete(name);
    }
  }
  return { success: true };
}

async function readBody(request, maxBytes) {
  const declaredLength = Number(request.headers["content-length"] || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    request.resume();
    throw httpError(413, "Request body exceeds the upload limit.");
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > maxBytes) {
      request.resume();
      throw httpError(413, "Request body exceeds the upload limit.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

function isTrustedLocalRequest(request, port) {
  const host = String(request.headers.host || "").toLowerCase();
  const allowedHosts = new Set([
    "127.0.0.1:" + port,
    "localhost:" + port
  ]);
  if (!allowedHosts.has(host)) return false;

  const origin = request.headers.origin;
  if (origin && origin !== "http://" + host) return false;

  const fetchSite = request.headers["sec-fetch-site"];
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;

  return true;
}

function getClientKey(request) {
  return request.socket?.remoteAddress || "loopback";
}

function setSecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Cache-Control", "no-store");
}

async function sendUpstreamResponse(response, upstreamResponse) {
  if (upstreamResponse.status >= 300 && upstreamResponse.status < 400) {
    return sendError(response, 502, "NVIDIA API returned an unexpected redirect.");
  }

  const blockedHeaders = new Set([
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "transfer-encoding", "upgrade", "set-cookie",
    "content-length", "access-control-allow-origin",
    "access-control-allow-credentials"
  ]);

  const headers = {};
  for (const [name, value] of upstreamResponse.headers) {
    if (!blockedHeaders.has(name.toLowerCase())) headers[name] = value;
  }
  headers["Cache-Control"] = "no-store";
  headers["X-Content-Type-Options"] = "nosniff";
  response.writeHead(upstreamResponse.status, headers);

  if (!upstreamResponse.body) {
    response.end();
    return;
  }

  for await (const chunk of upstreamResponse.body) {
    if (response.destroyed) return;
    if (!response.write(Buffer.from(chunk))) {
      await new Promise((resolve) => {
        response.once("drain", resolve);
        response.once("close", resolve);
      });
    }
  }
  if (!response.destroyed) response.end();
}

async function proxyNvidia(request, response, url, body, token, fetchImpl) {
  const headers = {
    Authorization: "Bearer " + token,
    Accept: request.headers.accept || "application/json"
  };
  if (body) headers["Content-Type"] = "application/json";
  const assetReferences = request.headers["nvcf-input-asset-references"];
  if (assetReferences) headers["NVCF-INPUT-ASSET-REFERENCES"] = assetReferences;

  const upstreamResponse = await fetchImpl(NVIDIA_UPSTREAM + url.pathname + url.search, {
    method: request.method,
    headers,
    body: body || undefined,
    redirect: "manual"
  });
  await sendUpstreamResponse(response, upstreamResponse);
}

async function uploadNvcfAsset(response, token, contentType, bytes, fetchImpl) {
  const description = "NIM Studio image attachment";
  const assetResponse = await fetchImpl(NVCF_ASSET_API, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/json",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ contentType, description })
  });

  if (!assetResponse.ok) {
    const status = assetResponse.status === 401 || assetResponse.status === 403
      ? assetResponse.status : 502;
    return sendError(
      response,
      status,
      "NVIDIA Asset APIでアップロード準備に失敗しました (HTTP " +
        assetResponse.status + ")。APIキーの invoke_function 権限を確認してください。"
    );
  }

  const asset = await assetResponse.json();
  const assetId = asset.assetId || asset.asset_id || asset.id;
  const uploadUrl = asset.uploadUrl || asset.upload_url;
  if (typeof assetId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assetId) ||
      typeof uploadUrl !== "string") {
    return sendError(response, 502, "NVIDIA Asset APIから必要なアップロード情報を取得できませんでした。");
  }

  let signedUrl;
  try {
    signedUrl = new URL(uploadUrl);
  } catch {
    return sendError(response, 502, "NVIDIA Asset APIが返したアップロード先を検証できませんでした。");
  }

  const hostname = signedUrl.hostname.toLowerCase();
  if (signedUrl.protocol !== "https:" ||
      !(hostname === "amazonaws.com" || hostname.endsWith(".amazonaws.com"))) {
    return sendError(response, 502, "NVIDIA Asset APIが返したアップロード先を検証できませんでした。");
  }

  const uploadResponse = await fetchImpl(signedUrl.toString(), {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
      "x-amz-meta-nvcf-asset-description": description
    },
    body: bytes
  });

  if (!uploadResponse.ok) {
    return sendError(
      response,
      502,
      "NVIDIAの一時アップロード先への転送に失敗しました (HTTP " + uploadResponse.status + ")。"
    );
  }

  sendJson(response, 201, {
    assetId,
    contentType,
    uploaded: true,
    size: bytes.byteLength
  });
}

async function handleApi(request, response, url, state) {
  const pathname = url.pathname;
  const route =
    pathname === "/v1/models" ? "models" :
    pathname === "/v1/chat/completions" ? "chat" :
    pathname === "/v1/assets/upload" ? "asset" :
    pathname === "/v1/search" ? "search" : null;

  if (!route) return sendError(response, 404, "Not found.");

  const expectedMethod = route === "models" ? "GET" : "POST";
  if (request.method === "OPTIONS") {
    response.writeHead(204, {
      "Cache-Control": "no-store",
      "Allow": expectedMethod + ", OPTIONS"
    });
    return response.end();
  }
  if (request.method !== expectedMethod) {
    response.writeHead(405, {
      "Allow": expectedMethod + ", OPTIONS",
      "Cache-Control": "no-store"
    });
    return response.end();
  }

  const ip = getClientKey(request);
  const ipLimit = allowRateLimit(state.buckets, route + "-ip", ip, LIMITS[route]);
  if (!ipLimit.success) {
    return sendError(response, 429, "Local service request limit reached. Please retry shortly.", {
      "Retry-After": String(ipLimit.retryAfter),
      "X-NIM-Rate-Limit": "local-ip"
    });
  }

  if (route === "search") {
    const contentType = String(request.headers["content-type"] || "")
      .toLowerCase().split(";")[0].trim();
    if (contentType !== "application/json") {
      return sendError(response, 415, "Content-Type must be application/json.");
    }

    const bytes = await readBody(request, MAX_SEARCH_BYTES);
    let payload;
    try {
      payload = JSON.parse(bytes.toString("utf8"));
    } catch {
      return sendError(response, 400, "Search request must contain valid JSON.");
    }

    try {
      const result = await handleSearchRequest(payload, {
        BRAVE_SEARCH_API_KEY: process.env.BRAVE_SEARCH_API_KEY || "",
        TAVILY_API_KEY: process.env.TAVILY_API_KEY || ""
      });
      return sendJson(response, 200, { ok: true, ...result });
    } catch (error) {
      const message = String(error?.message || "Search provider failed.").slice(0, 900);
      const invalid = /検索語|検索件数|providerは|languageは|year_from|year_to|形式が不正/i.test(message);
      return sendError(response, invalid ? 400 : 502, message);
    }
  }

  const token = getBearerToken(request);
  if (!token) {
    return sendError(response, 401, "A Bearer NVIDIA API key is required.");
  }

  const fingerprint = fingerprintToken(token);
  const credentialLimit = allowRateLimit(
    state.buckets,
    route + "-credential",
    fingerprint,
    LIMITS[route]
  );
  if (!credentialLimit.success) {
    return sendError(
      response,
      429,
      "This NVIDIA API key has reached its local request limit. Please retry shortly.",
      {
        "Retry-After": String(credentialLimit.retryAfter),
        "X-NIM-Rate-Limit": "api-key"
      }
    );
  }

  if (route === "asset") {
    const contentType = String(request.headers["content-type"] || "")
      .toLowerCase().split(";")[0].trim();
    if (!["image/png", "image/jpeg"].includes(contentType)) {
      return sendError(response, 415, "Only PNG and JPEG images are supported for NVCF uploads.");
    }

    const bytes = await readBody(request, MAX_ASSET_BYTES);
    if (!bytes.length) return sendError(response, 400, "No image data was supplied.");
    return uploadNvcfAsset(response, token, contentType, bytes, state.fetchImpl);
  }

  let body = null;
  if (route === "chat") {
    const contentType = String(request.headers["content-type"] || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      return sendError(response, 415, "Content-Type must be application/json.");
    }

    body = await readBody(request, MAX_CHAT_BYTES);
    if (!body.length) return sendError(response, 400, "A JSON request body is required.");
    try {
      const parsed = JSON.parse(body.toString("utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return sendError(response, 400, "Chat request must contain a JSON object.");
      }
    } catch {
      return sendError(response, 400, "Chat request must contain valid JSON.");
    }
  }

  return proxyNvidia(request, response, url, body, token, state.fetchImpl);
}

async function serveStatic(request, response, pathname) {
  if (!["GET", "HEAD"].includes(request.method)) {
    response.writeHead(405, { "Allow": "GET, HEAD", "Cache-Control": "no-store" });
    return response.end();
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return sendError(response, 400, "Invalid URL path.");
  }

  if (decoded.includes("\\") || decoded.includes("\0")) {
    return sendError(response, 400, "Invalid URL path.");
  }

  const relative = decoded.replace(/^\/+/, "") || "index.html";
  const segments = relative.split("/").filter(Boolean);
  if (segments.some((segment) => segment.startsWith(".") || BLOCKED_PATHS.has(segment)) ||
      BLOCKED_FILES.has(path.basename(relative))) {
    return sendError(response, 404, "Not found.");
  }

  const filePath = path.resolve(ROOT, relative);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    return sendError(response, 403, "Forbidden.");
  }

  let info;
  try {
    info = await stat(filePath);
    if (info.isDirectory()) {
      return serveStatic(request, response, decoded.replace(/\/+$/, "") + "/index.html");
    }
    if (!info.isFile()) return sendError(response, 404, "Not found.");
  } catch {
    return sendError(response, 404, "Not found.");
  }

  const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()];
  if (!contentType) return sendError(response, 404, "Not found.");

  setSecurityHeaders(response);
  response.setHeader("Content-Type", contentType);
  response.setHeader("Content-Length", String(info.size));
  if (request.method === "HEAD") return response.end();

  const stream = createReadStream(filePath);
  stream.on("error", () => {
    if (!response.headersSent) sendError(response, 500, "Could not read the requested file.");
    else response.destroy();
  });
  stream.pipe(response);
}

export function createLocalServer(options = {}) {
  const host = options.host || HOST;
  const port = options.port ?? PORT;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const state = { buckets: new Map(), fetchImpl };
  let server;

  server = createServer(async (request, response) => {
    try {
      const address = server.address();
      const activePort = address && typeof address === "object" ? address.port : port;

      if (!isTrustedLocalRequest(request, activePort)) {
        return sendError(response, 403, "Only same-origin requests from this local app are allowed.");
      }

      const url = new URL(request.url || "/", "http://" + request.headers.host);
      if (url.pathname === "/health") {
        return sendJson(response, 200, {
          ok: true,
          service: "NIM Studio Local",
          cloudProxy: false
        });
      }

      if (url.pathname.startsWith("/v1/")) {
        return await handleApi(request, response, url, state);
      }

      return await serveStatic(request, response, url.pathname);
    } catch (error) {
      if (response.headersSent || response.destroyed) {
        response.destroy();
        return;
      }
      const status = Number(error?.status) || 502;
      sendError(response, status, status >= 500
        ? "Local server could not complete the request."
        : String(error?.message || "Request failed.").slice(0, 500));
    }
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createLocalServer();
  server.listen(PORT, HOST, () => {
    const address = server.address();
    console.log("NIM Studio Local is running at http://127.0.0.1:" + address.port);
    console.log("This server listens only on this computer.");
    console.log("Press Ctrl+C to stop.");
  });
  server.on("error", (error) => {
    console.error("Could not start NIM Studio Local:", error.message);
    process.exitCode = 1;
  });
}
