'use strict';
(function(root){
  const MAX_WORKERS=2;
  const MAX_QUEUED_JOBS=32;
  const REQUEST_TIMEOUT=15000;
  let sequence=0;
  let stopped=false;
  let dispatching=false;
  const slots=[];
  const queue=[];
  const pending=new Map();
  let completed=0,failed=0,totalDurationMs=0,maxObservedConcurrency=0;

  function createSlot(index){
    const slot={index,worker:null,busy:false,job:null};
    slots[index]=slot;
    return slot;
  }
  function terminateSlot(slot){
    if(slot.worker){
      slot.worker.onmessage=null;
      slot.worker.onerror=null;
      slot.worker.onmessageerror=null;
      slot.worker.terminate();
      slot.worker=null;
    }
  }
  function settle(slot,job,error,result){
    if(!job||job.settled)return;
    job.settled=true;
    clearTimeout(job.timer);
    pending.delete(job.id);
    slot.busy=false;
    slot.job=null;
    totalDurationMs+=performance.now()-job.startedAt;
    if(error){failed++;job.reject(error);}
    else{completed++;job.resolve(result);}
    dispatch();
  }
  function ensureWorker(slot){
    if(slot.worker)return slot.worker;
    if(typeof Worker==='undefined')throw new Error('このブラウザでは計算Workerを利用できません');
    slot.worker=new Worker(new URL('./math-worker.js?v=2.8.17',document.baseURI),{name:'NIM Studio Math Pool '+slot.index});
    slot.worker.onmessage=event=>{
      const data=event.data||{},job=pending.get(data.id);
      if(!job||slot.job!==job)return;
      if(data.ok)settle(slot,job,null,String(data.result||''));
      else settle(slot,job,new Error(data.error||'計算に失敗しました'));
    };
    const crash=event=>{
      const job=slot.job;
      terminateSlot(slot);
      if(job)settle(slot,job,new Error(event&&event.message?'計算Workerエラー: '+event.message:'計算Workerが停止しました'));
      else dispatch();
    };
    slot.worker.onerror=crash;
    slot.worker.onmessageerror=()=>crash({message:'計算Workerとのデータ通信に失敗しました'});
    return slot.worker;
  }
  function dispatch(){
    if(stopped||dispatching)return;
    dispatching=true;
    try{
      let progressed=true;
      while(progressed&&!stopped&&queue.length){
        progressed=false;
        for(const slot of slots){
          if(!slot||slot.busy||!queue.length)continue;
          const job=queue.shift();
          progressed=true;
          slot.busy=true;
          slot.job=job;
          job.startedAt=performance.now();
          maxObservedConcurrency=Math.max(maxObservedConcurrency,slots.filter(item=>item&&item.busy).length);
          try{
            const active=ensureWorker(slot);
            job.timer=setTimeout(()=>{
              terminateSlot(slot);
              settle(slot,job,new Error('計算時間の上限（15秒）を超えました'));
            },REQUEST_TIMEOUT);
            pending.set(job.id,job);
            active.postMessage(job.payload);
          }catch(error){
            terminateSlot(slot);
            settle(slot,job,error instanceof Error?error:new Error(String(error)));
          }
        }
      }
    }finally{
      dispatching=false;
    }
  }
  function enqueue(payload){
    return new Promise((resolve,reject)=>{
      if(queue.length>=MAX_QUEUED_JOBS){
        failed++;
        reject(new Error('計算キューが混雑しています。少し待ってから再試行してください。'));
        return;
      }
      stopped=false;
      const job={id:++sequence,payload:{...payload,id:sequence},resolve,reject,startedAt:0,timer:null,settled:false};
      queue.push(job);
      dispatch();
    });
  }
  function execute(input){return enqueue({input});}
  async function executeBatch(tasks){
    if(!Array.isArray(tasks))throw new Error('計算タスクは配列で指定してください');
    if(tasks.length>8)throw new Error('一括計算は最大8件です');
    if(tasks.length===0)return [];
    return Promise.all(tasks.map(async task=>{
      try{return {ok:true,result:await enqueue({task})};}
      catch(error){return {ok:false,error:String(error&&error.message||error)};}
    }));
  }
  function stop(){
    stopped=true;
    for(const slot of slots){
      if(!slot)continue;
      const job=slot.job;
      terminateSlot(slot);
      slot.busy=false;
      slot.job=null;
      if(job&&!job.settled){
        job.settled=true;
        clearTimeout(job.timer);
        pending.delete(job.id);
        failed++;
        job.reject(new Error('計算Workerを停止しました'));
      }
    }
    while(queue.length){
      const job=queue.shift();
      if(job.settled)continue;
      job.settled=true;
      failed++;
      job.reject(new Error('計算Workerを停止しました'));
    }
    pending.clear();
  }
  function stats(){
    return Object.freeze({
      workers:slots.filter(slot=>slot&&slot.worker).length,
      poolSize:slots.length,
      busy:slots.filter(slot=>slot&&slot.busy).length,
      queued:queue.length,
      completed,
      failed,
      maxObservedConcurrency,
      totalDurationMs:Math.round(totalDurationMs)
    });
  }
  for(let i=0;i<MAX_WORKERS;i++)createSlot(i);
  root.NimMathWorker=Object.freeze({execute,executeBatch,stop,stats});
})(globalThis);
