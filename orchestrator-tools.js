'use strict';
(function(root){
 const MAX_CALC_CHARS=500,MAX_CALC_TOKENS=256;
 function tokenize(source){
  const input=String(source||'').trim();if(!input||input.length>MAX_CALC_CHARS)throw new Error('数式は1〜500文字で入力してください');
  const tokens=[];let i=0;
  while(i<input.length){
   if(' \t\r\n'.includes(input[i])){i++;continue;}
   const rest=input.slice(i);
   const number=rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
   if(number){tokens.push({type:'number',value:Number(number[0])});i+=number[0].length;continue;}
   const name=rest.match(/^[A-Za-z_][A-Za-z0-9_]*/);
   if(name){tokens.push({type:'name',value:name[0].toLowerCase()});i+=name[0].length;continue;}
   const ch=input[i];if('+-*/%^(),'.includes(ch)){tokens.push({type:ch,value:ch});i++;continue;}
   throw new Error('使用できない文字があります: '+ch);
  }
  if(tokens.length>MAX_CALC_TOKENS)throw new Error('数式が長すぎます');tokens.push({type:'eof',value:''});return tokens;
 }
 const FUNCS={abs:[Math.abs,1,1],sqrt:[Math.sqrt,1,1],sin:[Math.sin,1,1],cos:[Math.cos,1,1],tan:[Math.tan,1,1],asin:[Math.asin,1,1],acos:[Math.acos,1,1],atan:[Math.atan,1,1],ln:[Math.log,1,1],log:[Math.log10,1,1],log10:[Math.log10,1,1],exp:[Math.exp,1,1],floor:[Math.floor,1,1],ceil:[Math.ceil,1,1],round:[Math.round,1,1],min:[Math.min,1,16],max:[Math.max,1,16],pow:[Math.pow,2,2]};
 const PRECEDENCE={'+':10,'-':10,'*':20,'/':20,'%':20,'^':30};
 function evaluateExpression(source){
  const tokens=tokenize(source);let position=0;const peek=()=>tokens[position],take=()=>tokens[position++];
  function primary(depth){
   if(depth>40)throw new Error('数式が複雑すぎます');const token=take();
   if(token.type==='number')return token.value;
   if(token.type==='+'||token.type==='-'){const value=parse(25,depth+1);return token.type==='-'?-value:value;}
   if(token.type==='('){const value=parse(0,depth+1);if(take().type!==')')throw new Error('閉じ括弧 ) が不足しています');return value;}
   if(token.type==='name'){
    if(token.value==='pi')return Math.PI;if(token.value==='e')return Math.E;
    const fn=FUNCS[token.value];if(!fn)throw new Error('未対応の関数または定数です: '+token.value);
    if(take().type!=='(')throw new Error(token.value+'() の括弧が必要です');
    const args=[];if(peek().type!==')'){do{args.push(parse(0,depth+1));if(peek().type!==',')break;take();}while(true);}
    if(take().type!==')')throw new Error('関数の閉じ括弧 ) が不足しています');
    if(args.length<fn[1]||args.length>fn[2])throw new Error(token.value+'() の引数の数が不正です');
    return fn[0](...args);
   }
   throw new Error('数式の途中に予期しない記号があります');
  }
  function parse(min,depth){
   let left=primary(depth);
   while(true){
    const operator=peek().type,prec=PRECEDENCE[operator];if(prec===undefined||prec<min)break;take();
    const right=parse(prec+(operator==='^'?0:1),depth+1);
    if(operator==='+')left+=right;else if(operator==='-')left-=right;else if(operator==='*')left*=right;
    else if(operator==='/'){if(right===0)throw new Error('0では割れません');left/=right;}
    else if(operator==='%'){if(right===0)throw new Error('0で割った余りは計算できません');left%=right;}
    else if(operator==='^'){if(Math.abs(right)>1000)throw new Error('指数が大きすぎます');left=Math.pow(left,right);}
    if(!Number.isFinite(left)||Math.abs(left)>1e100)throw new Error('計算結果が数値の範囲を超えました');
   }
   return left;
  }
  const result=parse(0,0);if(peek().type!=='eof')throw new Error('数式の末尾に余分な文字があります');
  if(!Number.isFinite(result))throw new Error('計算結果が有限の数値ではありません');return result;
 }
 function getCurrentTime(){
  const now=new Date(),timezone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  const local=new Intl.DateTimeFormat('ja-JP',{dateStyle:'full',timeStyle:'long',timeZone:timezone}).format(now);
  const offset=new Intl.DateTimeFormat('ja-JP',{timeZone:timezone,timeZoneName:'longOffset'}).format(now);
  return '現在日時: '+local+'\nタイムゾーン: '+timezone+'\nUTC ISO: '+now.toISOString()+'\n'+offset;
 }
 function safeUrl(value){
  let url;try{url=new URL(String(value||'').trim());}catch(_){throw new Error('有効なURLを指定してください');}
  const host=url.hostname.toLowerCase();
  if(url.protocol!=='https:')throw new Error('URL取得はHTTPSの公開ページのみ対応します');
  if(url.username||url.password)throw new Error('ユーザー名・パスワード付きURLには対応しません');
  if(!host.includes('.')||host==='localhost'||host.endsWith('.local')||host.endsWith('.internal')||host.endsWith('.test')||host.endsWith('.invalid'))throw new Error('公開ドメインのURLを指定してください');
  if(host.includes(':')||/^\d+(?:\.\d+){3}$/.test(host))throw new Error('IPアドレスを直接指定したURLには対応しません');
  if(url.port&&url.port!=='443')throw new Error('HTTPSの標準ポート(443)以外は利用できません');url.hash='';return url;
 }
 async function fetchUrl(value){
  const url=safeUrl(value),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
  try{
   let response;
   try{response=await fetch(url.href,{method:'GET',mode:'cors',credentials:'omit',redirect:'error',signal:controller.signal,headers:{Accept:'text/html,application/xhtml+xml,text/plain,application/json'}});
   }catch(error){if(error.name==='AbortError')throw new Error('ページ取得がタイムアウトしました');throw new Error('ページがCORS取得を許可していないか、ネットワークに接続できません');}
   if(!response.ok)throw new Error('ページ取得に失敗しました (HTTP '+response.status+')');safeUrl(response.url||url.href);
   const type=(response.headers.get('content-type')||'').toLowerCase();
   const isText=type.includes('text/html')||type.includes('application/xhtml+xml')||type.includes('text/plain')||type.includes('application/json')||type.includes('text/xml');
   if(!isText)throw new Error('このページ形式はテキスト抽出に対応していません');
   const reader=response.body&&response.body.getReader();if(!reader)throw new Error('ページ本文を読み取れません');
   const chunks=[];let bytes=0;
   try{while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>1024*1024){await reader.cancel();throw new Error('取得テキストは1 MiB以下にしてください');}chunks.push(part.value);}}finally{reader.releaseLock();}
   const all=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.byteLength;}
   let content=new TextDecoder().decode(all);
   if(type.includes('text/html')||type.includes('xhtml')){
    const doc=new DOMParser().parseFromString(content,'text/html');
    doc.querySelectorAll('script,style,noscript,svg,canvas,iframe,nav,footer,header,form,button,input,select,textarea').forEach(node=>node.remove());
    content=(doc.querySelector('main,article,[role="main"]')||doc.body||doc.documentElement).innerText||'';
   }
   content=content.replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim();
   if(!content)throw new Error('ページから本文テキストを抽出できませんでした');
   return '取得URL: '+response.url+'\nContent-Type: '+type+'\n\n'+content.slice(0,16000);
  }finally{clearTimeout(timer);}
 }
 function validateJsCode(code){const source=String(code||'');if(!source.trim())throw new Error('JavaScriptコードが空です');if(source.length>12000)throw new Error('JavaScriptコードは12,000文字以下にしてください');return source;}
 async function runJsSandbox(rawCode){
  const code=validateJsCode(rawCode);if(typeof document==='undefined'||typeof window==='undefined')throw new Error('隔離実行環境を利用できません');
  const nonce=root.crypto&&root.crypto.randomUUID?root.crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2);
  const iframe=document.createElement('iframe');iframe.setAttribute('sandbox','allow-scripts');iframe.setAttribute('aria-hidden','true');
  iframe.style.cssText='position:fixed;width:1px;height:1px;left:-20px;top:-20px;opacity:0;border:0;pointer-events:none';
  const workerCode=[
   'const send=self.postMessage.bind(self);',
   'self.fetch=undefined;self.XMLHttpRequest=undefined;self.WebSocket=undefined;self.EventSource=undefined;self.importScripts=undefined;self.Worker=undefined;self.SharedWorker=undefined;self.indexedDB=undefined;self.caches=undefined;self.postMessage=function(){};self.close=function(){};',
   'self.onmessage=async function(event){const logs=[];function safeText(value){try{return typeof value==="string"?value:JSON.stringify(value)}catch(_){return String(value)}}',
   'const safeConsole={log:(...v)=>logs.push(v.map(safeText).join(" ")),info:(...v)=>logs.push(v.map(safeText).join(" ")),warn:(...v)=>logs.push("[warn] "+v.map(safeText).join(" ")),error:(...v)=>logs.push("[error] "+v.map(safeText).join(" "))};',
   'function emit(value){send(Object.assign({nonce:event.data.nonce},value))}',
   'try{const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;',
   'const runner=new AsyncFunction("console","fetch","XMLHttpRequest","WebSocket","EventSource","Worker","SharedWorker","importScripts","indexedDB","caches","navigator","location","document","window","self","globalThis","postMessage","close","setTimeout","setInterval","requestAnimationFrame","\\"use strict\\";\\n"+event.data.code+"\\n");',
   'const result=await runner(safeConsole,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined);',
   'emit({type:"done",logs:logs.slice(0,80),result:(result===undefined?"(戻り値なし)":safeText(result)).slice(0,12000)});',
   '}catch(error){emit({type:"error",logs:logs.slice(0,80),error:String(error&&error.message||error).slice(0,1200)})}};'
  ].join('\n');
  const workerLiteral=JSON.stringify(workerCode);
  const frameHtml='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'; worker-src blob:; connect-src \'none\'; img-src data:; style-src \'none\'; form-action \'none\'; base-uri \'none\';"></head><body><script>'+
   'const nonce='+JSON.stringify(nonce)+';let worker=null;let objectUrl=null;let ended=false;'+
   'function finish(payload){if(ended)return;ended=true;try{worker&&worker.terminate()}catch(_){}try{objectUrl&&URL.revokeObjectURL(objectUrl)}catch(_){}parent.postMessage(payload,"*")}'+
   'addEventListener("message",function(event){if(event.source!==parent||!event.data||event.data.nonce!==nonce||worker)return;'+
   'try{const blob=new Blob(['+workerLiteral+'],{type:"text/javascript"});objectUrl=URL.createObjectURL(blob);worker=new Worker(objectUrl);'+
   'worker.onmessage=e=>finish(e.data);worker.onerror=()=>finish({nonce,type:"error",error:"隔離Workerの実行に失敗しました"});worker.postMessage({nonce,code:event.data.code});'+
   'setTimeout(()=>finish({nonce,type:"timeout",error:"実行時間上限 (1.8秒) を超えました"}),1800);'+
   '}catch(error){finish({nonce,type:"error",error:"隔離実行を開始できません: "+String(error.message||error)})}});'+
   '<\/script></body></html>';
  return new Promise(resolve=>{
   let settled=false;
   const clean=()=>{window.removeEventListener('message',onMessage);clearTimeout(outerTimer);iframe.remove();};
   const onMessage=event=>{
    if(event.source!==iframe.contentWindow||!event.data||event.data.nonce!==nonce||settled)return;
    settled=true;clean();resolve(event.data.type==='done'?{ok:true,logs:event.data.logs||[],result:event.data.result}:{ok:false,logs:event.data.logs||[],error:event.data.error||'隔離実行に失敗しました'});
   };
   const outerTimer=setTimeout(()=>{if(settled)return;settled=true;clean();resolve({ok:false,logs:[],error:'実行時間上限 (2.5秒) を超えました'});},2500);
   window.addEventListener('message',onMessage);iframe.srcdoc=frameHtml;document.body.append(iframe);
   iframe.addEventListener('load',()=>iframe.contentWindow.postMessage({nonce,code},'*'),{once:true});
  });
 }
 async function execute(toolId,instruction){
  if(toolId==='tool:calc')return '計算結果: '+evaluateExpression(instruction)+'\n数式: '+String(instruction).trim();
  if(toolId==='tool:time')return getCurrentTime();
  if(toolId==='tool:fetch_url')return fetchUrl(instruction);
  if(toolId==='tool:js_eval'){const result=await runJsSandbox(instruction);return result.ok?'実行ログ:\n'+(result.logs.join('\n')||'(console出力なし)')+'\n戻り値: '+result.result:'実行ログ:\n'+(result.logs.join('\n')||'(なし)')+'\nエラー: '+result.error;}
  throw new Error('許可されていないツールです');
 }
 root.NimOrchestratorTools=Object.freeze({tokenize,evaluateExpression,getCurrentTime,safeUrl,validateJsCode,runJsSandbox,execute});
})(globalThis);
