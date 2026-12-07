'use strict';
(function(root){
 function tokenize(source){
  const input=String(source||'').trim();if(!input||input.length>500)throw Error('数式は1〜500文字で入力してください');
  const tokens=[];let i=0;
  while(i<input.length){if(/\\s/.test(input[i])){i++;continue;}const rest=input.slice(i);
   const n=rest.match(/^(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?/);if(n){tokens.push({type:'number',value:Number(n[0])});i+=n[0].length;continue;}
   const name=rest.match(/^[A-Za-z_][A-Za-z0-9_]*/);if(name){tokens.push({type:'name',value:name[0].toLowerCase()});i+=name[0].length;continue;}
   const ch=input[i];if('+-*/%^(),'.includes(ch)){tokens.push({type:ch,value:ch});i++;continue;}throw Error('使用できない文字があります: '+ch);
  }
  if(tokens.length>256)throw Error('数式が長すぎます');tokens.push({type:'eof',value:''});return tokens;
 }
 const FUNCS={abs:[Math.abs,1,1],sqrt:[Math.sqrt,1,1],sin:[Math.sin,1,1],cos:[Math.cos,1,1],tan:[Math.tan,1,1],asin:[Math.asin,1,1],acos:[Math.acos,1,1],atan:[Math.atan,1,1],ln:[Math.log,1,1],log:[Math.log10,1,1],log10:[Math.log10,1,1],exp:[Math.exp,1,1],floor:[Math.floor,1,1],ceil:[Math.ceil,1,1],round:[Math.round,1,1],min:[Math.min,1,16],max:[Math.max,1,16],pow:[Math.pow,2,2]};
 const PREC={'+':10,'-':10,'*':20,'/':20,'%':20,'^':30};
 function evaluateExpression(source){
  const t=tokenize(source);let p=0;const peek=()=>t[p],take=()=>t[p++];
  function primary(d){
   if(d>40)throw Error('数式が複雑すぎます');const x=take();
   if(x.type==='number')return x.value;
   if(x.type==='+'||x.type==='-'){const v=parse(25,d+1);return x.type==='-'?-v:v;}
   if(x.type==='('){const v=parse(0,d+1);if(take().type!==')')throw Error('閉じ括弧 ) が不足しています');return v;}
   if(x.type==='name'){
    if(x.value==='pi')return Math.PI;if(x.value==='e')return Math.E;
    const f=FUNCS[x.value];if(!f)throw Error('未対応の関数または定数です: '+x.value);
    if(take().type!=='(')throw Error(x.value+'() の括弧が必要です');
    const args=[];if(peek().type!==')'){do{args.push(parse(0,d+1));if(peek().type!==',')break;take();}while(true);}
    if(take().type!==')')throw Error('関数の閉じ括弧 ) が不足しています');
    if(args.length<f[1]||args.length>f[2])throw Error(x.value+'() の引数の数が不正です');
    return f[0](...args);
   }
   throw Error('数式の途中に予期しない記号があります');
  }
  function parse(min,d){let left=primary(d);while(true){const op=peek().type,prec=PREC[op];if(prec===undefined||prec<min)break;take();const right=parse(prec+(op==='^'?0:1),d+1);
   if(op==='+')left+=right;else if(op==='-')left-=right;else if(op==='*')left*=right;else if(op==='/'){if(right===0)throw Error('0では割れません');left/=right;}else if(op==='%'){if(right===0)throw Error('0で割った余りは計算できません');left%=right;}else if(op==='^'){if(Math.abs(right)>1000)throw Error('指数が大きすぎます');left=Math.pow(left,right);}
   if(!Number.isFinite(left)||Math.abs(left)>1e100)throw Error('計算結果が数値の範囲を超えました');
  }return left;}
  const result=parse(0,0);if(peek().type!=='eof')throw Error('数式の末尾に余分な文字があります');return result;
 }
 function getCurrentTime(){const now=new Date(),tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';const local=new Intl.DateTimeFormat('ja-JP',{dateStyle:'full',timeStyle:'long',timeZone:tz}).format(now);const offset=new Intl.DateTimeFormat('ja-JP',{timeZone:tz,timeZoneName:'longOffset'}).format(now);return '現在日時: '+local+'\\nタイムゾーン: '+tz+'\\nUTC ISO: '+now.toISOString()+'\\n'+offset;}
 function safeUrl(value){let u;try{u=new URL(String(value||'').trim());}catch(_){throw Error('有効なURLを指定してください');}
  if(u.protocol!=='https:')throw Error('URL取得はHTTPSの公開ページのみ対応します');
  if(u.username||u.password)throw Error('ユーザー名・パスワード付きURLには対応しません');
  if(!u.hostname.includes('.')||u.hostname.endsWith('.local')||u.hostname.endsWith('.internal')||u.hostname==='localhost')throw Error('公開ドメインのURLを指定してください');
  if(/^\\d+(?:\\.\\d+){3}$/.test(u.hostname)||u.hostname.startsWith('['))throw Error('IPアドレスを直接指定したURLには対応しません');
  if(u.port&&u.port!=='443')throw Error('HTTPSの標準ポート(443)以外は利用できません');u.hash='';return u;
 }
 async function fetchUrl(value){
  const url=safeUrl(value),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
  try{
   let response;try{response=await fetch(url.href,{method:'GET',mode:'cors',credentials:'omit',redirect:'follow',signal:controller.signal,headers:{Accept:'text/html,application/xhtml+xml,text/plain,application/json'}});}
   catch(e){if(e.name==='AbortError')throw Error('ページ取得がタイムアウトしました');throw Error('ページがCORS取得を許可していないか、ネットワークに接続できません');}
   if(!response.ok)throw Error('ページ取得に失敗しました (HTTP '+response.status+')');safeUrl(response.url||url.href);
   const type=(response.headers.get('content-type')||'').toLowerCase();if(!/(text\\/html|application\\/xhtml\\+xml|text\\/plain|application\\/json|text\\/xml)/.test(type))throw Error('このページ形式はテキスト抽出に対応していません');
   const reader=response.body&&response.body.getReader();if(!reader)throw Error('ページ本文を読み取れません');
   const chunks=[];let bytes=0;try{while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>1024*1024){await reader.cancel();throw Error('取得テキストは1 MiB以下にしてください');}chunks.push(part.value);}}finally{reader.releaseLock();}
   const all=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.byteLength;}
   let content=new TextDecoder().decode(all);
   if(type.includes('text/html')||type.includes('xhtml')){const doc=new DOMParser().parseFromString(content,'text/html');doc.querySelectorAll('script,style,noscript,svg,canvas,iframe,nav,footer,header,form,button,input,select,textarea').forEach(n=>n.remove());content=(doc.querySelector('main,article,[role="main"]')||doc.body||doc.documentElement).innerText||'';}
   content=content.replace(/[ \\t]+/g,' ').replace(/\\n{3,}/g,'\\n\\n').trim();if(!content)throw Error('ページから本文テキストを抽出できませんでした');
   return '取得URL: '+response.url+'\\nContent-Type: '+type+'\\n\\n'+content.slice(0,16000);
  }finally{clearTimeout(timer);}
 }
 function validateJsCode(code){const s=String(code||'');if(!s.trim())throw Error('JavaScriptコードが空です');if(s.length>12000)throw Error('JavaScriptコードは12,000文字以下にしてください');return s;}
 async function runJsSandbox(raw){
  const code=validateJsCode(raw);if(typeof document==='undefined'||typeof window==='undefined')throw Error('隔離実行環境を利用できません');
  const nonce=root.crypto&&root.crypto.randomUUID?root.crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2);
  const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('aria-hidden','true');frame.style.cssText='position:fixed;width:1px;height:1px;left:-20px;top:-20px;opacity:0;border:0;pointer-events:none';
  const workerCode=[
   'const send=self.postMessage.bind(self);',
   'self.fetch=undefined;self.XMLHttpRequest=undefined;self.WebSocket=undefined;self.EventSource=undefined;self.importScripts=undefined;self.Worker=undefined;self.SharedWorker=undefined;self.indexedDB=undefined;self.caches=undefined;self.postMessage=function(){};self.close=function(){};',
   'self.onmessage=async function(e){const logs=[];function text(v){try{return typeof v==="string"?v:JSON.stringify(v)}catch(_){return String(v)}}',
   'const safeConsole={log:(...v)=>logs.push(v.map(text).join(" ")),info:(...v)=>logs.push(v.map(text).join(" ")),warn:(...v)=>logs.push("[warn] "+v.map(text).join(" ")),error:(...v)=>logs.push("[error] "+v.map(text).join(" "))};',
   'function emit(v){send(Object.assign({nonce:e.data.nonce},v))}try{const A=Object.getPrototypeOf(async function(){}).constructor;',
   'const run=new A("console","fetch","XMLHttpRequest","WebSocket","EventSource","Worker","SharedWorker","importScripts","indexedDB","caches","navigator","location","document","window","self","globalThis","postMessage","close","setTimeout","setInterval","requestAnimationFrame","use strict;\\\\n"+e.data.code+"\\\\n");',
   'const result=await run(safeConsole,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined);',
   'emit({type:"done",logs:logs.slice(0,80),result:(result===undefined?"(戻り値なし)":text(result)).slice(0,12000)});',
   '}catch(err){emit({type:"error",logs:logs.slice(0,80),error:String(err&&err.message||err).slice(0,1200)})}};'
  ].join('\\n');
  const workerLiteral=JSON.stringify(workerCode);
  const html='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \\'none\\'; script-src \\'unsafe-inline\\' \\'unsafe-eval\\' blob:; worker-src blob:; connect-src \\'none\\'; img-src data:; style-src \\'none\\'; form-action \\'none\\'; base-uri \\'none\\';"></head><body><script>'+
   'const nonce='+JSON.stringify(nonce)+';let w=null;let u=null;let ended=false;function finish(v){if(ended)return;ended=true;try{w&&w.terminate()}catch(_){}try{u&&URL.revokeObjectURL(u)}catch(_){}parent.postMessage(v,"*")}'+
   'addEventListener("message",function(e){if(e.source!==parent||!e.data||e.data.nonce!==nonce||w)return;try{const b=new Blob(['+workerLiteral+'],{type:"text/javascript"});u=URL.createObjectURL(b);w=new Worker(u);w.onmessage=x=>finish(x.data);w.onerror=()=>finish({nonce,type:"error",error:"隔離Workerの実行に失敗しました"});w.postMessage({nonce,code:e.data.code});setTimeout(()=>finish({nonce,type:"timeout",error:"実行時間上限 (1.8秒) を超えました"}),1800)}catch(err){finish({nonce,type:"error",error:"隔離実行を開始できません: "+String(err.message||err)})}});'+
   '<\\/script></body></html>';
  return new Promise(resolve=>{
   let settled=false;const clean=()=>{window.removeEventListener('message',onMessage);clearTimeout(timer);frame.remove();};
   const onMessage=e=>{if(e.source!==frame.contentWindow||!e.data||e.data.nonce!==nonce||settled)return;settled=true;clean();resolve(e.data.type==='done'?{ok:true,logs:e.data.logs||[],result:e.data.result}:{ok:false,logs:e.data.logs||[],error:e.data.error||'隔離実行に失敗しました'});};
   const timer=setTimeout(()=>{if(settled)return;settled=true;clean();resolve({ok:false,logs:[],error:'実行時間上限 (2.5秒) を超えました'});},2500);
   window.addEventListener('message',onMessage);frame.srcdoc=html;document.body.append(frame);frame.addEventListener('load',()=>frame.contentWindow.postMessage({nonce,code},'*'),{once:true});
  });
 }
 async function execute(id,instruction){
  if(id==='tool:calc')return '計算結果: '+evaluateExpression(instruction)+'\\n数式: '+String(instruction).trim();
  if(id==='tool:time')return getCurrentTime();
  if(id==='tool:fetch_url')return fetchUrl(instruction);
  if(id==='tool:js_eval'){const r=await runJsSandbox(instruction);return r.ok?'実行ログ:\\n'+(r.logs.join('\\n')||'(console出力なし)')+'\\n戻り値: '+r.result:'実行ログ:\\n'+(r.logs.join('\\n')||'(なし)')+'\\nエラー: '+r.error;}
  throw Error('許可されていないツールです');
 }
 root.NimOrchestratorTools=Object.freeze({tokenize,evaluateExpression,getCurrentTime,safeUrl,validateJsCode,runJsSandbox,execute});
})(globalThis);
