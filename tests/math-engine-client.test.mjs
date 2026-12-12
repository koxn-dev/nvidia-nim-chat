import test from "node:test";
import assert from "node:assert/strict";

let constructed=0,active=0,maxActive=0;const workerUrls=[];
class FakeWorker{
 constructor(url){constructed++;workerUrls.push(String(url));this.terminated=false;}
 postMessage(data){
  active++;maxActive=Math.max(maxActive,active);
  setTimeout(()=>{
   active--;
   if(this.terminated)return;
   this.onmessage?.({data:{id:data.id,ok:true,result:data.task?.expr||data.input||"ok"}});
  },8);
 }
 terminate(){this.terminated=true;}
}
globalThis.Worker=FakeWorker;
globalThis.document={baseURI:"https://example.test/"};
await import("../math-engine-client.js");
const pool=globalThis.NimMathWorker;

test("reuses a bounded worker pool across batches",async()=>{
 const first=await pool.executeBatch([
  {op:"evaluate",expr:"1+1"},
  {op:"evaluate",expr:"2+2"},
  {op:"evaluate",expr:"3+3"},
  {op:"evaluate",expr:"4+4"}
 ]);
 assert.deepEqual(first.map(item=>item.result),["1+1","2+2","3+3","4+4"]);
 assert.equal(constructed,2);
 assert.equal(workerUrls.every(url=>/math-worker\\.js\\?v=2\\.8\\.22$/.test(url)),true);
 assert.equal(maxActive,2);
 const second=await pool.executeBatch([{op:"evaluate",expr:"5+5"},{op:"evaluate",expr:"6+6"}]);
 assert.deepEqual(second.map(item=>item.result),["5+5","6+6"]);
 assert.equal(constructed,2);
 assert.equal(pool.stats().completed,6);
 assert.equal(pool.stats().maxObservedConcurrency,2);
});

test("handles empty batches and rejects oversized batches",async()=>{
 assert.deepEqual(await pool.executeBatch([]),[]);
 await assert.rejects(pool.executeBatch(Array(9).fill({op:"evaluate",expr:"1"})),/最大8件/);
});

test("stop rejects active and queued work and allows a fresh worker to be created",async()=>{
 const pending=pool.execute("slow");
 const batch=pool.executeBatch(Array(6).fill({op:"evaluate",expr:"slow"}));
 pool.stop();
 await assert.rejects(pending,/停止/);
 const outcomes=await batch;
 assert.equal(outcomes.length,6);
 assert.equal(outcomes.every(item=>!item.ok&&/停止/.test(item.error)),true);
 assert.equal(pool.stats().workers,0);
 assert.equal(pool.stats().queued,0);
 const result=await pool.execute("2+3");
 assert.equal(result,"2+3");
 assert.equal(constructed,3);
 pool.stop();
});
