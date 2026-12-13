import test from "node:test";
import assert from "node:assert/strict";
import "../research-search.js";

const client = globalThis.NimResearchSearch;

test("academic search sends OpenAlex and Crossref requests directly from Pages", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    calls.push({ url, init });
    if (url.hostname === "api.openalex.org") {
      return Response.json({ results: [{
        doi: "https://doi.org/10.1234/direct",
        title: "Direct Browser Search",
        publication_year: 2025,
        cited_by_count: 3,
        authorships: [{ author: { display_name: "A. Researcher" } }]
      }] });
    }
    if (url.hostname === "api.crossref.org") {
      return Response.json({ message: { items: [{
        DOI: "10.1234/direct",
        title: ["Direct Browser Search"],
        author: [{ given: "A.", family: "Researcher" }],
        published: { "date-parts": [[2025, 3, 12]] },
        "is-referenced-by-count": 3
      }] } });
    }
    throw new Error("unexpected host " + url.hostname);
  };
  try {
    const result = await client.searchPapers({ query: "browser direct research", limit: 4 });
    assert.equal(result.transport, "GitHub Pages direct");
    assert.deepEqual(result.providerStatus, { openAlex: "ok", crossref: "ok" });
    assert.equal(result.results.length, 1);
    assert.deepEqual(result.results[0].sources, ["OpenAlex", "Crossref"]);
    assert.equal(calls.length, 2);
    for (const call of calls) {
      assert.equal(call.init.mode, "cors");
      assert.equal(call.init.credentials, "omit");
      assert.equal(call.init.redirect, "follow");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Wikipedia sends origin=* on both direct MediaWiki API calls", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    calls.push({ url, init });
    if (url.searchParams.get("list") === "search") {
      return Response.json({ query: { search: [{
        pageid: 42, title: "テスト記事", snippet: "説明 <b>本文</b>", timestamp: "2026-12-12T00:00:00Z"
      }] } });
    }
    return Response.json({ query: { pages: [{
      pageid: 42, title: "テスト記事", fullurl: "https://ja.wikipedia.org/wiki/テスト記事", extract: "導入本文"
    }] } });
  };
  try {
    const result = await client.searchWikipedia({ query: "テスト記事", limit: 3, language: "ja" });
    assert.equal(result.transport, "GitHub Pages direct");
    assert.equal(result.results[0].title, "テスト記事");
    assert.equal(result.results[0].extract, "導入本文");
    assert.equal(calls.length, 2);
    for (const call of calls) {
      assert.equal(call.url.searchParams.get("origin"), "*");
      assert.equal(call.init.mode, "cors");
      assert.equal(call.init.credentials, "omit");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("direct academic search retains partial provider success and reports failures", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "api.openalex.org") return Response.json({ results: [{
      title: "OpenAlex only", publication_year: 2024, authorships: []
    }] });
    if (url.hostname === "api.crossref.org") throw new TypeError("CORS blocked");
    throw new Error("unexpected host");
  };
  try {
    const result = await client.searchPapers({ query: "partial direct test", limit: 4 });
    assert.equal(result.providerStatus.openAlex, "ok");
    assert.equal(result.providerStatus.crossref, "failed");
    assert.equal(result.results[0].title, "OpenAlex only");
    assert.match(result.warnings[0], /Crossref/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("invalid query, language, and year range fail before any request", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected"); };
  try {
    await assert.rejects(() => client.searchPapers({ query: "x" }), /2〜400/);
    await assert.rejects(() => client.searchPapers({ query: "paper", year_from: 2028, year_to: 2020 }), /year_fromはyear_to以下/);
    await assert.rejects(() => client.searchWikipedia({ query: "topic", language: "fr" }), /languageはauto・ja・en/);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
