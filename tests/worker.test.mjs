import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";

const ORIGIN = "https://koxn-dev.github.io";
const IP = "203.0.113.10";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function makeLimiter(success) {
  return {
    calls: [],
    async limit(value) {
      this.calls.push(value);
      return { success };
    }
  };
}
function env({ chat = true, models = true, assets = true, search = true } = {}) {
  return {
    NIM_CHAT_LIMIT: makeLimiter(chat),
    NIM_MODELS_LIMIT: makeLimiter(models),
    NIM_ASSET_LIMIT: makeLimiter(assets),
    NIM_SEARCH_LIMIT: makeLimiter(search)
  };
}
function request(path, options = {}) {
  const headers = new Headers({
    Origin: ORIGIN,
    "CF-Connecting-IP": IP,
    ...(options.headers || {})
  });
  return new Request("https://proxy.example" + path, {
    method: options.method || "GET",
    headers,
    body: options.body
  });
}

test("models preflight answers CORS without calling upstream", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected"); };
  const response = await worker.fetch(request("/v1/models", {
    method: "OPTIONS",
    headers: {
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "authorization"
    }
  }), env());
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.match(response.headers.get("Access-Control-Allow-Headers"), /Authorization/i);
  assert.match(response.headers.get("Access-Control-Allow-Headers"), /NVCF-INPUT-ASSET-REFERENCES/i);
  assert.equal(called, false);
});

test("chat preflight allows POST headers", async () => {
  const response = await worker.fetch(request("/v1/chat/completions", {
    method: "OPTIONS",
    headers: {
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type"
    }
  }), env());
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
});

test("rejects disallowed Origin", async () => {
  const req = new Request("https://proxy.example/v1/models", {
    headers: { Origin: "https://attacker.example", Authorization: "Bearer fake" }
  });
  const response = await worker.fetch(req, env());
  assert.equal(response.status, 403);
});

test("rejects missing bearer token after IP rate limit and before upstream", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected"); };
  const limits = env();
  const response = await worker.fetch(request("/v1/models"), limits);
  assert.equal(response.status, 401);
  assert.equal(limits.NIM_MODELS_LIMIT.calls.length, 1);
  assert.deepEqual(limits.NIM_MODELS_LIMIT.calls[0], { key: IP });
  assert.equal(called, false);
});

test("rejects unsupported path and method", async () => {
  const notFound = await worker.fetch(request("/v1/arbitrary"), env());
  assert.equal(notFound.status, 404);
  const wrongMethod = await worker.fetch(request("/v1/chat/completions", {
    method: "GET",
    headers: { Authorization: "Bearer fake" }
  }), env());
  assert.equal(wrongMethod.status, 405);
});

test("rejects non-JSON chat request", async () => {
  const response = await worker.fetch(request("/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer fake", "Content-Type": "text/plain" },
    body: "test"
  }), env());
  assert.equal(response.status, 415);
});

test("rejects oversized request body", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected"); };
  const response = await worker.fetch(request("/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer fake",
      "Content-Type": "application/json",
      "Content-Length": String(8 * 1024 * 1024 + 1)
    },
    body: "{}"
  }), env());
  assert.equal(response.status, 413);
  assert.equal(called, false);
});

test("rate limit returns 429 and Retry-After", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected"); };
  const response = await worker.fetch(request("/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer fake", "Content-Type": "application/json" },
    body: JSON.stringify({ model: "test", messages: [], stream: true })
  }), env({ chat: false }));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(called, false);
});

test("rate limits NVIDIA API credentials using a SHA-256 fingerprint", async () => {
  const limits = env();
  limits.NIM_CHAT_LIMIT.limit = async function(value) {
    this.calls.push(value);
    return { success: this.calls.length === 1 };
  };
  let upstreamCalled = false;
  globalThis.fetch = async () => {
    upstreamCalled = true;
    throw new Error("upstream must not be called");
  };

  const response = await worker.fetch(request("/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer test-key",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ model: "test-model", messages: [] })
  }), limits);

  assert.equal(response.status, 429);
  assert.equal(response.headers.get("X-NIM-Rate-Limit"), "api-key");
  assert.equal(response.headers.get("Retry-After"), "60");
  assert.equal(limits.NIM_CHAT_LIMIT.calls.length, 2);
  assert.deepEqual(limits.NIM_CHAT_LIMIT.calls[0], { key: IP });
  assert.match(limits.NIM_CHAT_LIMIT.calls[1].key, /^api-key:[0-9a-f]{64}$/);
  assert.doesNotMatch(limits.NIM_CHAT_LIMIT.calls[1].key, /test-key/);
  assert.equal(upstreamCalled, false);
});

test("forwards chat request and preserves streamed SSE response and Vary headers", async () => {
  let captured;
  globalThis.fetch = async (upstreamRequest) => {
    captured = upstreamRequest;
    const payload = await upstreamRequest.json();
    assert.equal(payload.model, "test-model");
    assert.equal(upstreamRequest.url, "https://integrate.api.nvidia.com/v1/chat/completions");
    assert.equal(upstreamRequest.headers.get("Authorization"), "Bearer test-key");
    assert.equal(upstreamRequest.headers.get("Origin"), null);
    assert.equal(upstreamRequest.headers.get("CF-Connecting-IP"), null);
    assert.equal(upstreamRequest.headers.get("Cookie"), null);
    assert.equal(upstreamRequest.headers.get("Referer"), null);
    assert.equal(upstreamRequest.headers.get("X-Forwarded-For"), null);
    assert.equal(upstreamRequest.headers.get("X-Custom-Secret"), null);
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"hello"}}]}\\n\\n'));
        controller.enqueue(encoder.encode("data: [DONE]\\n\\n"));
        controller.close();
      }
    }), {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Vary": "Accept-Encoding, X-Request-ID",
        "X-Request-ID": "test-id"
      }
    });
  };

  const response = await worker.fetch(request("/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer test-key",
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      Cookie: "session=should-not-forward",
      Referer: "https://evil.example/",
      "X-Forwarded-For": "198.51.100.8",
      "X-Custom-Secret": "should-not-forward"
    },
    body: JSON.stringify({ model: "test-model", messages: [], stream: true })
  }), env());

  assert.ok(captured);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "text/event-stream");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.deepEqual(
    response.headers.get("Vary").split(",").map((v) => v.trim()).sort(),
    ["Accept-Encoding", "Origin", "X-Request-ID"].sort()
  );
  const reader = response.body.getReader();
  const first = await reader.read();
  const second = await reader.read();
  assert.match(decoder.decode(first.value), /hello/);
  assert.match(decoder.decode(second.value), /\[DONE\]/);
  assert.equal(second.done, false);
  assert.equal((await reader.read()).done, true);
});

test("returns a clean 502 for upstream network failure", async () => {
  globalThis.fetch = async () => { throw new Error("sensitive low-level error"); };
  const response = await worker.fetch(request("/v1/models", {
    headers: { Authorization: "Bearer test-key" }
  }), env());
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.match(body.error.message, /could not reach/i);
  assert.doesNotMatch(JSON.stringify(body), /sensitive low-level error/);
});


test("uploads an image through NVCF and returns only the asset ID", async () => {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url;
    calls.push({ url, init });
    if (url === "https://api.nvcf.nvidia.com/v2/nvcf/assets") {
      assert.equal(init.method, "POST");
      assert.equal(init.headers.Authorization, "Bearer test-key");
      const body = JSON.parse(init.body);
      assert.equal(body.contentType, "image/png");
      assert.equal(body.description, "NIM Studio image attachment");
      return Response.json({
        assetId: "123e4567-e89b-12d3-a456-426614174000",
        uploadUrl: "https://s3.us-east-1.amazonaws.com/example-bucket/presigned"
      });
    }
    assert.equal(url, "https://s3.us-east-1.amazonaws.com/example-bucket/presigned");
    assert.equal(init.method, "PUT");
    assert.equal(init.headers["Content-Type"], "image/png");
    assert.equal(init.headers["x-amz-meta-nvcf-asset-description"], "NIM Studio image attachment");
    assert.equal(await new Response(init.body).text(), "png-bytes");
    return new Response(null, { status: 200 });
  };

  const response = await worker.fetch(request("/v1/assets/upload", {
    method: "POST",
    headers: { Authorization: "Bearer test-key", "Content-Type": "image/png" },
    body: "png-bytes"
  }), env());

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.assetId, "123e4567-e89b-12d3-a456-426614174000");
  assert.equal(body.uploaded, true);
  assert.equal(body.size, 9);
  assert.equal("uploadUrl" in body, false);
  assert.equal(calls.length, 2);
});

test("rejects non-image NVCF uploads", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected"); };
  const response = await worker.fetch(request("/v1/assets/upload", {
    method: "POST",
    headers: { Authorization: "Bearer test-key", "Content-Type": "application/pdf", "Content-Length": "12" },
    body: "not-an-image"
  }), env());
  assert.equal(response.status, 415);
  assert.equal(called, false);
});

test("asset uploads are rate limited", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected"); };
  const response = await worker.fetch(request("/v1/assets/upload", {
    method: "POST",
    headers: { Authorization: "Bearer test-key", "Content-Type": "image/jpeg", "Content-Length": "3" },
    body: "jpg"
  }), env({ assets: false }));
  assert.equal(response.status, 429);
  assert.equal(called, false);
});


test("search endpoint is rate limited and does not require an NVIDIA bearer key", async () => {
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    calls.push(url);
    if (url.searchParams.get("list") === "search") {
      return Response.json({ query: { search: [{ pageid: 42, title: "Search test", snippet: "Test snippet", timestamp: "2026-12-08T00:00:00Z" }] } });
    }
    return Response.json({ query: { pages: [{ pageid: 42, title: "Search test", fullurl: "https://ja.wikipedia.org/wiki/Search_test", extract: "Test introduction." }] } });
  };
  const limits = env();
  const response = await worker.fetch(request("/v1/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "wikipedia", query: "検索テスト", language: "ja" })
  }), limits);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.provider, "Wikipedia (ja)");
  assert.equal(body.results[0].url, "https://ja.wikipedia.org/wiki/Search_test");
  assert.equal(body.results[0].extract, "Test introduction.");
  assert.equal(calls.length, 2);
  assert.equal(limits.NIM_SEARCH_LIMIT.calls.length, 1);
  assert.deepEqual(limits.NIM_SEARCH_LIMIT.calls[0], { key: IP });
});

test("search endpoint validates provider and query without NVIDIA auth", async () => {
  globalThis.fetch = async () => { throw new Error("upstream must not be called"); };
  const response = await worker.fetch(request("/v1/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "unknown", query: "test" })
  }), env());
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.match(body.error.message, /provider/);
});

test("search endpoint applies its independent rate limit", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("unexpected"); };
  const response = await worker.fetch(request("/v1/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "wikipedia", query: "test" })
  }), env({ search: false }));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
  assert.equal(called, false);
});

test("fetch-url endpoint extracts bounded HTML text through the Worker", async () => {
  const originalFetch = globalThis.fetch; let requestedUrl = "";
  globalThis.fetch = async input => {
    requestedUrl = String(input);
    return new Response("<html><head><title>Example</title><script>secret()</script></head><body><main><h1>Paper title</h1><p>Visible abstract text.</p></main></body></html>", {
      status: 200, headers: { "Content-Type": "text/html; charset=utf-8" }
    });
  };
  try {
    const response = await worker.fetch(request("/v1/fetch-url", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://example.com/paper" }) }), env());
    assert.equal(response.status, 200); const body = await response.json();
    assert.equal(body.ok, true); assert.equal(body.url, "https://example.com/paper");
    assert.match(body.text, /Paper title/); assert.match(body.text, /Visible abstract text/);
    assert.doesNotMatch(body.text, /secret/); assert.equal(requestedUrl, "https://example.com/paper");
  } finally { globalThis.fetch = originalFetch; }
});
test("fetch-url rejects unsafe redirect targets before following them", async () => {
  const originalFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(null, { status: 302, headers: { Location: "http://127.0.0.1/private" } }); };
  try {
    const response = await worker.fetch(request("/v1/fetch-url", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://example.com/redirect" }) }), env());
    assert.equal(response.status, 400); assert.equal(calls, 1);
    const body = await response.json(); assert.match(body.error.message, /HTTPS|IPアドレス|公開ドメイン/);
  } finally { globalThis.fetch = originalFetch; }
});
test("fetch-url rejects private and non-HTTPS targets without outbound requests", async () => {
  const originalFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("must not fetch"); };
  try {
    for (const url of ["http://example.com", "https://127.0.0.1/admin", "https://localhost/"]) {
      const response = await worker.fetch(request("/v1/fetch-url", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }) }), env());
      assert.equal(response.status, 400);
    }
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});
