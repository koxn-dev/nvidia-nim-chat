import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const app=read("app.js"),html=read("index.html"),auto=read("nemotron-auto.js"),router=read("jina-search-router.js");
test("Auto search dispatches through the Jina router and has no automatic Worker search fallback",()=>{
 const start=app.indexOf("async function executeAutoSearchTool("),end=app.indexOf("async function executeAutoFetchUrlTool(",start);
 assert.ok(start>=0&&end>start);const dispatch=app.slice(start,end);
 assert.match(dispatch,/NimJinaSearchRouter\.execute/);assert.match(dispatch,/state\.config\.jinaKey/);
 assert.doesNotMatch(dispatch,/postWorkerJson|shouldFallbackSearchError|annotateSearchFallback/);
 assert.doesNotMatch(app,/function shouldFallbackSearchError/);
});
test("the agent prompt requires Jina-first and forbids invisible search-provider fallback",()=>{
 assert.match(auto,/すべてのWeb検索の起点はJina Search/);assert.match(auto,/自動フォールバックしない/);assert.match(router,/Jina Search/);
});
test("search types remain available for web, news, and image discovery",()=>{
 assert.match(app,/enum:\['web','news','images'\]/);assert.match(router,/normalizeSearchType/);
});
test("Pages app no longer calls the legacy Worker search endpoint",()=>{
 assert.doesNotMatch(app,/postWorkerJson\(['"]search['"]/);assert.match(html,/jina-search-router\.js\?v=2\.28\.0/);
});

test("the secondary research client is bibliographic metadata only, not another web or Wikipedia engine", () => {
 const research=read("research-search.js");
 assert.match(research,/searchPapers: searchPapersDirect/);
 assert.doesNotMatch(research,/searchWikipedia|wikipedia\.org|api\.php|duckduckgo\.com/i);
});
