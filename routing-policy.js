'use strict';
(function(root){
  const MODES=Object.freeze(['balanced','fast','precise']);
  function normalizeMode(value){
    const mode=String(value||'balanced').trim().toLowerCase();
    return MODES.includes(mode)?mode:'balanced';
  }
  function cloneProfile(profile){
    const source=profile&&typeof profile==='object'?profile:{};
    return Object.assign({},source,{
      allowedTools:Array.isArray(source.allowedTools)?source.allowedTools.slice():[],
      toolBudget:Object.assign({},source.toolBudget||{})
    });
  }
  function apply(mode,profile,options={}){
    const normalized=normalizeMode(mode);
    const next=cloneProfile(profile);
    if(normalized==='balanced')return {mode:normalized,profile:next,applied:false,label:'バランス',reason:'既存のKotoha Orbitによる標準ルーティングを使用します。'};
    const available=new Set(Array.isArray(options.availableModelKeys)?options.availableModelKeys:[]);
    const hasMedia=options.hasMedia===true;
    const hasDocuments=options.hasDocuments===true;
    const complexity=Number(next.complexityScore);
    const hard=next.level==='hard'||(Number.isFinite(complexity)&&complexity>=7);
    if(normalized==='fast'){
      const lightweight=['general','conversation'].includes(String(next.kind||'general'));
      const simple=!hard&&(!Number.isFinite(complexity)||complexity<=4);
      if(!lightweight||!simple||hasMedia||hasDocuments||!available.has('lightning')){
        return {mode:normalized,profile:next,applied:false,label:'高速',reason:'専門タスク・高難度・添付ファイルは標準ルーティングを維持します。'};
      }
      next.model='lightning';
      next.effort='off';
      next.reason='高速モード: 軽いテキスト依頼をKotoha Pulsarへ直接振り分け、初期ルーター呼び出しを省略します。';
      return {mode:normalized,profile:next,applied:true,label:'高速',reason:next.reason};
    }
    if(normalized==='precise'){
      if(hard&&available.has('ultra')){
        next.model='ultra';
        next.effort='high';
      }else if(available.has('vl')){
        next.model='vl';
        next.effort='medium';
      }else if(available.has('ultra')){
        next.model='ultra';
        next.effort=hard?'high':'medium';
      }else if(available.has('lightning')){
        next.model='lightning';
        next.effort='off';
      }else{
        return {mode:normalized,profile:next,applied:false,label:'高精度',reason:'利用可能な回答モデルがないため、標準の振り分けを維持します。'};
      }
      next.reason='高精度モード: 利用可能な上位モデルを優先します。専門分類と必要なツール選択は維持します。';
      return {mode:normalized,profile:next,applied:true,label:'高精度',reason:next.reason};
    }
    return {mode:'balanced',profile:next,applied:false,label:'バランス',reason:'標準ルーティングを使用します。'};
  }
  const api=Object.freeze({MODES,normalizeMode,apply});
  root.KotohaRoutingPolicy=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
