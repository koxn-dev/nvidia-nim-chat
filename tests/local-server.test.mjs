import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createLocalServer } from "../local-server.mjs";

async function withServer(fetchImpl, callback) {
  const server = createLocalServer({ host: "127.0.0.1", port: 0, fetchImpl });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const origin = "http://127.0.0.1:" + port;
  try {
    return await callback(origin);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("serves the app and a local health endpoint", async () => {
  await withServer(globalThis.fetch, async (origin) => {
    const health = await fetch(origin + "/health");
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), {
      ok: true,
      service: "NIM Studio Local",
      cloudProxy: false
    });

    const page = await fetch(origin + "/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /NIM Studio/);
  });
});

test("does not expose local source or configuration files over HTTP", async () => {
  await withServer(globalThis.fetch, async (origin) => {
    for (const path of ["/local-server.mjs", "/package.json", "/local/search.js", "/tests/search.test.mjs"]) {
      const response = await fetch(origin + path);
      assert.equal(response.status, 404, path);
    }
  });
});

test("rejects cross-origin requests to the local API", async () => {
  let upstreamCalled = false;
  await withServer(async () => {
    upstreamCalled = true;
    throw new Error("upstream must not be called");
  }, async (origin) => {
    const response = await fetch(origin + "/v1/models", {
      headers: {
        Origin: "https://untrusted.example",
        Authorization: "Bearer test-key"
      }
    });
    assert.equal(response.status, 403);
    assert.equal(upstreamCalled, false);
  });
});

test("requires a Bearer API key before contacting NVIDIA", async () => {
  let upstreamCalled = false;
  await withServer(async () => {
    upstreamCalled = true;
    throw new Error("upstream must not be called");
  }, async (origin) => {
    const response = await fetch(origin + "/v1/models");
    assert.equal(response.status, 401);
    assert.equal(upstreamCalled, false);
  });
});

test("forwards model requests to NVIDIA without relying on browser CORS", async () => {
  let captured;
  await withServer(async (url, init) => {
    captured = { url, init };
    return Response.json({ data: [{ id: "test-model" }] });
  }, async (origin) => {
    const response = await fetch(origin + "/v1/models", {
      headers: { Authorization: "Bearer local-test-key" }
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: [{ id: "test-model" }] });
    assert.equal(captured.url, "https://integrate.api.nvidia.com/v1/models");
    assert.equal(captured.init.headers.Authorization, "Bearer local-test-key");
  });
});

test("preserves streamed chat responses", async () => {
  await withServer(async (url, init) => {
    assert.equal(url, "https://integrate.api.nvidia.com/v1/chat/completions");
    assert.equal(init.method, "POST");
    assert.equal(init.headers.Authorization, "Bearer local-test-key");
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"hello"}}]}\\n\\n'));
        controller.enqueue(new TextEncoder().encode("data: [DONE]\\n\\n"));
        controller.close();
      }
    }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
  }, async (origin) => {
    const response = await fetch(origin + "/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer local-test-key",
        "Content-Type": "application/json",
        Accept: "text/event-stream"
      },
      body: JSON.stringify({ model: "test-model", messages: [], stream: true })
    });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /hello/);
  });
});

test("search is local and does not require an NVIDIA API key", async () => {
  await withServer(async () => {
    throw new Error("invalid provider must fail before external fetch");
  }, async (origin) => {
    const response = await fetch(origin + "/v1/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "invalid-provider", query: "local test" })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error.message, /provider/);
  });
});
