import test from 'node:test';
import assert from 'node:assert/strict';
import '../reasoning-config.js';
const reasoning=globalThis.NimReasoning;
test('uses the exact effort levels documented for Nemotron Ultra',()=>{assert.deepEqual(reasoning.get('nvidia/nemotron-3-ultra-550b-a55b').options.map(x=>x.value),['none','medium','high']);});
test('uses model-specific effort levels for Kimi and MiniMax',()=>{assert.deepEqual(reasoning.get('moonshotai/kimi-k3.1-pro').options.map(x=>x.value),['low','medium','high','max']);assert.deepEqual(reasoning.get('minimaxai/minimax-m3.1-flash').options.map(x=>x.value),['low','medium','high','xhigh','max']);});
test('maps budget-driven models to bounded reasoning budgets',()=>{const profile=reasoning.get('nvidia/nemotron-3.5-lightning-30b-a3b');assert.equal(profile.mode,'budget');assert.equal(profile.options.find(x=>x.value==='max').budget,32768);});
test('exposes Bolt thinking as a documented on/off switch',()=>{const profile=reasoning.get('nvidia/nemotron-3.5-bolt-e4b');assert.equal(profile.mode,'toggle');assert.equal(profile.options.find(x=>x.value==='off').enabled,false);assert.equal(profile.options.find(x=>x.value==='on').enabled,true);});
test('unknown models fall back to provider defaults',()=>{assert.equal(reasoning.get('unknown/model').mode,'default');assert.deepEqual(reasoning.get('unknown/model').options,[]);});
