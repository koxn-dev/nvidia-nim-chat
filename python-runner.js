'use strict';
(function(root){
 const ALLOWED=new Set(['numpy','pandas','matplotlib','scipy','sympy','pillow']);
 let worker=null,ready=null,sequence=0,busy=false;
 function ensureWorker(){
  if(worker&&ready)return ready;
  const instance=new Worker(new URL('./python-worker.js?v=2.8.22',document.baseURI),{type:'module',name:'NIM Studio Python Sandbox'});
  worker=instance;
  ready=new Promise((resolve,reject)=>{
   const startupTimer=setTimeout(()=>{clean();instance.terminate();if(worker===instance){worker=null;ready=null;}reject(new Error('Pythonランタイムの起動が120秒でタイムアウトしました'));},120000);
   const clean=()=>{clearTimeout(startupTimer);instance.removeEventListener('message',onMessage);instance.removeEventListener('error',onError);};
   const onError=event=>{
    clean();if(worker===instance){worker=null;ready=null;}
    reject(new Error(event.message||'Python Workerでエラーが発生しました'));
   };
   const onMessage=event=>{
    const data=event.data||{};
    if(data.type==='ready'){clean();resolve();}
    else if(data.type==='init_error'){clean();if(worker===instance){instance.terminate();worker=null;ready=null;}reject(new Error(data.error||'Pythonを初期化できません'));}
   };
   instance.addEventListener('message',onMessage);
   instance.addEventListener('error',onError);
  });
  return ready;
 }
 function detectPackages(code,requested){
  const result=new Set();
  for(const name of Array.isArray(requested)?requested:[]){
   if(!ALLOWED.has(name))throw new Error('未対応のPythonパッケージです: '+name);
   result.add(name);
  }
  const addModule=raw=>{
   const module=String(raw||'').trim().split(/\s+as\s+/i)[0].split(/[.;\s]/)[0].toLowerCase();
   const name=module==='pil'?'pillow':module;
   if(ALLOWED.has(name))result.add(name);
  };
  for(const rawLine of String(code||'').split(/\r?\n/)){
   const line=rawLine.replace(/#.*$/,'');
   const direct=line.match(/^\s*import\s+(.+)$/);
   if(direct)direct[1].split(',').forEach(addModule);
   const from=line.match(/^\s*from\s+([A-Za-z_][A-Za-z0-9_.]*)\s+import\b/);
   if(from)addModule(from[1]);
  }
  if(result.has('matplotlib')||result.has('pandas')||result.has('scipy'))result.add('numpy');
  return ['numpy','pandas','matplotlib','scipy','sympy','pillow'].filter(name=>result.has(name));
 }
 async function execute(options,signal){
  if(busy)throw new Error('Python実行中です。並列実行はできません');
  if(signal&&signal.aborted){const stopped=new Error('Python実行を中止しました');stopped.name='AbortError';throw stopped;}
  const code=String(options&&options.code||'');
  if(!code.trim())throw new Error('Pythonコードが空です');
  if(code.length>30000)throw new Error('Pythonコードは30,000文字以下にしてください');
  const packages=detectPackages(code,options&&options.packages);
  const timeout=Math.max(1000,Math.min(60000,Math.floor(Number(options&&options.timeout_ms)||30000)));
  if(typeof Worker==='undefined')throw new Error('このブラウザではPython Workerを利用できません');
  busy=true;
  try{
   await new Promise((resolve,reject)=>{
    let settled=false;
    const onAbort=()=>{if(settled)return;settled=true;if(worker)worker.terminate();worker=null;ready=null;const stopped=new Error('Python実行を中止しました');stopped.name='AbortError';reject(stopped);};
    if(signal)signal.addEventListener('abort',onAbort,{once:true});
    ensureWorker().then(()=>{if(settled)return;settled=true;if(signal)signal.removeEventListener('abort',onAbort);resolve();}).catch(error=>{if(settled)return;settled=true;if(signal)signal.removeEventListener('abort',onAbort);reject(error);});
   });
   if(signal&&signal.aborted){const stopped=new Error('Python実行を中止しました');stopped.name='AbortError';throw stopped;}
   const id=++sequence;
   const result=await new Promise((resolve,reject)=>{
    let settled=false;
    let executionTimer=null;
    const startupTimer=setTimeout(()=>{if(settled)return;settled=true;terminate();reject(new Error('Pythonの初期化・パッケージ読み込みが時間上限を超えました'));},120000);
    const cleanup=()=>{
     clearTimeout(startupTimer);if(executionTimer)clearTimeout(executionTimer);
     if(worker){worker.removeEventListener('message',onMessage);worker.removeEventListener('error',onWorkerError);}
     if(signal)signal.removeEventListener('abort',onAbort);
    };
    const terminate=()=>{cleanup();if(worker)worker.terminate();worker=null;ready=null;};
    const onAbort=()=>{if(settled)return;settled=true;terminate();const stopped=new Error('Python実行を中止しました');stopped.name='AbortError';reject(stopped);};
    const onWorkerError=event=>{if(settled)return;settled=true;terminate();reject(new Error(event.message||'Python Workerが異常終了しました'));};
    const onMessage=event=>{
     const data=event.data||{};if(data.id!==id||settled)return;
     if(data.type==='started'){executionTimer=setTimeout(()=>{if(settled)return;settled=true;terminate();reject(new Error('Python実行が時間上限（'+timeout+' ms）を超えたためWorkerを終了しました'));},timeout);return;}
     if(data.type==='init_error'){settled=true;cleanup();reject(new Error(data.error||'Python初期化に失敗しました'));return;}
     settled=true;cleanup();
     if(data.type==='error'){reject(new Error(data.error||'Python実行に失敗しました'));return;}
     if(data.type!=='result'){reject(new Error('Python Workerから不明な結果が返りました'));return;}
     resolve(data);
    };
    if(signal)signal.addEventListener('abort',onAbort,{once:true});
    worker.addEventListener('message',onMessage);
    worker.addEventListener('error',onWorkerError);
    try{worker.postMessage({id,code,packages,timeout_ms:timeout});}
    catch(error){settled=true;terminate();reject(error);}
   });
   return {stdout:result.stdout||'',stderr:result.stderr||'',result:result.result||'',packages:result.packages||packages,files:(result.files||[]).map(file=>({name:file.name,blob:new Blob([file.buffer],{type:inferMime(file.name)}),size:file.buffer.byteLength}))};
  }finally{busy=false;}
 }
 function inferMime(name){
  const ext=String(name||'').split('.').pop().toLowerCase();
  return ({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',svg:'image/svg+xml',pdf:'application/pdf',csv:'text/csv;charset=utf-8',json:'application/json',txt:'text/plain;charset=utf-8',html:'text/html;charset=utf-8',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'})[ext]||'application/octet-stream';
 }
 function stop(){if(worker)worker.terminate();worker=null;ready=null;busy=false;}
 root.NimPythonRunner=Object.freeze({execute,stop,detectPackages,allowedPackages:[...ALLOWED]});
})(globalThis);
