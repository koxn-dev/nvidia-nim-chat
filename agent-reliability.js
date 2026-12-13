'use strict';
(function(root){
  const MAX_AUTOMATIC_RETRIES=1;
  const RETRY_SAFE_TOOL_IDS=new Set([
    'tool:read_canvas','tool:calc','tool:time','tool:fetch_url',
    'tool:search_web','tool:search_papers','tool:search_wikipedia','tool:js_eval',
    'tool:convert_units','tool:analyze_text','tool:inspect_json','tool:calculate_statistics',
    'tool:list_attachments','tool:read_attachment','tool:search_attachment',
    'tool:read_pdf_page','tool:inspect_spreadsheet','tool:read_spreadsheet_range'
  ]);
  const TEMPORARY_HTTP_STATUSES=new Set([408,425,429,500,502,503,504]);
  const TRANSIENT_MESSAGE=/timeout|timed out|network error|networkerror|failed to fetch|fetch failed|タイムアウト|ネットワークエラー|接続に失敗|一時的.*(?:利用|接続)|temporarily unavailable|temporary failure/i;
  function now(){return root.performance&&typeof root.performance.now==='function'?root.performance.now():Date.now();}
  function statusFrom(error,message){
    const direct=Number(error&&error.status);
    if(Number.isInteger(direct)&&direct>=100&&direct<=599)return direct;
    const match=String(message||'').match(/HTTP\s*(\d{3})/i);
    return match?Number(match[1]):0;
  }
  function classifyFailure(error){
    const message=String(error&&error.message||error||''),status=statusFrom(error,message);
    const failureKind=String(error&&error.failureKind||error&&error.kind||'');
    if(error&&error.name==='AbortError')return {kind:'cancelled',retryable:false,status,message};
    if(failureKind==='empty_result'||failureKind==='invalid_result')return {kind:'invalid_result',retryable:false,status,message};
    if(error&&error.retryable===false)return {kind:'permanent',retryable:false,status,message};
    if(status){
      if(TEMPORARY_HTTP_STATUSES.has(status)||status>=500)return {kind:'transient',retryable:true,status,message};
      if(status>=400)return {kind:'permanent',retryable:false,status,message};
    }
    if(error&&error.retryable===true)return {kind:'transient',retryable:true,status,message};
    if(TRANSIENT_MESSAGE.test(message))return {kind:'transient',retryable:true,status,message};
    return {kind:'permanent',retryable:false,status,message};
  }
  function isRetrySafe(toolId){return RETRY_SAFE_TOOL_IDS.has(String(toolId||''));}
  function decideRetry(toolId,error,completedAttempts){
    const failure=classifyFailure(error),attempts=Math.max(0,Math.floor(Number(completedAttempts)||0)),safe=isRetrySafe(toolId);
    let reason='permanent_failure';
    if(failure.kind==='cancelled')reason='cancelled';
    else if(!safe)reason='non_idempotent_tool';
    else if(!failure.retryable)reason='non_transient_failure';
    else if(attempts>=MAX_AUTOMATIC_RETRIES)reason='retry_limit_reached';
    else reason='transient_read_only_failure';
    return Object.freeze({retry:failure.retryable&&safe&&attempts<MAX_AUTOMATIC_RETRIES,kind:failure.kind,status:failure.status,reason,completedAttempts:attempts,maxRetries:MAX_AUTOMATIC_RETRIES});
  }
  function sanitizeErrorMessage(value,maxLength=500){
    const limit=Math.max(40,Math.min(2000,Math.floor(Number(maxLength)||500)));
    return String(value||'不明なエラー')
      .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi,'Bearer [REDACTED]')
      .replace(/\bnvapi-[a-z0-9_-]{8,}\b/gi,'[REDACTED_API_KEY]')
      .replace(/\b(api[_ -]?key|access[_ -]?token|authorization)\b(\s*[:=]\s*)["']?[^,\s;"']+/gi,'$1$2[REDACTED]')
      .replace(/[\r\n\t]+/g,' ').slice(0,limit);
  }
  function formatDuration(value){const ms=Math.max(0,Number(value)||0);return ms<1000?Math.round(ms)+' ms':(ms/1000).toFixed(2)+' 秒';}
  async function runVerifiedTool(toolId,executor,verifier){
    if(typeof executor!=='function')throw new TypeError('executor must be a function');
    if(typeof verifier!=='function')throw new TypeError('verifier must be a function');
    const started=now();
    try{
      const raw=await executor(),verification=verifier(String(toolId||''),raw);
      if(!verification||verification.ok!==true){
        const error=new Error(String(verification&&verification.error||'ツール結果を検証できませんでした'));
        if(verification&&verification.status)error.status=Number(verification.status);
        error.failureKind=String(verification&&verification.kind||'invalid_result');
        throw error;
      }
      return {content:String(verification.content??raw??''),durationMs:Math.max(0,Math.round(now()-started))};
    }catch(caught){
      const error=caught instanceof Error?caught:new Error(String(caught||'ツール実行に失敗しました'));
      if(!Number.isFinite(Number(error.durationMs)))error.durationMs=Math.max(0,Math.round(now()-started));
      throw error;
    }
  }
  root.NimAgentReliability=Object.freeze({MAX_AUTOMATIC_RETRIES,RETRY_SAFE_TOOL_IDS:Object.freeze(Array.from(RETRY_SAFE_TOOL_IDS)),isRetrySafe,classifyFailure,decideRetry,sanitizeErrorMessage,formatDuration,runVerifiedTool});
})(globalThis);
