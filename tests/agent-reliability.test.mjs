import test from "node:test";
import assert from "node:assert/strict";
import "../math-engine.js";
import "../orchestrator-tools.js";
import "../agent-reliability.js";
import { readFileSync } from "node:fs";
const tools=globalThis.NimOrchestratorTools,reliability=globalThis.NimAgentReliability;
const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
const fixtures={
 read_canvas:{},update_canvas:{content:"# Updated",type:"markdown",title:"Test"},run_canvas_python:{code:"print(2 + 2)"},
 calculate:{expression:"17 * 23"},get_current_time:{},fetch_url:{url:"https://example.com/"},
 search_web:{query:"test query"},search_papers:{query:"test paper"},search_wikipedia:{query:"test topic",language:"ja"},
 run_javascript:{code:"console.log(2 + 2)"},convert_units:{value:1,from:"km",to:"m"},analyze_text:{text:"A short test sentence."},
 inspect_json:{json:JSON.stringify({ok:true})},calculate_statistics:{values:[1,2,3],operation:"mean"},run_python:{code:"print(2 + 2)"},
 create_artifact:{format:"txt",filename:"result.txt",content:"done"},list_attachments:{},read_attachment:{file_name:"notes.txt"},
 search_attachment:{file_name:"notes.txt",query:"results"},read_pdf_page:{file_name:"paper.pdf",page:1},
 inspect_spreadsheet:{file_name:"data.xlsx"},read_spreadsheet_range:{file_name:"data.xlsx",sheet:"Sheet1",range:"A1:B2"}
};
function rawCall(name,args,id){return {id,type:"function",function:{name,arguments:JSON.stringify(args)}};}
async function runScenario(calls,dispatch){
 const events=[];
 for(let index=0;index<calls.length;index+=1){
  const source=calls[index],normalized=tools.normalizeAutoToolCall(rawCall(source.name,source.args,"scenario_"+index));
  const result=await reliability.runVerifiedTool(normalized.toolId,()=>dispatch(normalized,events),tools.verifyToolResult);
  events.push({name:normalized.apiCall.function.name,toolId:normalized.toolId,content:result.content,durationMs:result.durationMs,ok:true});
 }
 return events;
}
test("all 22 advertised tool contracts normalize with representative valid arguments",()=>{
 assert.deepEqual(Object.keys(fixtures).sort(),tools.listAutoToolNames().sort());
 for(const [name,args] of Object.entries(fixtures)){
  const normalized=tools.normalizeAutoToolCall(rawCall(name,args,"fixture_"+name));
  assert.equal(normalized.apiCall.function.name,name);assert.ok(normalized.toolId.startsWith("tool:"));
 }
});
test("mocked E2E: web research searches, fetches source text, then creates a report artifact",async()=>{
 const events=await runScenario([
  {name:"search_web",args:{query:"official project documentation"}},
  {name:"fetch_url",args:{url:"https://example.com/docs"}},
  {name:"create_artifact",args:{format:"md",filename:"research.md",content:"# Research"}}
 ],async call=>{
  if(call.apiCall.function.name==="search_web")return JSON.stringify({results:[{title:"Docs",url:"https://example.com/docs"}]});
  if(call.apiCall.function.name==="fetch_url")return "Source text: official documentation.";
  return JSON.stringify({success:true,filename:"research.md",format:"md"});
 });
 assert.deepEqual(events.map(item=>item.name),["search_web","fetch_url","create_artifact"]);
 assert.ok(events.every(item=>item.ok&&item.durationMs>=0));assert.match(events[2].content,/research\.md/);
});
test("mocked E2E: attachment discovery, targeted reading and text analysis stay in order",async()=>{
 const events=await runScenario([
  {name:"list_attachments",args:{}},{name:"read_attachment",args:{file_name:"notes.txt"}},
  {name:"analyze_text",args:{text:"The experiment improved the result."}}
 ],async call=>{
  if(call.apiCall.function.name==="list_attachments")return JSON.stringify([{file_name:"notes.txt",analysis:"extracted"}]);
  if(call.apiCall.function.name==="read_attachment")return "The experiment improved the result.";
  return JSON.stringify({sentences:1,words:6});
 });
 assert.deepEqual(events.map(item=>item.name),["list_attachments","read_attachment","analyze_text"]);assert.ok(events.every(item=>item.ok));
});
test("mocked E2E: statistics and Python processing produce a verified file result",async()=>{
 const events=await runScenario([
  {name:"calculate_statistics",args:{values:[2,4,6],operation:"mean"}},
  {name:"run_python",args:{code:"print('mean=4')"}},
  {name:"create_artifact",args:{format:"csv",filename:"summary.csv",content:"metric,value\nmean,4"}}
 ],async call=>{
  if(call.apiCall.function.name==="calculate_statistics")return JSON.stringify({count:3,mean:4});
  if(call.apiCall.function.name==="run_python")return JSON.stringify({stdout:"mean=4",stderr:"",result:"mean=4"});
  return JSON.stringify({success:true,filename:"summary.csv",format:"csv"});
 });
 assert.deepEqual(events.map(item=>item.name),["calculate_statistics","run_python","create_artifact"]);assert.ok(events.every(item=>item.ok));
});
test("mocked E2E: Canvas is read before update and Python validation",async()=>{
 const events=await runScenario([
  {name:"read_canvas",args:{}},{name:"update_canvas",args:{type:"code",content:"print(2 + 2)"}},
  {name:"run_canvas_python",args:{code:"print(2 + 2)"}}
 ],async call=>{
  if(call.apiCall.function.name==="read_canvas")return JSON.stringify({open:true,type:"code",content:"print(1 + 1)"});
  if(call.apiCall.function.name==="update_canvas")return JSON.stringify({success:true,updated:true,previewOpened:true});
  return JSON.stringify({success:true,stdout:"4",stderr:"",result:"4"});
 });
 assert.deepEqual(events.map(item=>item.name),["read_canvas","update_canvas","run_canvas_python"]);assert.ok(events.every(item=>item.ok));
});
test("transient failures are retried only once and only for read-only tools",()=>{
 const unavailable=Object.assign(new Error("upstream temporarily unavailable"),{status:503});
 assert.equal(reliability.decideRetry("tool:search_web",unavailable,0).retry,true);
 assert.equal(reliability.decideRetry("tool:search_web",unavailable,1).retry,false);
 assert.equal(reliability.decideRetry("tool:read_attachment",{status:504,message:"timeout"},0).retry,true);
 assert.equal(reliability.decideRetry("tool:create_artifact",unavailable,0).retry,false);
 assert.equal(reliability.decideRetry("tool:update_canvas",unavailable,0).retry,false);
 assert.equal(reliability.decideRetry("tool:run_python",unavailable,0).retry,false);
 assert.equal(reliability.decideRetry("tool:search_web",{status:401,message:"unauthorized"},0).retry,false);
 assert.equal(reliability.decideRetry("tool:search_web",{name:"AbortError",message:"cancelled"},0).retry,false);
});
test("verified tool execution rejects empty and failed payloads while retaining timing",async()=>{
 await assert.rejects(()=>reliability.runVerifiedTool("tool:search_web",async() => "",tools.verifyToolResult),
  error=>error.failureKind==="empty_result"&&Number.isFinite(error.durationMs));
 await assert.rejects(()=>reliability.runVerifiedTool("tool:search_web",async()=>JSON.stringify({success:false,statusCode:503,error:"temporary"}),tools.verifyToolResult),
  error=>error.status===503&&Number.isFinite(error.durationMs));
 const result=await reliability.runVerifiedTool("tool:search_web",async()=>"verified text",tools.verifyToolResult);
 assert.equal(result.content,"verified text");assert.ok(result.durationMs>=0);
});
test("error summaries redact bearer credentials and NVIDIA API keys",()=>{
 const message=reliability.sanitizeErrorMessage("Authorization: Bearer supersecret nvapi-abcdefghijklmnopqrstuvwxyz");
 assert.doesNotMatch(message,/supersecret|nvapi-abcdefghijklmnopqrstuvwxyz/);assert.match(message,/REDACTED/);
});
test("the live agent uses verified execution, safe retry decisions and timing in its UI log",()=>{
 assert.match(app,/NimAgentReliability\.runVerifiedTool/);assert.match(app,/NimAgentReliability\.decideRetry/);
 assert.match(app,/NimAgentReliability\.formatDuration/);assert.match(app,/durationMs/);
});
