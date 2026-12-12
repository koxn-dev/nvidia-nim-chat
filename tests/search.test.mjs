import test from "node:test";
import assert from "node:assert/strict";
import { searchInternals } from "../worker/search.js";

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
