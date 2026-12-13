'use strict';
(function(root){
  function abortError(){
    const error=new Error('ツール実行が中断されました');
    error.name='AbortError';
    return error;
  }
  async function execute(items,handler,options={}){
    if(!Array.isArray(items))throw new TypeError('items must be an array');
    if(typeof handler!=='function')throw new TypeError('handler must be a function');
    const maxConcurrency=Math.max(1,Math.min(8,Math.floor(Number(options.maxConcurrency)||4)));
    const cache=options.cache instanceof Map?options.cache:new Map();
    const keyOf=typeof options.keyOf==='function'?options.keyOf:()=>null;
    const serialKeyOf=typeof options.serialKeyOf==='function'?options.serialKeyOf:()=>null;
    const signal=options.signal||null;
    const inFlight=new Map(),serialTails=new Map(),waiting=[];
    let active=0;
    function pump(){
      while(active<maxConcurrency&&waiting.length){
        const job=waiting.shift();
        if(job.settled)continue;
        if(signal&&signal.aborted){job.cancel();continue;}
        job.start();
      }
    }
    function limited(task){
      return new Promise((resolve,reject)=>{
        const job={settled:false,started:false,onAbort:null};
        const cleanup=()=>{if(signal&&job.onAbort)signal.removeEventListener('abort',job.onAbort);job.onAbort=null;};
        job.finish=(fn,value)=>{if(job.settled)return;job.settled=true;cleanup();fn(value);};
        job.cancel=()=>{
          const index=waiting.indexOf(job);
          if(index>=0)waiting.splice(index,1);
          job.finish(reject,abortError());
        };
        job.start=()=>{
          if(job.settled)return;
          if(signal&&signal.aborted){job.cancel();return;}
          job.started=true;cleanup();active++;
          Promise.resolve().then(()=>{
            if(signal&&signal.aborted)throw abortError();
            return task();
          }).then(value=>job.finish(resolve,value),error=>job.finish(reject,error)).finally(()=>{
            active=Math.max(0,active-1);pump();
          });
        };
        if(signal){
          if(signal.aborted){job.cancel();return;}
          job.onAbort=()=>{if(!job.started)job.cancel();};
          signal.addEventListener('abort',job.onAbort,{once:true});
        }
        if(active<maxConcurrency)job.start();else waiting.push(job);
      });
    }
    const pending=items.map((item,index)=>{
      if(signal&&signal.aborted)return Promise.reject(abortError());
      const rawKey=keyOf(item,index);
      const key=rawKey===null||rawKey===undefined||rawKey===''?null:String(rawKey);
      if(key&&cache.has(key))return Promise.resolve({item,index,result:cache.get(key),reused:true});
      if(key&&inFlight.has(key))return inFlight.get(key).then(result=>({item,index,result,reused:true}));
      const rawSerial=serialKeyOf(item,index);
      const serialKeys=[...new Set((Array.isArray(rawSerial)?rawSerial:[rawSerial])
        .filter(value=>value!==null&&value!==undefined&&value!=='').map(String))].sort();
      const run=()=>limited(()=>handler(item,index));
      let promise;
      if(serialKeys.length){
        const previous=Promise.all(serialKeys.map(serialKey=>serialTails.get(serialKey)||Promise.resolve()));
        promise=previous.then(run,run);
        const tail=promise.then(()=>undefined,()=>undefined);
        serialKeys.forEach(serialKey=>serialTails.set(serialKey,tail));
      }else promise=run();
      if(key){
        promise=promise.then(result=>{
          if(result&&result.ok===false)return result;
          cache.set(key,result);return result;
        });
        inFlight.set(key,promise);
      }
      return promise.then(result=>({item,index,result,reused:false}));
    });
    return Promise.all(pending);
  }
  root.NimToolBatch=Object.freeze({execute});
})(globalThis);
