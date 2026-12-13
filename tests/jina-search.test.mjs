import test from "node:test";
import assert from "node:assert/strict";
import "../jina-search.js";

const client = globalThis.NimJinaSearch;
const KEY = "jina_test_key";

test("Jina Search runs directly from the browser using the supplied API key", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  let requestInit;
  globalThis.fetch = async (input, init) => {
    requestedUrl = String(input);
    requestInit = init;
    return Response.json({
      code: 200,
      status: 20000,
      data: [{
        title: "Official source",
        url: "https://example.com/article",
        description: "A useful result summary.",
        publishedTime: "2026-12-12T10:00:00Z"
      }]
    });
  };
  try {
    const result = await client.search({ query: "検索テスト", limit: 4 }, undefined, KEY);
    const url = new URL(requestedUrl);
    assert.equal(url.hostname, "s.jina.ai");
    assert.equal(decodeURIComponent(url.pathname), "/検索テスト");
    assert.equal(url.searchParams.get("num"), "4");
    assert.equal(url.searchParams.get("type"), "web");
    assert.equal(url.searchParams.get("gl"), "JP");
    assert.equal(url.searchParams.get("hl"), "ja");
    assert.equal(requestInit.method, "GET");
    assert.equal(requestInit.mode, "cors");
    assert.equal(requestInit.credentials, "omit");
    assert.equal(requestInit.redirect, "follow");
    assert.equal(requestInit.headers.Accept, "application/json");
    assert.equal(requestInit.headers.Authorization, "Bearer " + KEY);
    assert.equal(requestInit.headers["X-Respond-With"], "no-content");
    assert.equal(result.provider, "Jina Search (GitHub Pages direct)");
    assert.equal(result.results.length, 1);
    assert.equal(result.results[0].title, "Official source");
    assert.equal(result.results[0].snippet, "A useful result summary.");
    assert.equal(result.results[0].publishedDate, "2026-12-12T10:00:00Z");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Jina Reader fetches a public HTTPS URL directly with the supplied key", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  let requestInit;
  globalThis.fetch = async (input, init) => {
    requestedUrl = String(input);
    requestInit = init;
    return Response.json({
      code: 200,
      status: 20000,
      data: {
        url: "https://example.com/article",
        content: "# Article\n\nMain text."
      }
    });
  };
  try {
    const result = await client.fetchUrl("https://example.com/article", undefined, KEY);
    const url = new URL(requestedUrl);
    assert.equal(url.hostname, "r.jina.ai");
    assert.equal(url.searchParams.get("url"), "https://example.com/article");
    assert.equal(requestInit.method, "GET");
    assert.equal(requestInit.headers.Accept, "application/json");
    assert.equal(requestInit.headers.Authorization, "Bearer " + KEY);
    assert.equal(requestInit.headers["X-Respond-With"], "markdown");
    assert.equal(requestInit.headers["X-Token-Budget"], "8000");
    assert.equal(result.text, "# Article\n\nMain text.");
    assert.equal(result.url, "https://example.com/article");
    assert.equal(result.truncated, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Jina APIs require a user-provided key and never issue anonymous requests", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected network call"); };
  try {
    await assert.rejects(() => client.search({ query: "test query" }), /Jina API Key/);
    await assert.rejects(() => client.fetchUrl("https://example.com/"), /Jina API Key/);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Jina Reader rejects non-public, non-HTTPS, and oversized URLs before network access", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected network call"); };
  try {
    const invalidUrls = [
      "http://example.com/",
      "https://localhost/",
      "https://127.0.0.1/admin",
      "https://example.local/",
      "https://printer.corp/",
      "https://router.home.arpa/",
      "https://example.com:8443/",
      "https://example.com/" + "x".repeat(4100)
    ];
    for (const url of invalidUrls) {
      await assert.rejects(
        () => client.fetchUrl(url, undefined, KEY),
        /HTTPS|公開ドメイン|IPアドレス|4096文字/
      );
    }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Jina Reader response bodies are bounded before JSON parsing", async () => {
  client.clearCache();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("x".repeat(1024 * 1024 + 1), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
  try {
    await assert.rejects(
      () => client.fetchUrl("https://example.com/article", undefined, KEY),
      /サイズ上限（1 MiB）/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Jina query normalization and limits are validated", () => {
  assert.equal(client.normalizeQuery("  climate   change "), "climate change");
  assert.equal(client.normalizeLimit(8, 6), 8);
  assert.throws(() => client.normalizeQuery("x"), /2〜400/);
  assert.throws(() => client.normalizeLimit(9, 6), /1〜8/);
  assert.throws(() => client.requireApiKey("bad\nkey"), /形式/);
});


test("Jina Search supports the news type and caches successful results briefly", async () => {
  const originalFetch = globalThis.fetch;
  client.clearCache();
  let calls = 0;
  let requestedUrl = "";
  globalThis.fetch = async input => {
    calls++;
    requestedUrl = String(input);
    return Response.json({ code: 200, status: 20000, data: [{
      title: "Latest report", url: "https://example.com/news", description: "News summary"
    }] });
  };
  try {
    const first = await client.search({ query: "latest technology news", type: "news" }, undefined, KEY);
    assert.equal(new URL(requestedUrl).searchParams.get("type"), "news");
    assert.equal(first.type, "news");
    const second = await client.search({ query: "latest technology news", type: "news" }, undefined, KEY);
    assert.equal(calls, 1);
    assert.equal(second.cached, true);
    assert.equal(second.results[0].title, "Latest report");
  } finally {
    client.clearCache();
    globalThis.fetch = originalFetch;
  }
});

test("Jina Search retries one temporary upstream failure but does not retry authentication errors", async () => {
  const originalFetch = globalThis.fetch;
  client.clearCache();
  let transientCalls = 0;
  globalThis.fetch = async () => {
    transientCalls++;
    if (transientCalls === 1) return Response.json({ detail: "temporary failure" }, {
      status: 503, headers: { "Retry-After": "0" }
    });
    return Response.json({ code: 200, status: 20000, data: [{
      title: "Recovered", url: "https://example.com/recovered"
    }] });
  };
  try {
    const result = await client.search({ query: "temporary retry scenario" }, undefined, KEY);
    assert.equal(transientCalls, 2);
    assert.equal(result.results[0].title, "Recovered");
  } finally {
    client.clearCache();
    globalThis.fetch = originalFetch;
  }
  let authCalls = 0;
  globalThis.fetch = async () => {
    authCalls++;
    return Response.json({ detail: "invalid key" }, { status: 401 });
  };
  try {
    await assert.rejects(() => client.search({ query: "authentication scenario" }, undefined, KEY), error => error.status === 401 && error.retryable === false);
    assert.equal(authCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Jina Search treats a valid empty result set as a successful search", async () => {
  const originalFetch = globalThis.fetch;
  client.clearCache();
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ code: 200, status: 20000, data: [] }); };
  try {
    const result = await client.search({ query: "no matching search result" }, undefined, KEY);
    assert.equal(result.ok, true);
    assert.equal(result.empty, true);
    assert.deepEqual(result.results, []);
    assert.match(result.note, /該当する検索結果/);
    const repeated = await client.search({ query: "no matching search result" }, undefined, KEY);
    assert.equal(repeated.cached, true);
    assert.equal(calls, 1);
  } finally {
    client.clearCache();
    globalThis.fetch = originalFetch;
  }
});

test("Jina Search validates type and region parameters before network access", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected fetch"); };
  try {
    await assert.rejects(() => client.search({ query: "valid query", type: "video" }, undefined, KEY), /検索タイプ/);
    await assert.rejects(() => client.search({ query: "valid query", gl: "JPN" }, undefined, KEY), /glは2文字/);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Jina cache is isolated between API keys for Search and Reader", async () => {
  const originalFetch = globalThis.fetch;
  client.clearCache();
  const calls = [];
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    calls.push(url.hostname);
    if (url.hostname === "s.jina.ai") {
      return Response.json({ code: 200, status: 20000, data: [{
        title: "Key scoped result " + calls.length,
        url: "https://example.com/key-scope"
      }] });
    }
    return Response.json({ code: 200, status: 20000, data: {
      url: "https://example.com/key-scope-reader",
      content: "Reader key scope " + calls.length
    } });
  };
  try {
    const searchA = await client.search({ query: "cache key namespace search" }, undefined, "jina_key_A");
    const searchB = await client.search({ query: "cache key namespace search" }, undefined, "jina_key_B");
    assert.equal(searchA.cached, undefined);
    assert.equal(searchB.cached, undefined);
    assert.equal(calls.filter(host => host === "s.jina.ai").length, 2);

    const readerA = await client.fetchUrl("https://example.com/key-scope-reader", undefined, "jina_key_A");
    const readerB = await client.fetchUrl("https://example.com/key-scope-reader", undefined, "jina_key_B");
    assert.equal(readerA.cached, undefined);
    assert.equal(readerB.cached, undefined);
    assert.equal(calls.filter(host => host === "r.jina.ai").length, 2);
  } finally {
    client.clearCache();
    globalThis.fetch = originalFetch;
  }
});

test("Jina Search sends a validated domain scope and includes it in the cache key", async () => {
  const originalFetch = globalThis.fetch;
  client.clearCache();
  const scopes = [];
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    scopes.push(url.searchParams.get("site"));
    return Response.json({ code: 200, status: 20000, data: [] });
  };
  try {
    await client.search({ query: "site scope regression", site: "https://ja.wikipedia.org" }, undefined, KEY);
    await client.search({ query: "site scope regression", site: "https://en.wikipedia.org" }, undefined, KEY);
    assert.deepEqual(scopes, ["https://ja.wikipedia.org", "https://en.wikipedia.org"]);
    await assert.rejects(
      () => client.search({ query: "unsafe site value", site: "https://example.com/path" }, undefined, KEY),
      /パスを含まないHTTPS/
    );
  } finally {
    client.clearCache();
    globalThis.fetch = originalFetch;
  }
});

test("Jina image search keeps image URLs, source pages, and dimensions", async () => {
  const originalFetch = globalThis.fetch;
  client.clearCache();
  globalThis.fetch = async () => Response.json({ code: 200, status: 20000, data: [
    {
      title: "Example image",
      url: "https://example.com/gallery/item",
      imageUrl: "https://cdn.example.com/images/item.jpg",
      imageWidth: 1200,
      imageHeight: 800,
      description: "Image description"
    },
    { title: "Image URL only", imageUrl: "https://cdn.example.com/images/solo.jpg" },
    { title: "Image direct URL", url: "https://cdn.example.com/images/direct.png" }
  ] });
  try {
    const result = await client.search({ query: "image metadata regression", type: "images" }, undefined, KEY);
    assert.equal(result.imageCount, 3);
    assert.equal(result.results[0].url, "https://example.com/gallery/item");
    assert.equal(result.results[0].sourceUrl, "https://example.com/gallery/item");
    assert.equal(result.results[0].imageUrl, "https://cdn.example.com/images/item.jpg");
    assert.equal(result.results[0].imageWidth, 1200);
    assert.equal(result.results[0].imageHeight, 800);
    assert.equal(result.results[1].url, "https://cdn.example.com/images/solo.jpg");
    assert.equal(result.results[2].imageUrl, "https://cdn.example.com/images/direct.png");
  } finally {
    client.clearCache();
    globalThis.fetch = originalFetch;
  }
});

test("Jina respects long Retry-After values instead of retrying too early", async () => {
  const originalFetch = globalThis.fetch;
  client.clearCache();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({ detail: "rate limited" }, { status: 429, headers: { "Retry-After": "60" } });
  };
  try {
    await assert.rejects(
      () => client.search({ query: "long retry-after regression" }, undefined, KEY),
      error => error.retryable === false && error.retryAfterMs === 60000 && /約60秒後/.test(error.message)
    );
    assert.equal(calls, 1);
  } finally {
    client.clearCache();
    globalThis.fetch = originalFetch;
  }
});
