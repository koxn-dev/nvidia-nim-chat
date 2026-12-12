'use strict';
(function(root){
  async function execute(items,handler,options={}){
    if(!Array.isArray(items))throw new TypeError('items must be an array');
    if(typeof handler!=='function')throw new TypeError('handler must be a function');
    const maxConcurrency=Math.max(1,Math.min(8,Math.floor(Number(options.maxConcurrency)||4)));
    const cache=options.cache instanceof Map?options.cache:new Map();
    const keyOf=typeof options.keyOf==='function'?options.keyOf:()=>null;
    const serialKeyOf=typeof options.serialKeyOf==='function'?options.serialKeyOf:()=>null;
    const inFlight=new Map(),serialTails=new Map(),waiting=[];
    let active=0;
    function limited(task){
      return new Promise((resolve,reject)=>{
        const start=()=>{
          active++;
          Promise.resolve().then(task).then(resolve,reject).finally(()=>{
            active--;
            const next=waiting.shift();
            if(next)next();
          });
        };
        if(active<maxConcurrency)start();else waiting.push(start);
      });
    }
    const pending=items.map((item,index)=>{
      const rawKey=keyOf(item,index);
      const key=rawKey===null||rawKey===undefined||rawKey===''?null:String(rawKey);
      if(key&&cache.has(key))return Promise.resolve({item,index,result:cache.get(key),reused:true});
      if(key&&inFlight.has(key))return inFlight.get(key).then(result=>({item,index,result,reused:true}));
      const rawSerial=serialKeyOf(item,index);
      const serialKey=rawSerial===null||rawSerial===undefined||rawSerial===''?null:String(rawSerial);
      const run=()=>limited(()=>handler(item,index));
      let promise;
      if(serialKey){
        const previous=serialTails.get(serialKey)||Promise.resolve();
        promise=previous.then(run,run);
        serialTails.set(serialKey,promise.then(()=>undefined,()=>undefined));
      }else promise=run();
      if(key){
        promise=promise.then(result=>{if(result&&result.ok===false)return result;cache.set(key,result);return result;});
        inFlight.set(key,promise);
      }
      return promise.then(result=>({item,index,result,reused:false}));
    });
    return Promise.all(pending);
  }
  root.NimToolBatch=Object.freeze({execute});
})(globalThis);
