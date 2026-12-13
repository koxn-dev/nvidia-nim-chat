'use strict';
(function(root){
 function tokenize(source){return root.NimMathEngine.compileExpression(source).node;}
 function evaluateExpression(source){const value=root.NimMathEngine.evaluateExpression(source);const numeric=Number(value);return typeof value==='string'&&value.trim()!==''&&Number.isFinite(numeric)?numeric:value;}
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
   try{response=await fetch(url.href,{method:'GET',mode:'cors',credentials:'omit',redirect:'manual',signal:controller.signal,headers:{Accept:'text/html,application/xhtml+xml,text/plain,application/json'}});
   }catch(error){if(error.name==='AbortError')throw new Error('ページ取得がタイムアウトしました');throw new Error('ページがCORS取得を許可していないか、ネットワークに接続できません');}
   if(response.status>=300&&response.status<400||response.type==='opaqueredirect')throw new Error('ページがリダイレクトを返しました。転送先URLを直接指定してください。');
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
 function convertUnits(args){
  const groups={
   length:{m:1,km:1000,cm:.01,mm:.001,um:1e-6,mi:1609.344,ft:.3048,in:.0254},
   mass:{kg:1,g:.001,mg:1e-6,t:1000,lb:.45359237,oz:.028349523125},
   time:{s:1,ms:.001,min:60,h:3600,day:86400},
   temperature:{c:'c',f:'f',k:'k'}
  };
  const value=Number(args.value),from=String(args.from||'').toLowerCase(),to=String(args.to||'').toLowerCase();
  if(!Number.isFinite(value))throw new Error('変換する値は有限数値で指定してください');
  for(const [group,units] of Object.entries(groups))if(Object.prototype.hasOwnProperty.call(units,from)&&Object.prototype.hasOwnProperty.call(units,to)){
   let result;
   if(group==='temperature'){
    const kelvin=from==='c'?value+273.15:(from==='f'?(value-32)*5/9+273.15:value);
    result=to==='c'?kelvin-273.15:(to==='f'?(kelvin-273.15)*9/5+32:kelvin);
   }else result=value*units[from]/units[to];
   return value+' '+from+' = '+Number(result.toPrecision(12))+' '+to+' ('+group+')';
  }
  throw new Error('対応していない単位の組み合わせです。長さ・質量・時間・温度の対応単位を指定してください');
 }
 function analyzeText(value){
  const text=String(value||'');if(text.length>12000)throw new Error('文章は12,000文字以下にしてください');
  const words=text.trim()?text.trim().split(/\s+/u).length:0;
  const lines=text?text.split(/\r?\n/).length:0;
  const paragraphs=text.trim()?text.trim().split(/\n\s*\n/u).length:0;
  return JSON.stringify({characters:text.length,charactersWithoutWhitespace:text.replace(/\s/gu,'').length,words,lines,paragraphs},null,2);
 }
 function inspectJson(value){
  const text=String(value||'');if(text.length>12000)throw new Error('JSONは12,000文字以下にしてください');
  let parsed;try{parsed=JSON.parse(text);}catch(error){return 'JSON_INVALID: '+error.message;}
  const kind=Array.isArray(parsed)?'array':(parsed===null?'null':typeof parsed);
  const keys=parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?Object.keys(parsed):[];
  return JSON.stringify({valid:true,type:kind,topLevelKeys:keys,formatted:JSON.stringify(parsed,null,2)},null,2).slice(0,14000);
 }
 function calculateStatistics(args){
  const values=args.values;if(!Array.isArray(values)||!values.length||values.length>10000||values.some(x=>typeof x!=='number'||!Number.isFinite(x)))throw new Error('valuesは有限数値の配列（1〜10000件）で指定してください');
  const sorted=[...values].sort((a,b)=>a-b),sum=values.reduce((a,b)=>a+b,0),mean=sum/values.length,mid=Math.floor(sorted.length/2),median=sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  const variance=values.reduce((acc,x)=>acc+(x-mean)**2,0)/values.length,operation=args.operation||'all';
  const result={count:values.length};
  const all={mean,median,min:sorted[0],max:sorted[sorted.length-1],stddev:Math.sqrt(variance)};
  if(operation==='all')Object.assign(result,all);else if(Object.prototype.hasOwnProperty.call(all,operation))result[operation]=all[operation];else throw new Error('operationはall/mean/median/min/max/stddevから指定してください');
  return JSON.stringify(result,null,2);
 }
 async function execute(toolId,instruction){
  if(toolId==='tool:calc'){
   if(root.NimMathWorker&&typeof root.NimMathWorker.execute==='function')return await root.NimMathWorker.execute(instruction);
   if(root.NimMathEngine&&typeof root.NimMathEngine.executeText==='function')return root.NimMathEngine.executeText(instruction);
   throw new Error('数学エンジンが読み込まれていません。ページを再読み込みしてください。');
  }
  if(toolId==='tool:time')return getCurrentTime();
  if(toolId==='tool:convert_units')return convertUnits(instruction);
  if(toolId==='tool:analyze_text')return analyzeText(instruction);
  if(toolId==='tool:inspect_json')return inspectJson(instruction);
  if(toolId==='tool:calculate_statistics')return calculateStatistics(instruction);
  if(toolId==='tool:fetch_url')return fetchUrl(instruction);
  if(toolId==='tool:js_eval'){const result=await runJsSandbox(instruction);if(!result.ok)throw new Error('JavaScript実行エラー: '+String(result.error||'隔離実行に失敗しました'));return '実行ログ:\n'+(result.logs.join('\n')||'(console出力なし)')+'\n戻り値: '+result.result;}
  throw new Error('許可されていないツールです');
 }
 const PYTHON_PACKAGES=['numpy','pandas','matplotlib','scipy','sympy','pillow'];
 const ARTIFACT_FORMATS=['txt','md','json','csv','html','svg','png','pdf','docx','xlsx','pptx'];
 const AUTO_TOOL_CALLS=Object.freeze({
  read_canvas:{toolId:'tool:read_canvas',fields:[],optional:['start','max_chars'],optionalTypes:{start:'number',max_chars:'number'},limits:{start:{min:0,max:180000,integer:true},max_chars:{min:1000,max:24000,integer:true}},label:'Canvas読み取りツール'},
  update_canvas:{toolId:'tool:update_canvas',fields:['content'],types:{content:'string'},limits:{content:{maxLength:180000}},optional:['type','title'],optionalTypes:{type:'string',title:'string'},limits:{content:{maxLength:180000},type:{enum:['html','markdown','code']},title:{maxLength:140}},label:'Canvas更新ツール'},
  run_canvas_python:{toolId:'tool:run_canvas_python',fields:[],optional:['code','packages','timeout_ms'],optionalTypes:{code:'string',packages:'string_array',timeout_ms:'number'},limits:{code:{maxLength:30000},packages:{maxItems:6,enum:PYTHON_PACKAGES},timeout_ms:{min:1000,max:60000,integer:true}},label:'Canvas Python実行ツール'},
  calculate:{toolId:'tool:calc',field:'expression',types:{expression:'string'},limits:{expression:{maxLength:12000}},label:'計算ツール'},
  get_current_time:{toolId:'tool:time',field:null,label:'日時ツール'},
  fetch_url:{toolId:'tool:fetch_url',field:'url',types:{url:'string'},limits:{url:{maxLength:4096}},label:'Web取得ツール'},
  search_web:{toolId:'tool:search_web',fields:['query'],types:{query:'string'},optional:['limit','type'],optionalTypes:{limit:'number',type:'string'},limits:{query:{minLength:2,maxLength:400},limit:{min:1,max:8,integer:true},type:{enum:['web','news','images']}},label:'一般検索ツール'},
  search_papers:{toolId:'tool:search_papers',fields:['query'],types:{query:'string'},optional:['limit','year_from','year_to'],optionalTypes:{limit:'number',year_from:'number',year_to:'number'},limits:{query:{minLength:2,maxLength:400},limit:{min:1,max:8,integer:true},year_from:{min:1800,max:2100,integer:true},year_to:{min:1800,max:2100,integer:true}},label:'論文検索ツール'},
  search_wikipedia:{toolId:'tool:search_wikipedia',fields:['query'],types:{query:'string'},optional:['limit','language'],optionalTypes:{limit:'number',language:'string'},limits:{query:{minLength:2,maxLength:400},limit:{min:1,max:8,integer:true},language:{enum:['auto','ja','en']}},label:'Wikipedia検索ツール'},
  run_javascript:{toolId:'tool:js_eval',field:'code',types:{code:'string'},limits:{code:{maxLength:12000}},label:'JavaScript実行ツール'},
  convert_units:{toolId:'tool:convert_units',fields:['value','from','to'],types:{value:'number',from:'string',to:'string'},limits:{value:{min:-1e15,max:1e15},from:{maxLength:24},to:{maxLength:24}},label:'単位変換ツール'},
  analyze_text:{toolId:'tool:analyze_text',field:'text',types:{text:'string'},limits:{text:{maxLength:12000}},label:'文章分析ツール'},
  inspect_json:{toolId:'tool:inspect_json',field:'json',types:{json:'string'},limits:{json:{maxLength:12000}},label:'JSON検証ツール'},
  calculate_statistics:{toolId:'tool:calculate_statistics',fields:['values'],types:{values:'array'},optional:['operation'],optionalTypes:{operation:'string'},limits:{values:{minItems:1,maxItems:10000,itemType:'number'},operation:{enum:['all','mean','median','min','max','stddev']}},label:'統計ツール'},
  run_python:{toolId:'tool:run_python',fields:['code'],types:{code:'string'},limits:{code:{maxLength:30000},packages:{maxItems:6,enum:PYTHON_PACKAGES},timeout_ms:{min:1000,max:60000,integer:true}},optional:['packages','timeout_ms'],optionalTypes:{packages:'string_array',timeout_ms:'number'},label:'Python実行ツール'},
  create_artifact:{toolId:'tool:create_artifact',fields:['format','filename'],types:{format:'string',filename:'string'},limits:{format:{enum:ARTIFACT_FORMATS},filename:{maxLength:120},title:{maxLength:140},content:{maxLength:180000},data:{maxSerializedLength:180000}},optional:['title','content','data'],optionalTypes:{title:'string',content:'string',data:'object'},label:'ファイル作成ツール'},
  list_attachments:{toolId:'tool:list_attachments',fields:[],label:'添付ファイル一覧ツール'},
  read_attachment:{toolId:'tool:read_attachment',fields:['file_name'],types:{file_name:'string'},limits:{file_name:{maxLength:180},start_line:{min:1,max:1000000,integer:true},end_line:{min:1,max:1000000,integer:true},section:{maxLength:200}},optional:['start_line','end_line','section'],optionalTypes:{start_line:'number',end_line:'number',section:'string'},label:'文書読み取りツール'},
  search_attachment:{toolId:'tool:search_attachment',fields:['file_name','query'],types:{file_name:'string',query:'string'},limits:{file_name:{maxLength:180},query:{minLength:1,maxLength:400},max_results:{min:1,max:20,integer:true}},optional:['max_results'],optionalTypes:{max_results:'number'},label:'文書検索ツール'},
  read_pdf_page:{toolId:'tool:read_pdf_page',fields:['file_name','page'],types:{file_name:'string',page:'number'},limits:{file_name:{maxLength:180},page:{min:1,max:100000,integer:true}},label:'PDFページ読み取りツール'},
  inspect_spreadsheet:{toolId:'tool:inspect_spreadsheet',fields:['file_name'],types:{file_name:'string'},limits:{file_name:{maxLength:180}},label:'Excel構造解析ツール'},
  read_spreadsheet_range:{toolId:'tool:read_spreadsheet_range',fields:['file_name','sheet','range'],types:{file_name:'string',sheet:'string',range:'string'},limits:{file_name:{maxLength:180},sheet:{minLength:1,maxLength:120},range:{minLength:3,maxLength:80}},label:'Excelセル範囲読み取りツール'}
 });
 function validateToolArgument(field,value,expected,limits,optional){
  const rule=limits&&limits[field]||{};
  const prefix=optional?'任意引数 ':'引数 ';
  if(expected==='number'&&(typeof value!=='number'||!Number.isFinite(value)))throw new Error(prefix+field+' は有限数値で指定してください');
  if(expected==='string'&&typeof value!=='string')throw new Error(prefix+field+' は文字列で指定してください');
  if(expected==='array'&&!Array.isArray(value))throw new Error(prefix+field+' は配列で指定してください');
  if(expected==='string_array'&&!Array.isArray(value))throw new Error(prefix+field+' は文字列配列で指定してください');
  if(expected==='object'&&(!value||typeof value!=='object'||Array.isArray(value)))throw new Error(prefix+field+' はオブジェクトで指定してください');
  if(typeof value==='string'){
   if(!optional&&!value.trim())throw new Error(prefix+field+' は空にできません');
   if(rule.minLength!==undefined&&value.trim().length<rule.minLength)throw new Error(prefix+field+' は'+rule.minLength+'文字以上で指定してください');
   if(value.length>(rule.maxLength||180000))throw new Error(prefix+field+' が長すぎます');
  }
  if(typeof value==='number'){
   if(rule.integer&&!Number.isInteger(value))throw new Error(prefix+field+' は整数で指定してください');
   if(rule.min!==undefined&&value<rule.min)throw new Error(prefix+field+' は '+rule.min+' 以上で指定してください');
   if(rule.max!==undefined&&value>rule.max)throw new Error(prefix+field+' は '+rule.max+' 以下で指定してください');
  }
  if(Array.isArray(value)){
   const maxItems=rule.maxItems===undefined?10000:rule.maxItems,minItems=rule.minItems===undefined?0:rule.minItems;
   if(value.length<minItems||value.length>maxItems)throw new Error(prefix+field+' の配列件数が範囲外です（'+minItems+'〜'+maxItems+'件）');
   const itemType=rule.itemType||(expected==='string_array'?'string':null);
   if(itemType&&value.some(item=>typeof item!==itemType||(itemType==='number'&&!Number.isFinite(item))))throw new Error(prefix+field+(expected==='string_array'?' は文字列配列':' の配列要素の型')+' が不正です');
   if(rule.enum&&value.some(item=>!rule.enum.includes(item)))throw new Error(prefix+field+' に未対応の値が含まれています');
  }
  if(value&&typeof value==='object'&&!Array.isArray(value)&&rule.maxSerializedLength){
   let size;try{size=JSON.stringify(value).length;}catch(_){throw new Error(prefix+field+' をJSON化できません');}
   if(size>rule.maxSerializedLength)throw new Error(prefix+field+' のデータが大きすぎます');
  }
  if(rule.enum&&typeof value==='string'&&!rule.enum.includes(value))throw new Error(prefix+field+' の値が未対応です: '+value);
 }
 function normalizeAutoToolCall(call,fallbackId){
  const fn=call&&call.function?call.function:{},name=String(fn.name||''),spec=AUTO_TOOL_CALLS[name];
  if(!spec)throw new Error('許可されていない関数名です: '+(name||'(空)'));
  let args;
  try{args=typeof fn.arguments==='string'?JSON.parse(fn.arguments||'{}'):fn.arguments;}
  catch(_){throw new Error('ツール引数が正しいJSONではありません: '+name);}
  if(!args||typeof args!=='object'||Array.isArray(args))throw new Error('ツール引数はJSONオブジェクトで指定してください');
  let serialized;try{serialized=JSON.stringify(args);}catch(_){throw new Error('ツール引数をJSON化できません');}
  if(serialized.length>240000)throw new Error('ツール引数全体が大きすぎます（最大240,000文字）');
  const keys=Object.keys(args),allowed=spec.field?[spec.field]:(spec.fields||[]),optional=spec.optional||[];
  const permitted=allowed.concat(optional);
  const unknown=keys.filter(key=>!permitted.includes(key));
  if(unknown.length)throw new Error('未知のツール引数が含まれています: '+unknown.join(', '));
  for(const field of allowed){
   if(!Object.prototype.hasOwnProperty.call(args,field))throw new Error('必須引数 '+field+' がありません');
   validateToolArgument(field,args[field],spec.types&&spec.types[field],spec.limits,false);
  }
  for(const field of optional)if(args[field]!==undefined)validateToolArgument(field,args[field],spec.optionalTypes&&spec.optionalTypes[field],spec.limits,true);
  if(name==='search_papers'&&args.year_from!==undefined&&args.year_to!==undefined&&args.year_from>args.year_to)throw new Error('year_fromはyear_to以下で指定してください');
  if(name==='read_attachment'&&args.start_line!==undefined&&args.end_line!==undefined&&args.end_line<args.start_line)throw new Error('end_lineはstart_line以上で指定してください');
  const id=String(call&&call.id||fallbackId||'').trim();
  if(!id||id.length>128)throw new Error('ツール呼び出しIDが不正です');
  return {apiCall:{id,type:'function',function:{name,arguments:serialized}},toolId:spec.toolId,value:spec.field?args[spec.field]:(spec.fields?args:''),label:spec.label};
 }
 function listAutoToolNames(){return Object.keys(AUTO_TOOL_CALLS);}
 function verifyToolResult(toolId,rawResult){
  let content;
  if(typeof rawResult==='string')content=rawResult;
  else if(rawResult===null||rawResult===undefined)content='';
  else{
   try{content=JSON.stringify(rawResult);}catch(_){content=String(rawResult);}
  }
  if(!content.trim())return {ok:false,content:'',error:'ツールが空の結果を返しました',kind:'empty_result'};
  const id=String(toolId||'');
  if(id==='tool:js_eval'&&/(?:^|\n)エラー\s*[:：]/.test(content)){
   const match=content.match(/エラー\s*[:：]\s*([^\n]+)/);
   return {ok:false,content,error:match?match[1]:'JavaScript実行に失敗しました',kind:'execution_error'};
  }
  if(/^TOOL_ERROR\s*:/i.test(content.trim()))return {ok:false,content,error:content.trim().slice(11,1200),kind:'execution_error'};
  let payload=null;
  try{payload=JSON.parse(content);}catch(_){}
  if(payload&&typeof payload==='object'&&!Array.isArray(payload)){
   const failed=payload.ok===false||payload.success===false||payload.status==='error';
   if(failed){
    const detail=payload.error&&typeof payload.error==='object'?(payload.error.message||payload.error.code):payload.error;
    const message=detail||payload.message||payload.reason||'ツールが失敗状態を返しました';
    return {ok:false,content,error:String(message).slice(0,1200),kind:'execution_error',status:Number(payload.statusCode||payload.httpStatus||payload.error&&payload.error.status)||undefined};
   }
  }
  return {ok:true,content,error:'',kind:'success'};
 }
  root.NimOrchestratorTools=Object.freeze({listAutoToolNames,validateToolArgument,verifyToolResult,tokenize,evaluateExpression,getCurrentTime,safeUrl,validateJsCode,runJsSandbox,normalizeAutoToolCall,convertUnits,analyzeText,inspectJson,calculateStatistics,execute});
})(globalThis);
