import test from "node:test";
import assert from "node:assert/strict";
import { searchInternals, handleSearchRequest } from "../worker/search.js";

test("normalizes search inputs and enforces result bounds", () => {
  assert.equal(searchInternals.normalizeQuery("  climate   change "), "climate change");
  assert.equal(searchInternals.normalizeLimit(8), 8);
  assert.throws(() => searchInternals.normalizeQuery("x"), /2〜400/);
  assert.throws(() => searchInternals.normalizeLimit(9), /1〜8/);
});

test("HTML text conversion decodes entities and removes markup", () => {
  assert.equal(searchInternals.htmlToText("<b>A &amp; B</b>"), "A & B");
});

test("result URLs reject executable and credential-bearing links", () => {
  assert.equal(searchInternals.safeResultUrl("javascript:alert(1)"), "");
  assert.equal(searchInternals.safeResultUrl("https://user:pass@example.com"), "");
  assert.equal(searchInternals.safeResultUrl("https://example.com/article"), "https://example.com/article");
});

test("DuckDuckGo result parser extracts title, clean URL and snippet", () => {
  const html = '<a class="result__a" href="https://example.com/a">Example &amp; Test</a><a class="result__snippet">A useful <b>summary</b>.</a>';
  const results = searchInternals.parseDuckDuckGoResults(html, 4);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Example & Test");
  assert.equal(results[0].url, "https://example.com/a");
  assert.equal(results[0].snippet, "A useful summary.");
});

test("academic results merge DOI duplicates while preserving both sources", () => {
  const openAlex = [{
    doi: "https://doi.org/10.1234/example",
    title: "A Research Paper",
    publication_year: 2023,
    cited_by_count: 12,
    authorships: [{ author: { display_name: "A. Author" } }],
    primary_location: { source: { display_name: "Example Journal" } },
    open_access: { oa_url: "https://example.com/open.pdf" }
  }];
  const crossref = [{
    DOI: "10.1234/example",
    title: ["A Research Paper"],
    author: [{ given: "A.", family: "Author" }],
    published: { "date-parts": [[2023, 4, 2]] },
    "container-title": ["Example Journal"],
    "is-referenced-by-count": 12,
    URL: "https://example.com/article"
  }];
  const merged = searchInternals.mergePaperResults(openAlex, crossref, 8);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].sources, ["OpenAlex", "Crossref"]);
  assert.equal(merged[0].doi, "10.1234/example");
  assert.equal(merged[0].year, 2023);
  assert.equal(merged[0].authors[0], "A. Author");
});

test("paper search retries one transient provider error and reports both providers", async () => {
  const originalFetch = globalThis.fetch; let openAlexCalls = 0;
  globalThis.fetch = async input => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "api.openalex.org") {
      openAlexCalls++;
      if (openAlexCalls === 1) return new Response("temporary", { status: 503 });
      return Response.json({ results: [{ doi: "https://doi.org/10.1234/retry", title: "Retry Recovered Paper", publication_year: 2024, authorships: [{ author: { display_name: "R. Author" } }] }] });
    }
    if (url.hostname === "api.crossref.org") return Response.json({ message: { items: [] } });
    throw new Error("unexpected provider " + url.hostname);
  };
  try {
    const result = await handleSearchRequest({ provider: "papers", query: "reliable retry test", limit: 4 });
    assert.equal(openAlexCalls, 2); assert.deepEqual(result.providerStatus, { openAlex: "ok", crossref: "ok" });
    assert.equal(result.results[0].title, "Retry Recovered Paper"); assert.deepEqual(result.warnings, []);
  } finally { globalThis.fetch = originalFetch; }
});
test("paper search returns partial results when one provider remains unavailable", async () => {
  const originalFetch = globalThis.fetch; let openAlexCalls = 0;
  globalThis.fetch = async input => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "api.openalex.org") { openAlexCalls++; return new Response("provider unavailable", { status: 503 }); }
    if (url.hostname === "api.crossref.org") return Response.json({ message: { items: [{
      DOI: "10.5678/crossref-only", title: ["Crossref Only Paper"], author: [{ given: "C.", family: "Author" }],
      published: { "date-parts": [[2022, 5, 1]] }, URL: "https://doi.org/10.5678/crossref-only"
    }] } });
    throw new Error("unexpected provider " + url.hostname);
  };
  try {
    const result = await handleSearchRequest({ provider: "papers", query: "partial provider test", limit: 4 });
    assert.equal(openAlexCalls, 2); assert.deepEqual(result.providerStatus, { openAlex: "failed", crossref: "ok" });
    assert.equal(result.results[0].title, "Crossref Only Paper"); assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /OpenAlex/);
  } finally { globalThis.fetch = originalFetch; }
});

test("search provider requests use manual redirects supported by Cloudflare Workers", async () => {
  const originalFetch = globalThis.fetch;
  let requestInit;
  globalThis.fetch = async (_url, init) => {
    requestInit = init;
    return new Response("ok", { status: 200 });
  };
  try {
    assert.equal(await searchInternals.requestText("https://example.com/test"), "ok");
    assert.equal(requestInit.redirect, "manual");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("search provider redirects are rejected without automatic follow", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    assert.equal(init.redirect, "manual");
    return new Response(null, { status: 302, headers: { Location: "https://example.org/next" } });
  };
  try {
    await assert.rejects(
      () => searchInternals.requestText("https://example.com/redirect"),
      /予期しないリダイレクト/
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Worker academic result merge keeps unique papers from both providers in ranked interleaved order",()=>{
 const openAlex=[
  {title:"OpenAlex A",publication_year:2025,authorships:[]},
  {title:"OpenAlex B",publication_year:2024,authorships:[]}
 ];
 const crossref=[
  {DOI:"10.1234/crossref-a",title:["Crossref A"],published:{"date-parts":[[2025]]},author:[]},
  {DOI:"10.1234/crossref-b",title:["Crossref B"],published:{"date-parts":[[2024]]},author:[]}
 ];
 const merged=searchInternals.mergePaperResults(openAlex,crossref,4);
 assert.deepEqual(merged.map(item=>item.title),["OpenAlex A","Crossref A","OpenAlex B","Crossref B"]);
 assert.deepEqual(merged.map(item=>item.sources[0]),["OpenAlex","Crossref","OpenAlex","Crossref"]);
});
