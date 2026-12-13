(function (root) {
"use strict";
const MAX_QUERY_LENGTH=400;
function cleanQuery(value,jina){if(!jina||typeof jina.normalizeQuery!=="function")throw new Error("Jina Searchクライアントが正しく読み込まれていません。");return jina.normalizeQuery(value);}
function contextualQuery(value,context,jina){
 const query=cleanQuery(value,jina),suffix=String(context||"").trim().replace(/\s+/g," ");
 if(!suffix)return query;
 if(suffix.length+3>MAX_QUERY_LENGTH)throw new Error("Jina Searchの検索条件が長すぎます。");
 const maxBaseLength=MAX_QUERY_LENGTH-suffix.length-1;
 if(query.length<=maxBaseLength)return query+" "+suffix;
 let base=query.slice(0,maxBaseLength);
 const cut=Math.max(base.lastIndexOf(" "),base.lastIndexOf("。"),base.lastIndexOf("、"),base.lastIndexOf(";"),base.lastIndexOf("；"));
 if(cut>=Math.floor(maxBaseLength*0.55))base=base.slice(0,cut);
 return base.trim()+" "+suffix;
}
function validateYearFilters(args){
 const currentYear=new Date().getUTCFullYear(),from=args.year_from===undefined?null:Number(args.year_from),to=args.year_to===undefined?null:Number(args.year_to);
 for(const [name,year] of [["year_from",from],["year_to",to]])if(year!==null&&(!Number.isInteger(year)||year<1800||year>currentYear+1))throw new Error(name+"は1800〜翌年の整数で指定してください。");
 if(from!==null&&to!==null&&from>to)throw new Error("year_fromはyear_to以下にしてください。");
}
function wikipediaLanguage(value,query){const requested=String(value||"auto").trim().toLowerCase();if(!["auto","ja","en"].includes(requested))throw new Error("Wikipediaのlanguageはauto・ja・enのいずれかです。");if(requested!=="auto")return requested;return /[\u3040-\u30ff\u3400-\u9fff]/.test(query)?"ja":"en";}
function isWikipediaResult(item,language){try{const url=new URL(String(item&&item.url||""));return url.protocol==="https:"&&url.hostname.toLowerCase()===language+".wikipedia.org";}catch(_){return false;}}
function warningText(error){return String(error&&error.message||error||"補完情報を取得できませんでした。").replace(/\s+/g," ").slice(0,240);}
async function execute(toolName,args,dependencies){
 const input=args&&typeof args==="object"&&!Array.isArray(args)?args:{},deps=dependencies&&typeof dependencies==="object"?dependencies:{};
 const jina=deps.jina,research=deps.research,signal=deps.signal,apiKey=deps.apiKey;
 if(!jina||typeof jina.search!=="function"||typeof jina.fetchUrl!=="function")throw new Error("Jina Search／Readerクライアントが読み込まれていません。ページを再読み込みしてください。");
 if(!["search_web","search_papers","search_wikipedia"].includes(toolName))throw new Error("未対応の検索ツールです: "+String(toolName||""));
 const query=cleanQuery(input.query,jina),limit=jina.normalizeLimit(input.limit,6);
 if(toolName==="search_web"){
  const type=typeof jina.normalizeSearchType==="function"?jina.normalizeSearchType(input.type):(input.type||"web");
  return jina.search({query,limit,type},signal,apiKey);
 }
 if(toolName==="search_papers"){
  validateYearFilters(input);
  const primaryQuery=contextualQuery(query,"research paper scholarly article",jina);
  const primarySearch=await jina.search({query:primaryQuery,limit,type:"web"},signal,apiKey);
  let metadataEnrichment=null;const warnings=[];
  if(research&&typeof research.searchPapers==="function"){
   try{metadataEnrichment=await research.searchPapers({query,limit,year_from:input.year_from,year_to:input.year_to},signal);}
   catch(error){if(signal&&signal.aborted||error&&error.name==="AbortError")throw error;warnings.push("書誌情報の補完（OpenAlex／Crossref）: "+warningText(error));}
  }else warnings.push("書誌情報の補完クライアントが利用できません。");
  return {ok:true,provider:"Jina Search (primary) + OpenAlex/Crossref (metadata enrichment)",searchProvider:"Jina Search",query,primarySearch,metadataEnrichment,warnings,note:"Jina Searchが論文候補の発見元です。OpenAlex／Crossrefは書誌情報の補完専用で、Jinaの接続失敗・認証失敗を代替する検索エンジンとしては使いません。"};
 }
 const language=wikipediaLanguage(input.language,query),primaryQuery=contextualQuery(query,"site:"+language+".wikipedia.org",jina);
 const primarySearch=await jina.search({query:primaryQuery,limit,type:"web"},signal,apiKey);
 const results=(Array.isArray(primarySearch.results)?primarySearch.results:[]).filter(item=>isWikipediaResult(item,language));
 let article=null;const warnings=[];
 if(results.length){
  try{const page=await jina.fetchUrl(results[0].url,signal,apiKey);article={title:results[0].title,url:page.url||results[0].url,provider:"Jina Reader",fetchedAt:page.fetchedAt,text:String(page.text||"").slice(0,10000),truncated:Boolean(page.truncated)};}
  catch(error){if(signal&&signal.aborted||error&&error.name==="AbortError")throw error;warnings.push("記事本文の取得（Jina Reader）: "+warningText(error));}
 }
 return {ok:true,provider:"Jina Search + Jina Reader",searchProvider:"Jina Search",query,language,results,unscopedCandidates:results.length?[]:(Array.isArray(primarySearch.results)?primarySearch.results:[]),scopeMatched:results.length>0,article,warnings,note:results.length?"Wikipediaの記事候補はJina Search、本文はJina Readerで取得しています。重要な記述は記事内の出典や独立した資料でも確認してください。":"Jina Searchは成功しましたが、指定言語のWikipediaドメインに一致する記事候補はありませんでした。unscopedCandidatesは未確認の候補であり、Wikipedia記事とは限りません。"};
}
root.NimJinaSearchRouter=Object.freeze({execute,contextualQuery,wikipediaLanguage,isWikipediaResult});
})(globalThis);
