import test from "node:test";
import assert from "node:assert/strict";
import "../math-engine.js";
import "../orchestrator-tools.js";
const tools=globalThis.NimOrchestratorTools;
test("legacy numeric evaluator remains compatible",()=>{
 assert.equal(tools.evaluateExpression("2 + 3 * (4 - 1)"),11);
 assert.equal(tools.evaluateExpression("(2 + 3)^2"),25);
 assert.equal(tools.evaluateExpression("-2^2"),-4);
 assert.equal(tools.evaluateExpression("sqrt(81)+abs(-2)"),11);
 assert.ok(Math.abs(tools.evaluateExpression("sin(pi/2)")-1)<1e-12);
 assert.equal(tools.evaluateExpression("max(3,9,4)"),9);
});
test("URL policy requires public HTTPS without credentials or literal IPs",()=>{
 assert.equal(tools.safeUrl("https://example.com/a").hostname,"example.com");
 assert.throws(()=>tools.safeUrl("http://example.com"),/HTTPS/);
 assert.throws(()=>tools.safeUrl("https://localhost"),/公開ドメイン/);
 assert.throws(()=>tools.safeUrl("https://192.168.0.1/"),/IPアドレス/);
 assert.throws(()=>tools.safeUrl("https://user:pass@example.com/"),/ユーザー名/);
});
test("JS sandbox validates empty and oversized code",()=>{
 assert.throws(()=>tools.validateJsCode("  "),/空です/);
 assert.throws(()=>tools.validateJsCode("x".repeat(12001)),/12,000/);
 assert.equal(tools.validateJsCode("console.log(1);"),"console.log(1);");
});
test("tool:calc accepts free-form math and symbolic operations",async()=>{
 assert.ok((await tools.execute("tool:calc","2+3*4")).includes("計算結果: 14"));
 assert.ok((await tools.execute("tool:calc","integrate(x^2,x)")).includes("記号積分"));
});
test("tool:calc returns numerical integration diagnostics",async()=>{
 const value=await tools.execute("tool:calc",JSON.stringify({op:"integrate",expr:"x^2",variable:"x",lower:0,upper:1}));
 assert.ok(value.includes("定積分の数値近似"));
 assert.ok(value.includes("推定絶対誤差"));
 assert.ok(value.includes("Gauss-Kronrod"));
});

test("tool:calc extracts Japanese instructions before parsing the formula",async()=>{
 assert.ok((await tools.execute("tool:calc","17*23を計算して")).includes("計算結果: 391"));
 assert.ok((await tools.execute("tool:calc","x^2を微分して")).includes("記号微分"));
 await assert.rejects(()=>tools.execute("tool:calc","これを計算して"),/数式|分離/);
});

test("auto tool calls use API-safe names and map to internal tool identifiers",()=>{
 const calc=tools.normalizeAutoToolCall({id:"call_calc",function:{name:"calculate",arguments:'{"expression":"17*23"}'}});
 assert.equal(calc.apiCall.function.name,"calculate");
 assert.equal(calc.toolId,"tool:calc");
 assert.equal(calc.value,"17*23");
 assert.equal(calc.apiCall.id,"call_calc");
 const time=tools.normalizeAutoToolCall({function:{name:"get_current_time",arguments:"{}"}},"auto_1_1");
 assert.equal(time.toolId,"tool:time");
 assert.equal(time.apiCall.id,"auto_1_1");
 const url=tools.normalizeAutoToolCall({id:"call_url",function:{name:"fetch_url",arguments:{url:"https://example.com"}}});
 assert.equal(url.toolId,"tool:fetch_url");
 assert.equal(url.value,"https://example.com");
 const js=tools.normalizeAutoToolCall({id:"call_js",function:{name:"run_javascript",arguments:'{"code":"1+1"}'}});
 assert.equal(js.toolId,"tool:js_eval");
 assert.equal(js.value,"1+1");
});
test("auto tool call validation rejects unsupported names and malformed arguments",()=>{
 assert.throws(()=>tools.normalizeAutoToolCall({id:"x",function:{name:"tool:calc",arguments:'{"expression":"2+2"}'}}),/許可されていない関数名/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:"x",function:{name:"calculate",arguments:'{"expression":2}'}}),/文字列/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:"x",function:{name:"calculate",arguments:'{"expression":"2+2","extra":true}'}}),/未知のツール引数/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:"x",function:{name:"fetch_url",arguments:"{"}}),/正しいJSON/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:"x",function:{name:"get_current_time",arguments:'{"extra":true}'}}),/未知のツール引数/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:"x",function:{name:"calculate",arguments:JSON.stringify({expression:"x".repeat(12001)})}}),/長すぎます/);
});
test("unit conversion supports length, mass, time and temperature",()=>{
 assert.match(tools.convertUnits({value:1,from:"km",to:"m"}),/1000 m/);
 assert.match(tools.convertUnits({value:0,from:"c",to:"f"}),/32 f/);
 assert.throws(()=>tools.convertUnits({value:1,from:"kg",to:"km"}),/対応していない/);
});
test("text analysis returns deterministic counts",()=>{
 const result=JSON.parse(tools.analyzeText("hello world\n\n日本語"));
 assert.equal(result.lines,3);assert.equal(result.paragraphs,2);assert.equal(result.words,3);
});
test("JSON inspection distinguishes valid and invalid input",()=>{
 assert.equal(JSON.parse(tools.inspectJson('{"a":1}')).valid,true);
 assert.match(tools.inspectJson("{bad"),/^JSON_INVALID:/);
});
test("statistics calculates population standard deviation and median",()=>{
 const result=JSON.parse(tools.calculateStatistics({values:[1,2,3,4]}));
 assert.equal(result.mean,2.5);assert.equal(result.median,2.5);assert.equal(result.stddev,Math.sqrt(1.25));
});
test("expanded auto tool registry validates new tool calls",()=>{
 const units=tools.normalizeAutoToolCall({id:"u1",function:{name:"convert_units",arguments:'{"value":1,"from":"km","to":"m"}'}});
 assert.equal(units.toolId,"tool:convert_units");assert.equal(units.value.from,"km");
 const stats=tools.normalizeAutoToolCall({id:"s1",function:{name:"calculate_statistics",arguments:'{"values":[1,2,3],"operation":"mean"}'}});
 assert.equal(stats.toolId,"tool:calculate_statistics");assert.deepEqual(stats.value.values,[1,2,3]);
 assert.throws(()=>tools.normalizeAutoToolCall({id:"x",function:{name:"convert_units",arguments:'{"value":"1","from":"km","to":"m"}'}}),/有限数値/);
});

test("document tool calls validate names, line ranges and page numbers",()=>{
 const list=tools.normalizeAutoToolCall({id:"l1",function:{name:"list_attachments",arguments:"{}"}});
 assert.equal(list.toolId,"tool:list_attachments");
 const read=tools.normalizeAutoToolCall({id:"r1",function:{name:"read_attachment",arguments:JSON.stringify({file_name:"report.pdf",start_line:5,end_line:10,section:"ページ 2"})}});
 assert.equal(read.toolId,"tool:read_attachment");assert.equal(read.value.start_line,5);
 const page=tools.normalizeAutoToolCall({id:"p1",function:{name:"read_pdf_page",arguments:'{"file_name":"report.pdf","page":3}'}});
 assert.equal(page.toolId,"tool:read_pdf_page");assert.equal(page.value.page,3);
 const sheet=tools.normalizeAutoToolCall({id:"s1",function:{name:"read_spreadsheet_range",arguments:'{"file_name":"data.xlsx","sheet":"Sales","range":"A1:D10"}'}});
 assert.equal(sheet.toolId,"tool:read_spreadsheet_range");assert.equal(sheet.value.range,"A1:D10");
 const inspect=tools.normalizeAutoToolCall({id:"i1",function:{name:"inspect_spreadsheet",arguments:'{"file_name":"data.xlsx"}'}});
 assert.equal(inspect.value.file_name,"data.xlsx");
 assert.throws(()=>tools.normalizeAutoToolCall({id:"x",function:{name:"read_pdf_page",arguments:'{"file_name":"report.pdf","page":"1"}'}}),/有限数値/);
});

test("normalizes isolated Python execution and artifact-generation tool calls",()=>{
 const pyCode=["import math","print(math.sqrt(81))"].join(String.fromCharCode(10));
 const python=tools.normalizeAutoToolCall({id:"py1",function:{name:"run_python",arguments:JSON.stringify({code:pyCode,packages:["numpy"],timeout_ms:15000})}});
 assert.equal(python.toolId,"tool:run_python");
 assert.equal(python.value.code,pyCode);
 assert.deepEqual(python.value.packages,["numpy"]);
 assert.equal(python.value.timeout_ms,15000);
 const artifact=tools.normalizeAutoToolCall({id:"file1",function:{name:"create_artifact",arguments:JSON.stringify({format:"xlsx",filename:"report.xlsx",data:{sheets:[{name:"Sales",headers:["Month","Value"],rows:[["Jan",10]]}]}})}});
 assert.equal(artifact.toolId,"tool:create_artifact");
 assert.equal(artifact.value.format,"xlsx");
 assert.equal(artifact.value.data.sheets[0].name,"Sales");
 const diagram=tools.normalizeAutoToolCall({id:"diagram1",function:{name:"create_artifact",arguments:JSON.stringify({format:"svg",filename:"flow.svg",data:{diagram:{nodes:[{id:"a",label:"Start"}],edges:[]}}})}});
 assert.equal(diagram.value.data.diagram.nodes[0].id,"a");
});
test("rejects unsupported packages and malformed artifact tool arguments",()=>{
 assert.throws(()=>tools.normalizeAutoToolCall({id:"badpy",function:{name:"run_python",arguments:JSON.stringify({code:"print(1)",packages:[{}]})}}),/文字列配列/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:"badfile",function:{name:"create_artifact",arguments:'{"format":"pdf","filename":3}'}}),/文字列/);
});


test('search tool calls are normalized with constrained provider arguments',()=>{
 const web=tools.normalizeAutoToolCall({id:'sw1',function:{name:'search_web',arguments:JSON.stringify({query:'climate change',limit:5})}});
 assert.equal(web.toolId,'tool:search_web');assert.equal(web.value.query,'climate change');assert.equal(web.value.limit,5);
 const papers=tools.normalizeAutoToolCall({id:'sp1',function:{name:'search_papers',arguments:JSON.stringify({query:'learning outcomes',year_from:2018,year_to:2025})}});
 assert.equal(papers.toolId,'tool:search_papers');assert.equal(papers.value.year_from,2018);
 const wiki=tools.normalizeAutoToolCall({id:'wk1',function:{name:'search_wikipedia',arguments:JSON.stringify({query:'飛騨市',language:'ja'})}});
 assert.equal(wiki.toolId,'tool:search_wikipedia');assert.equal(wiki.value.language,'ja');
 assert.throws(()=>tools.normalizeAutoToolCall({id:'bad',function:{name:'search_web',arguments:JSON.stringify({query:'x',extra:true})}}),/未知のツール引数/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:'bad2',function:{name:'search_papers',arguments:JSON.stringify({query:'xx',year_from:'2020'})}}),/有限数値/);
});

test("tool result verification rejects empty and explicit error results without caching them",()=>{
 const empty=tools.verifyToolResult("tool:search_web","  ");
 assert.equal(empty.ok,false);assert.equal(empty.kind,"empty_result");
 const structured=tools.verifyToolResult("tool:create_artifact",JSON.stringify({success:false,error:"保存に失敗"}));
 assert.equal(structured.ok,false);assert.equal(structured.error,"保存に失敗");
 const explicit=tools.verifyToolResult("tool:run_python",'{"ok":false,"message":"Worker crashed"}');
 assert.equal(explicit.ok,false);assert.equal(explicit.error,"Worker crashed");
});
test("tool result verification preserves valid empty-search and invalid-JSON findings as successful tool results",()=>{
 assert.equal(tools.verifyToolResult("tool:search_web",'{"results":[]}').ok,true);
 const invalid=tools.verifyToolResult("tool:inspect_json","JSON_INVALID: Unexpected token");
 assert.equal(invalid.ok,true);assert.equal(invalid.content,"JSON_INVALID: Unexpected token");
});
test("JavaScript sandbox failures are surfaced as rejected tool executions",async()=>{
 await assert.rejects(()=>tools.execute("tool:js_eval","console.log(1)"),/隔離実行環境/);
});

test('tool registry exposes bounded, normalized argument contracts for all tools', () => {
 const names=tools.listAutoToolNames();
 assert.ok(names.includes('read_canvas'));
 assert.ok(names.includes('run_canvas_python'));
 assert.ok(names.includes('read_spreadsheet_range'));
 assert.equal(new Set(names).size,names.length);
 const page=tools.normalizeAutoToolCall({id:'canvas-page',function:{name:'read_canvas',arguments:JSON.stringify({start:24000,max_chars:12000})}});
 assert.deepEqual(page.value,{start:24000,max_chars:12000});
 assert.throws(()=>tools.normalizeAutoToolCall({id:'bad-page',function:{name:'read_canvas',arguments:'{"start":-1}'}}),/0 以上/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:'bad-size',function:{name:'read_canvas',arguments:'{"max_chars":25000}'}}),/24000 以下/);
});

test('tool schemas enforce package allowlists, timeouts, output formats and data sizes', () => {
 assert.throws(()=>tools.normalizeAutoToolCall({id:'bad-package',function:{name:'run_python',arguments:JSON.stringify({code:'print(1)',packages:['unknown-lib']})}}),/未対応/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:'bad-timeout',function:{name:'run_python',arguments:JSON.stringify({code:'print(1)',timeout_ms:90000})}}),/60000 以下/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:'bad-format',function:{name:'create_artifact',arguments:JSON.stringify({format:'exe',filename:'x.exe'})}}),/未対応/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:'bad-data',function:{name:'create_artifact',arguments:JSON.stringify({format:'json',filename:'x.json',data:{payload:'x'.repeat(181000)}})}}),/大きすぎます/);
});

test('cross-field document and paper arguments are checked before execution', () => {
 assert.throws(()=>tools.normalizeAutoToolCall({id:'years',function:{name:'search_papers',arguments:JSON.stringify({query:'AI',year_from:2025,year_to:2020})}}),/year_fromはyear_to以下/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:'lines',function:{name:'read_attachment',arguments:JSON.stringify({file_name:'a.txt',start_line:20,end_line:10})}}),/end_lineはstart_line以上/);
 assert.throws(()=>tools.normalizeAutoToolCall({id:'range',function:{name:'read_pdf_page',arguments:JSON.stringify({file_name:'a.pdf',page:0})}}),/1 以上/);
});


test("search_web validates the supported Jina search types", () => {
 const news=tools.normalizeAutoToolCall({id:"news",function:{name:"search_web",arguments:JSON.stringify({query:"latest news",type:"news",limit:5})}});
 assert.equal(news.value.type,"news");
 assert.throws(()=>tools.normalizeAutoToolCall({id:"bad-type",function:{name:"search_web",arguments:JSON.stringify({query:"latest news",type:"video"})}}),/未対応/);
});

test("legacy URL fetch uses a supported manual redirect mode and rejects redirects explicitly",async()=>{
 const originalFetch=globalThis.fetch;
 let requestInit=null;
 globalThis.fetch=async(_url,init)=>{
  requestInit=init;
  return new Response("",{status:302,headers:{Location:"https://example.org/next"}});
 };
 try{
  await assert.rejects(()=>tools.execute("tool:fetch_url","https://example.com/redirect"),/リダイレクト/);
  assert.equal(requestInit.redirect,"manual");
 }finally{globalThis.fetch=originalFetch;}
});

test("Jina Reader URL input limit matches its 4096-character client bound", () => {
 const url = "https://example.com/" + "a".repeat(3000);
 const call = tools.normalizeAutoToolCall({
  id: "long_reader_url",
  function: { name: "fetch_url", arguments: JSON.stringify({ url }) }
 });
 assert.equal(call.value, url);
 const tooLong = "https://example.com/" + "a".repeat(4100);
 assert.throws(() => tools.normalizeAutoToolCall({
  id: "too_long_reader_url",
  function: { name: "fetch_url", arguments: JSON.stringify({ url: tooLong }) }
 }), /長すぎます/);
});
