import test from "node:test";
import assert from "node:assert/strict";
import "../jina-search-router.js";
const router=globalThis.NimJinaSearchRouter;
function makeJina(overrides={}){
 const calls=[];
 return {
  calls,
  normalizeQuery(value){const q=String(value||"").trim().replace(/\s+/g," ");if(q.length<2||q.length>400)throw new Error("query invalid");return q;},
  normalizeLimit(value,fallback=6){const n=value===undefined?fallback:Number(value);if(!Number.isInteger(n)||n<1||n>8)throw new Error("limit invalid");return n;},
  normalizeSearchType(value){const t=String(value||"web").toLowerCase();if(!["web","news","images"].includes(t))throw new Error("type invalid");return t;},
  async search(options,signal,key){calls.push({kind:"search",options,signal,key});if(overrides.search)return overrides.search(options,signal,key);return {ok:true,provider:"Jina Search",query:options.query,type:options.type,results:[]};},
  async fetchUrl(url,signal,key){calls.push({kind:"reader",url,signal,key});if(overrides.fetchUrl)return overrides.fetchUrl(url,signal,key);return {ok:true,provider:"Jina Reader",url,fetchedAt:"2026-12-13T00:00:00Z",text:"Article body",truncated:false};}
 };
}
test("general Web, news, and image search always call Jina Search directly",async()=>{
 for(const type of ["web","news","images"]){
  const jina=makeJina();
  const result=await router.execute("search_web",{query:"search routing test",type,limit:4},{jina,apiKey:"jina_key"});
  assert.equal(result.provider,"Jina Search");assert.equal(jina.calls.length,1);assert.equal(jina.calls[0].kind,"search");assert.equal(jina.calls[0].options.type,type);assert.equal(jina.calls[0].key,"jina_key");
 }
});
test("Jina authentication and connectivity errors propagate without database or alternate search calls",async()=>{
 for(const failure of [
  Object.assign(new Error("Jina API Keyを設定してください。"),{status:401,retryable:false}),
  Object.assign(new Error("Jina SearchがHTTP 403を返しました。"),{status:403,retryable:false}),
  Object.assign(new TypeError("Failed to fetch"),{retryable:true})
 ]){
  let databaseCalls=0;const jina=makeJina({search:async()=>{throw failure;}});
  await assert.rejects(()=>router.execute("search_papers",{query:"paper query"},{jina,apiKey:"bad_key",research:{searchPapers:async()=>{databaseCalls++;return {results:[]};}}}),error=>error===failure);
  assert.equal(databaseCalls,0);assert.equal(jina.calls.length,1);
 }
});
test("paper search calls Jina first and only then enriches with OpenAlex and Crossref",async()=>{
 const sequence=[];
 const jina=makeJina({search:async options=>{
  sequence.push("jina");assert.match(options.query,/research paper scholarly article/);
  return {ok:true,provider:"Jina Search",results:[{title:"Jina-discovered paper",url:"https://example.org/paper"}]};
 }});
 const research={async searchPapers(options){
  sequence.push("metadata");assert.equal(options.query,"quantum material");
  return {provider:"OpenAlex + Crossref",results:[{title:"Metadata record",doi:"10.1234/example"}]};
 }};
 const result=await router.execute("search_papers",{query:"quantum material",year_from:2020,year_to:2025,limit:5},{jina,research,apiKey:"jina_key"});
 assert.deepEqual(sequence,["jina","metadata"]);assert.equal(result.searchProvider,"Jina Search");
 assert.equal(result.primarySearch.results[0].title,"Jina-discovered paper");
 assert.equal(result.metadataEnrichment.results[0].title,"Metadata record");
 assert.match(result.note,/代替する検索エンジンとしては使いません/);
});
test("metadata enrichment failure preserves successful Jina paper results",async()=>{
 const jina=makeJina({search:async()=>({ok:true,provider:"Jina Search",results:[{title:"Primary result",url:"https://example.org/primary"}]})});
 const result=await router.execute("search_papers",{query:"robust search systems"},{jina,apiKey:"jina_key",research:{searchPapers:async()=>{throw new Error("Crossref unavailable");}}});
 assert.equal(result.primarySearch.results.length,1);assert.equal(result.metadataEnrichment,null);assert.match(result.warnings[0],/Crossref unavailable/);
});
test("Wikipedia discovery uses Jina Search and retrieves the matching article with Jina Reader",async()=>{
 const jina=makeJina({
  search:async()=>({ok:true,results:[
   {title:"Wrong language",url:"https://en.wikipedia.org/wiki/Test"},
   {title:"日本語記事",url:"https://ja.wikipedia.org/wiki/テスト"}
  ]}),
  fetchUrl:async url=>({url,text:"取得した記事本文",provider:"Jina Reader",fetchedAt:"now",truncated:false})
 });
 const result=await router.execute("search_wikipedia",{query:"テスト",language:"auto"},{jina,apiKey:"jina_key"});
 assert.equal(jina.calls[0].kind,"search");assert.match(jina.calls[0].options.query,/site:ja\.wikipedia\.org/);
 assert.equal(jina.calls[1].kind,"reader");assert.equal(result.language,"ja");assert.equal(result.results.length,1);
 assert.equal(result.results[0].title,"日本語記事");assert.equal(result.article.text,"取得した記事本文");
});
test("Wikipedia Reader failure stays visible as a warning while preserving Jina results",async()=>{
 const jina=makeJina({
  search:async()=>({ok:true,results:[{title:"Article",url:"https://en.wikipedia.org/wiki/Article"}]}),
  fetchUrl:async()=>{throw new Error("Reader unavailable");}
 });
 const result=await router.execute("search_wikipedia",{query:"article",language:"en"},{jina,apiKey:"jina_key"});
 assert.equal(result.results.length,1);assert.equal(result.article,null);assert.match(result.warnings[0],/Reader unavailable/);
});
test("contextual query remains within Jina's 400-character contract",()=>{
 const jina=makeJina(),query=router.contextualQuery("quantum "+"materials ".repeat(50),"site:ja.wikipedia.org",jina);
 assert.ok(query.length<=400);assert.match(query,/site:ja\.wikipedia\.org$/);
});
