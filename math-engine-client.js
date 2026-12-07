'use strict';
(function(root){
  let worker=null;
  let sequence=0;
  const pending=new Map();
  const REQUEST_TIMEOUT=15000;
  function rejectPending(message){
    for(const [id,item] of pending){
      clearTimeout(item.timer);
      item.reject(new Error(message));
      pending.delete(id);
    }
  }
  function stopWorker(reason){
    if(worker){
      worker.onmessage=null;
      worker.onerror=null;
      worker.terminate();
      worker=null;
    }
    rejectPending(reason||'計算Workerが停止しました');
  }
  function getWorker(){
    if(worker)return worker;
    if(typeof Worker==='undefined')throw new Error('このブラウザでは計算Workerを利用できません');
    worker=new Worker(new URL('./math-worker.js',document.baseURI),{name:'NIM Studio Math Engine'});
    worker.onmessage=(event)=>{
      const data=event.data||{},item=pending.get(data.id);
      if(!item)return;
      pending.delete(data.id);
      clearTimeout(item.timer);
      if(data.ok)item.resolve(String(data.result||''));
      else item.reject(new Error(data.error||'計算に失敗しました'));
    };
    worker.onerror=(event)=>stopWorker(event&&event.message?'計算Workerエラー: '+event.message:'計算Workerを起動できませんでした');
    worker.onmessageerror=()=>stopWorker('計算Workerとのデータ通信に失敗しました');
    return worker;
  }
  function executeBatch(tasks){
    if(!Array.isArray(tasks))return Promise.reject(new Error('計算タスクは配列で指定してください'));
    if(tasks.length>8)return Promise.reject(new Error('一括計算は最大8件です'));
    if(tasks.length===0)return Promise.resolve([]);
    const results=new Array(tasks.length);let cursor=0;
    const concurrency=Math.min(4,tasks.length);
    async function runOne(index){return new Promise(resolve=>{
      let instance,settled=false,timer;
      const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);if(instance)instance.terminate();resolve(value);};
      try{
        if(typeof Worker==='undefined')throw new Error('Web Workerを利用できません');
        instance=new Worker(new URL('./math-worker.js',document.baseURI),{name:'NIM Studio Math Batch '+index});
        timer=setTimeout(()=>finish({ok:false,error:'計算時間の上限（15秒）を超えました'}),REQUEST_TIMEOUT);
        instance.onmessage=event=>{const data=event.data||{};finish(data.ok?{ok:true,result:String(data.result||'')}:{ok:false,error:String(data.error||'計算に失敗しました')});};
        instance.onerror=event=>finish({ok:false,error:'計算Workerエラー: '+String(event&&event.message||'不明')});
        instance.onmessageerror=()=>finish({ok:false,error:'計算Workerとの通信に失敗しました'});
        instance.postMessage({id:index,task:tasks[index]});
      }catch(error){finish({ok:false,error:String(error&&error.message||error)});}
    });}
    async function runner(){while(true){const index=cursor++;if(index>=tasks.length)return;results[index]=await runOne(index);}}
    return Promise.all(Array.from({length:concurrency},()=>runner())).then(()=>results);
  }
  function execute(input){
    return new Promise((resolve,reject)=>{
      let active;
      try{active=getWorker();}catch(error){reject(error);return;}
      const id=++sequence;
      const timer=setTimeout(()=>{
        const timeoutError=new Error('計算時間の上限（15秒）を超えました。式を簡単にするか、区間を分割してください。');
        stopWorker('計算時間の上限を超えたためWorkerを終了しました');
        reject(timeoutError);
      },REQUEST_TIMEOUT);
      pending.set(id,{resolve,reject,timer});
      try{active.postMessage({id,input});}
      catch(error){
        pending.delete(id);
        clearTimeout(timer);
        reject(new Error('計算指示をWorkerへ送れません: '+String(error&&error.message||error)));
      }
    });
  }
  root.NimMathWorker=Object.freeze({execute,executeBatch,stop:()=>stopWorker('計算Workerを停止しました')});
})(globalThis);
