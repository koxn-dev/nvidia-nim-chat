import test from 'node:test';
import assert from 'node:assert/strict';
import '../tool-batch.js';
const run=globalThis.NimToolBatch.execute;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('executes independent jobs concurrently within the configured limit and preserves order',async()=>{
  let active=0,maxActive=0;
  const results=await run([30,5,15,1,10],async value=>{
    active++;maxActive=Math.max(maxActive,active);await delay(value);active--;return {value};
  },{maxConcurrency:2});
  assert.equal(maxActive,2);
  assert.deepEqual(results.map(item=>item.result.value),[30,5,15,1,10]);
});

test('deduplicates identical in-flight work and reuses cached results',async()=>{
  const cache=new Map();let calls=0;
  const items=[{key:'same'},{key:'same'},{key:'other'}];
  const results=await run(items,async item=>{calls++;await delay(8);return {value:item.key};},
    {cache,keyOf:item=>item.key,maxConcurrency:3});
  assert.equal(calls,2);assert.equal(results[0].reused,false);assert.equal(results[1].reused,true);
  assert.equal(results[1].result.value,'same');
  const again=await run([{key:'same'}],async()=>{calls++;return null;},{cache,keyOf:item=>item.key});
  assert.equal(again[0].reused,true);assert.equal(calls,2);
});

test('serializes jobs sharing a resource while allowing other jobs to proceed',async()=>{
  let pythonActive=0,pythonMax=0,otherCompleted=false;
  const results=await run([{kind:'python',n:1},{kind:'python',n:2},{kind:'other'}],async item=>{
    if(item.kind==='python'){pythonActive++;pythonMax=Math.max(pythonMax,pythonActive);await delay(12);pythonActive--;return item.n;}
    await delay(2);otherCompleted=true;return 'ok';
  },{maxConcurrency:3,serialKeyOf:item=>item.kind==='python'?'python':null});
  assert.equal(pythonMax,1);assert.equal(otherCompleted,true);
  assert.deepEqual(results.map(item=>item.result),[1,2,'ok']);
});

test('does not cache failed results, allowing a controlled retry',async()=>{
  const cache=new Map();let calls=0;
  const first=await run([{key:'provider'}],async()=>{calls++;return {ok:false,error:'temporary'};},{cache,keyOf:item=>item.key});
  assert.equal(first[0].result.ok,false);assert.equal(cache.has('provider'),false);
  const second=await run([{key:'provider'}],async()=>{calls++;return {ok:true,value:'recovered'};},{cache,keyOf:item=>item.key});
  assert.equal(second[0].result.ok,true);assert.equal(second[0].result.value,'recovered');assert.equal(calls,2);
});

test('aborting cancels queued jobs before they begin', async () => {
  const controller = new AbortController();
  const started = [];
  const promise = run([1, 2, 3], async value => {
    started.push(value);
    await delay(25);
    return value;
  }, { maxConcurrency: 1, signal: controller.signal });
  await delay(3);
  controller.abort();
  await assert.rejects(promise, error => error && error.name === 'AbortError');
  await delay(35);
  assert.deepEqual(started, [1]);
});

test('overlapping resource locks serialize dependent Canvas and Python operations without blocking independent work', async () => {
  const active = new Map();
  const violations = [];
  const order = [];
  const items = [
    { name: 'canvas-read', locks: ['canvas'] },
    { name: 'python-run', locks: ['python'] },
    { name: 'canvas-python', locks: ['canvas', 'python'] },
    { name: 'web-search', locks: [] }
  ];
  const results = await run(items, async item => {
    for (const lock of item.locks) {
      const count = active.get(lock) || 0;
      if (count) violations.push(lock);
      active.set(lock, count + 1);
    }
    order.push(item.name + ':start');
    await delay(item.name === 'web-search' ? 2 : 8);
    order.push(item.name + ':end');
    for (const lock of item.locks) active.set(lock, Math.max(0, (active.get(lock) || 1) - 1));
    return item.name;
  }, { maxConcurrency: 4, serialKeyOf: item => item.locks });
  assert.deepEqual(violations, []);
  assert.ok(order.indexOf('canvas-read:end') < order.indexOf('canvas-python:start'));
  assert.ok(order.indexOf('python-run:end') < order.indexOf('canvas-python:start'));
  assert.deepEqual(results.map(item => item.result), items.map(item => item.name));
});
