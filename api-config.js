(function(root){
  'use strict';
  const DEFAULT_API_BASE='https://nim-studio-proxy.study-eval-demo.workers.dev/v1';
  const DIRECT_API_BASE='https://integrate.api.nvidia.com/v1';
  const LOOPBACK_HOSTS=new Set(['localhost','127.0.0.1','[::1]']);
  function parseBase(value){
    const raw=String(value||'').trim();
    if(!raw)return DEFAULT_API_BASE;
    if(/[\u0000-\u0020\u007f]/.test(raw))throw new Error('API Base URLに空白・制御文字は使用できません');
    let url;
    try{url=new URL(raw);}catch(_){throw new Error('有効なAPI Base URLを入力してください');}
    const localHttp=url.protocol==='http:'&&LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
    if(url.protocol!=='https:'&&!localHttp)throw new Error('API Base URLはHTTPSを使用してください（開発用のlocalhostは例外）');
    if(url.username||url.password)throw new Error('API Base URLにユーザー名・パスワードを含めることはできません');
    if(url.search||url.hash)throw new Error('API Base URLにクエリやフラグメントは指定できません');
    if(!url.hostname)throw new Error('API Base URLにホスト名が必要です');
    const path=url.pathname.replace(/\/+$/,'');
    return url.origin+path;
  }
  function normalizeBase(value){
    const raw=String(value||'').trim();
    const legacyLoopback=/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/v1)?\/?$/i.test(raw);
    if(!raw||legacyLoopback||raw==='https://integrate.api.nvidia.com/v1')return DEFAULT_API_BASE;
    try{return parseBase(raw);}catch(_){return DEFAULT_API_BASE;}
  }
  function joinEndpoint(base,path){
    const normalized=String(base||'').replace(/\/+$/,'');
    return (normalized.endsWith('/v1')?normalized:normalized+'/v1')+'/'+String(path||'').replace(/^\/+/, '');
  }
  function isDefaultProxy(value){return normalizeBase(value)===DEFAULT_API_BASE;}
  async function fetchWithFallback(path,init,fallbackBase,fetchImpl){
    const requestFetch=typeof fetchImpl==='function'?fetchImpl:root.fetch;
    if(typeof requestFetch!=='function')throw new Error('Fetch APIを利用できません');
    const fallback=normalizeBase(fallbackBase);
    const requestInit=Object.assign({},init||{},{mode:'cors',credentials:'omit'});
    if(!isDefaultProxy(fallback)){
      return {response:await requestFetch(joinEndpoint(fallback,path),requestInit),transport:'custom'};
    }
    try{
      const response=await requestFetch(joinEndpoint(DIRECT_API_BASE,path),requestInit);
      return {response,transport:'direct'};
    }catch(error){
      if((requestInit.signal&&requestInit.signal.aborted)||(error&&error.name==='AbortError'))throw error;
      if(!(error instanceof TypeError)&&(!error||error.name!=='TypeError'))throw error;
      const response=await requestFetch(joinEndpoint(fallback,path),requestInit);
      return {response,transport:'worker-fallback',directError:String(error&&error.message||error).slice(0,240)};
    }
  }
  root.NimApiConfig=Object.freeze({DEFAULT_API_BASE,DIRECT_API_BASE,parseBase,normalizeBase,isDefaultProxy,joinEndpoint,fetchWithFallback});
})(globalThis);
