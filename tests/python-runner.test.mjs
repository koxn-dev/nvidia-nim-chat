import test from 'node:test';
import assert from 'node:assert/strict';
import '../python-runner.js';
const runner=globalThis.NimPythonRunner;
test('detects approved Python packages from imports and explicit requests',()=>{
 const code=['import numpy as np','import matplotlib.pyplot as plt'].join(String.fromCharCode(10));
 assert.deepEqual(runner.detectPackages(code),['numpy','matplotlib']);
 assert.deepEqual(runner.detectPackages('from PIL import Image',['pandas']),['numpy','pandas','pillow']);
 assert.deepEqual(runner.detectPackages('import sympy as sp',['scipy']),['numpy','scipy','sympy']);
});
test('rejects unknown explicitly requested Python packages',()=>{
 assert.throws(()=>runner.detectPackages('print(1)',['requests']),/未対応のPythonパッケージ/);
});

test('detects packages across comma-separated imports, dotted modules, and from-imports',()=>{
 const code=[
  'import numpy as np, pandas as pd',
  'import matplotlib.pyplot as plt',
  'from scipy.optimize import root',
  'from PIL import Image'
 ].join(String.fromCharCode(10));
 assert.deepEqual(runner.detectPackages(code),['numpy','pandas','matplotlib','scipy','pillow']);
});
test('adds NumPy as a shared dependency for SciPy and Pandas',()=>{
 assert.deepEqual(runner.detectPackages('print("ok")',['scipy']),['numpy','scipy']);
 assert.deepEqual(runner.detectPackages('print("ok")',['pandas']),['numpy','pandas']);
});

test('starts Pyodide in a module Worker and receives a completed execution result',async()=>{
 const created=[];
 class FakeModuleWorker{
  constructor(url,options){
   this.url=String(url);this.options=options;this.listeners=new Map();this.terminated=false;created.push(this);
   queueMicrotask(()=>this.emit('message',{data:{type:'ready'}}));
  }
  addEventListener(type,handler){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(handler);}
  removeEventListener(type,handler){this.listeners.get(type)?.delete(handler);}
  emit(type,event){for(const handler of [...(this.listeners.get(type)||[])])handler(event);}
  postMessage(message){
   queueMicrotask(()=>this.emit('message',{data:{id:message.id,type:'result',stdout:'42\\n',stderr:'',result:'(result変数なし)',files:[],packages:[]}}));
  }
  terminate(){this.terminated=true;}
 }
 globalThis.Worker=FakeModuleWorker;
 globalThis.document={baseURI:'https://studio.example/'};
 const result=await runner.execute({code:'print(6 * 7)'});
 assert.equal(created.length,1);
 assert.match(created[0].url,/python-worker\\.js\\?v=2\\.8\\.22$/);
 assert.equal(created[0].options.type,'module');
 assert.equal(result.stdout,'42\\n');
 assert.deepEqual(result.files,[]);
 runner.stop();
});
