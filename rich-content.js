(function(root){
  'use strict';
  const FRAME_SANDBOX='allow-scripts';
  const TICK=String.fromCharCode(96);
  const SVG={
    widget:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M8 9h8M8 13h4M8 16h8"/></svg>',
    canvas:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4.5h16v15H4z"/><path d="M8 8h8M8 12h5M8 16h8"/></svg>',
    save:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>',
    open:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></svg>',
    pending:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7v5l3 2"/></svg>'
  };
  function findTagEnd(source,start){
    let quote='';
    for(let i=start;i<source.length;i++){
      const ch=source[i];
      if(quote){if(ch===quote)quote='';continue;}
      if(ch==='"'||ch==="'"){quote=ch;continue;}
      if(ch==='>')return i;
    }
    return -1;
  }
  function findDirective(source){
    let index=0, fenceChar='', fenceSize=0, inlineTicks=0;
    while(index<source.length){
      const lineStart=index===0||source[index-1]==='\n';
      if(lineStart){
        const foundLineEnd=source.indexOf('\n',index);
        const lineEnd=foundLineEnd<0?source.length:foundLineEnd;
        const line=source.slice(index,lineEnd);
        if(fenceChar){
          let start=0;while(start<3&&line[start]===' ')start++;
          let count=0;while(line[start+count]===fenceChar)count++;
          if(start<=3&&count>=fenceSize&&line.slice(start+count).trim()==='')fenceChar='';
          index=lineEnd+1;continue;
        }
        let start=0;while(start<3&&line[start]===' ')start++;
        const marker=line[start];
        let count=0;if(start<line.length&&(marker==='~'||marker===TICK))while(line[start+count]===marker)count++;
        if(start<=3&&count>=3&&(marker==='~'||marker===TICK)){
          fenceChar=marker;fenceSize=count;index=lineEnd+1;continue;
        }
      }
      if(source.charCodeAt(index)===96){
        let count=1;while(source.charCodeAt(index+count)===96)count++;
        if(!inlineTicks)inlineTicks=count;
        else if(inlineTicks===count)inlineTicks=0;
        index+=count;continue;
      }
      if(!inlineTicks&&source[index]==='<'&&source[index-1]!=='\\'){
        const match=source.slice(index).match(/^<kotoha-(widget|canvas)\b/i);
        if(match)return {index,type:match[1].toLowerCase(),end:findTagEnd(source,index),partial:findTagEnd(source,index)<0};
      }
      index++;
    }
    return null;
  }
  function parseAttributes(source){
    const result={};
    const pattern=/([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g;
    let match;while((match=pattern.exec(source)))result[match[1].toLowerCase()]=match[2]!==undefined?match[2]:(match[3]!==undefined?match[3]:match[4]);
    return result;
  }
  function parseBlocks(value,options){
    const source=String(value==null?'':value),streaming=!!(options&&options.streaming),segments=[];
    let cursor=0,blockIndex=0;
    while(cursor<source.length){
      const next=findDirective(source.slice(cursor));if(!next)break;
      const absolute=cursor+next.index;
      if(absolute>cursor)segments.push({kind:'markdown',content:source.slice(cursor,absolute)});
      if(next.partial){
        if(streaming){
          const partialTag=source.slice(absolute),titleMatch=partialTag.match(/\btitle\s*=\s*(?:"([^"]*)"?|'([^']*)'?)/i);
          segments.push({kind:'pending',type:next.type,title:(titleMatch&&(titleMatch[1]||titleMatch[2]))||''});
          cursor=source.length;break;
        }
        segments.push({kind:'markdown',content:source.slice(absolute)});cursor=source.length;break;
      }
      const tag=source.slice(absolute,next.end+1);
      const attrs=parseAttributes(tag.slice(('<kotoha-'+next.type).length,-1));
      const closePattern=new RegExp('</kotoha-'+next.type+'\\s*>','ig');closePattern.lastIndex=next.end+1;
      const close=closePattern.exec(source);
      if(!close){
        if(streaming){segments.push({kind:'pending',type:next.type,title:String(attrs.title||'')});cursor=source.length;break;}
        segments.push({kind:'markdown',content:source.slice(absolute)});cursor=source.length;break;
      }
      const content=source.slice(next.end+1,close.index);
      const title=String(attrs.title||'').trim().slice(0,140)||(next.type==='widget'?'Interactive widget':'Untitled artifact');
      if(next.type==='canvas'){
        const type=['html','markdown','code'].includes(String(attrs.type||'').toLowerCase())?String(attrs.type).toLowerCase():'code';
        segments.push({kind:'canvas',type,title,content,index:blockIndex++});
      }else segments.push({kind:'widget',title,content,index:blockIndex++});
      cursor=close.index+close[0].length;
    }
    if(cursor<source.length)segments.push({kind:'markdown',content:source.slice(cursor)});
    if(!segments.length&&source)segments.push({kind:'markdown',content:source});
    return segments;
  }
  function escapeHtml(value){return String(value).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));}
  function buildSrcdoc(content,token){
    const csp="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'";
    const styles='<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><style>:root{color-scheme:dark;background:#18181b;color:#f4f4f5;font:14px/1.55 Inter,ui-sans-serif,system-ui,sans-serif}*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#18181b;color:#f4f4f5}body{padding:16px;overflow-wrap:anywhere}button,input,select,textarea{font:inherit}button{cursor:pointer}a{color:#b7d394}pre{max-width:100%;overflow:auto}svg,canvas{max-width:100%}img{max-width:100%;height:auto}</style>';
    const script='(function(){var token='+JSON.stringify(String(token||''))+';function send(){var d=document.documentElement,b=document.body;var h=Math.max(d?d.scrollHeight:0,b?b.scrollHeight:0,d?d.offsetHeight:0);parent.postMessage({type:"kotoha:frame-resize",token:token,height:Math.min(4000,Math.max(120,h+4))},"*");}if("ResizeObserver" in window){var observer=new ResizeObserver(send);observer.observe(document.documentElement);if(document.body)observer.observe(document.body);}window.addEventListener("load",send);window.addEventListener("resize",send);document.addEventListener("input",function(){requestAnimationFrame(send);},true);document.addEventListener("click",function(){setTimeout(send,50);},true);send();setTimeout(send,80);setTimeout(send,300);})();';
    const scriptTag='<scr'+'ipt>'+script+'</scr'+'ipt>';
    const source=String(content||'');
    if(/<html(?:\s|>)/i.test(source)){
      let documentSource=source;
      if(/<head(?:\s|>)/i.test(documentSource))documentSource=documentSource.replace(/<head(?:\s[^>]*)?>/i,match=>match+styles);
      else documentSource=documentSource.replace(/<html(?:\s[^>]*)?>/i,match=>match+'<head>'+styles+'</head>');
      if(/<\/body\s*>/i.test(documentSource))documentSource=documentSource.replace(/<\/body\s*>/i,scriptTag+'</body>');
      else if(/<\/html\s*>/i.test(documentSource))documentSource=documentSource.replace(/<\/html\s*>/i,scriptTag+'</html>');
      else documentSource+=scriptTag;
      return documentSource;
    }
    return '<!doctype html><html lang="ja"><head>'+styles+'</head><body>'+source+scriptTag+'</body></html>';
  }
  let frameSequence=0;const frames=new Map(),messageIds=new WeakMap();let messageSequence=0;
  const canvasState={key:'',type:'code',title:'',source:'',open:false,dirty:false,savedBlobId:''};let canvasPanelInitialized=false;
  function pruneFrames(){frames.forEach((frame,token)=>{if(!frame.isConnected)frames.delete(token);});}
  if(typeof root.addEventListener==='function')root.addEventListener('message',event=>{
    const data=event.data;if(!data||data.type!=='kotoha:frame-resize'||typeof data.token!=='string')return;
    const frame=frames.get(data.token);if(!frame||event.source!==frame.contentWindow||!frame.isConnected)return;
    frame.style.height=Math.max(120,Math.min(4000,Number(data.height)||240))+'px';
  });
  function createFrame(content,title,kind){
    pruneFrames();const frame=document.createElement('iframe');
    const token='kf-'+(++frameSequence)+'-'+Math.random().toString(36).slice(2,12);frames.set(token,frame);
    frame.className='kotoha-sandbox-frame';frame.title=title||kind||'Kotoha preview';
    frame.setAttribute('sandbox',FRAME_SANDBOX);frame.setAttribute('loading','lazy');
    frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('data-kotoha-rich-frame','');
    frame._kotohaPendingSrcdoc=buildSrcdoc(content,token);return frame;
  }
  function appendFrame(container,content,title,kind){
    const frame=createFrame(content,title,kind);container.append(frame);
    frame.srcdoc=frame._kotohaPendingSrcdoc;delete frame._kotohaPendingSrcdoc;return frame;
  }
  function createPending(segment){
    const node=document.createElement('div');node.className='kotoha-rich-pending';
    const icon=document.createElement('span');icon.className='kotoha-rich-pending-icon';icon.innerHTML=SVG.pending;
    const text=document.createElement('span');text.textContent=(segment.type==='canvas'?'Canvas':'ウィジェット')+'を生成中...';
    node.append(icon,text);node.setAttribute('role','status');return node;
  }
  function createWidget(segment){
    const card=document.createElement('section');card.className='kotoha-rich-card kotoha-widget-card';
    const header=document.createElement('header');header.className='kotoha-rich-card-header';
    const mark=document.createElement('span');mark.className='kotoha-rich-card-icon';mark.innerHTML=SVG.widget;
    const title=document.createElement('strong');title.textContent=segment.title;
    const kind=document.createElement('span');kind.className='kotoha-rich-kind';kind.textContent='INTERACTIVE';
    header.append(mark,title,kind);
    const stage=document.createElement('div');stage.className='kotoha-widget-stage';
    appendFrame(stage,segment.content,segment.title,'Interactive widget');card.append(header,stage);return card;
  }
  function ensureCanvasPanel(){
    if(canvasPanelInitialized)return;
    const panel=document.getElementById('canvasPanel');if(!panel)return;
    canvasPanelInitialized=true;
    const editor=document.getElementById('canvasEditor'),preview=document.getElementById('canvasPreview');
    const editorView=document.getElementById('canvasEditorView'),previewView=document.getElementById('canvasPreviewView');
    const titleNode=document.getElementById('canvasPanelTitle'),closeButton=document.getElementById('canvasClose');
    const saveButton=document.getElementById('canvasSave'),previewTab=document.getElementById('canvasPreviewTab');
    const openFileButton=document.getElementById('canvasOpenFileButton'),openFileInput=document.getElementById('canvasOpenInput');
    const newCanvasButton=document.getElementById('canvasNewButton');
    const createNewCanvasButton=document.getElementById('canvasCreateNewButton');
    let autosaveTimer=null,persistInFlight=null;
    const codeTab=document.getElementById('canvasCodeTab'),expandButton=document.getElementById('canvasExpand'),copyButton=document.getElementById('canvasCopy');
    const footnote=document.querySelector('.canvas-panel-footnote');
    function setExpanded(expanded){
      const shell=document.getElementById('appShell');if(shell)shell.classList.toggle('canvas-expanded',!!expanded);
      if(expandButton){expandButton.setAttribute('aria-pressed',String(!!expanded));expandButton.title=expanded?'通常表示に戻す':'Canvasを画面いっぱいに拡大';expandButton.setAttribute('aria-label',expandButton.title);}
    }
    function setTab(tab){
      const showPreview=tab==='preview';previewTab.setAttribute('aria-selected',showPreview?'true':'false');
      codeTab.setAttribute('aria-selected',showPreview?'false':'true');previewView.hidden=!showPreview;editorView.hidden=showPreview;
      if(showPreview)renderPreview();
    }
    function filename(title=canvasState.title,type=canvasState.type){
      let name=String(title||'artifact').trim().replace(/[\\/:*?"<>|\\u0000-\\u001f]/g,'-').replace(/^\.+/,'').slice(0,100)||'artifact';
      const ext=type==='markdown'?'md':type==='html'?'html':'txt';
      if(!/\.[a-z0-9]{1,10}$/i.test(name))name+='.'+ext;return name;
    }
    function renderPreview(){
      if(!preview)return;preview.replaceChildren();
      if(canvasState.type==='html')appendFrame(preview,canvasState.source,canvasState.title,'HTML preview');
      else if(canvasState.type==='markdown'){
        const rendered=document.createElement('article');rendered.className='canvas-markdown-render';
        rendered.innerHTML=root.NimMarkdown?root.NimMarkdown.renderMarkdown(canvasState.source):'<pre>'+escapeHtml(canvasState.source)+'</pre>';
        preview.append(rendered);
        if(typeof root.renderMathInElement==='function')try{root.renderMathInElement(rendered,{delimiters:[{left:'$$',right:'$$',display:true},{left:'\\(',right:'\\)',display:false},{left:'$',right:'$',display:false}],throwOnError:false});}catch(_){}
      }else{
        const pre=document.createElement('pre');pre.className='canvas-code-preview';
        const code=document.createElement('code');code.textContent=canvasState.source;pre.append(code);preview.append(pre);
      }
    }
    function showPanel(){
      canvasState.open=true;const shell=document.getElementById('appShell');
      if(shell)shell.classList.add('canvas-open');panel.removeAttribute('inert');panel.classList.add('is-open');panel.setAttribute('aria-hidden','false');
    }
    async function persistDraft(){
      if(persistInFlight)return persistInFlight;
      if(!root.NimFileLab||typeof root.NimFileLab.store!=='function')throw new Error('ローカル保存領域を利用できません');
      const snapshot={source:canvasState.source,title:canvasState.title,type:canvasState.type};
      const blob=new Blob([snapshot.source],{type:snapshot.type==='html'?'text/html;charset=utf-8':snapshot.type==='markdown'?'text/markdown;charset=utf-8':'text/plain;charset=utf-8'});
      const file=new File([blob],filename(snapshot.title,snapshot.type),{type:blob.type,lastModified:Date.now()});
      const previous=canvasState.savedBlobId;
      const task=(async()=>{
        const next=await root.NimFileLab.store(file);
        canvasState.savedBlobId=next;
        try{localStorage.setItem('nim-studio.v3.canvasDraft',JSON.stringify({blobId:next,title:snapshot.title,type:snapshot.type,updatedAt:Date.now()}));}catch(_){}
        if(previous&&previous!==next)root.NimFileLab.remove(previous).catch(()=>{});
        if(canvasState.source===snapshot.source&&canvasState.title===snapshot.title&&canvasState.type===snapshot.type){
          canvasState.dirty=false;
          if(footnote)footnote.textContent='下書き保存済み · '+new Date().toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'});
        }else{
          canvasState.dirty=true;scheduleAutosave();
        }
        return blob;
      })();
      persistInFlight=task;
      try{return await task;}finally{if(persistInFlight===task)persistInFlight=null;}
    }
    async function save(){
      try{
        const snapshot={source:canvasState.source,title:canvasState.title,type:canvasState.type};
        const mime=snapshot.type==='html'?'text/html;charset=utf-8':snapshot.type==='markdown'?'text/markdown;charset=utf-8':'text/plain;charset=utf-8';
        const blob=new Blob([snapshot.source],{type:mime});
        if(autosaveTimer){clearTimeout(autosaveTimer);autosaveTimer=null;}
        if(canvasState.dirty||!canvasState.savedBlobId)await persistDraft();
        if(canvasState.dirty){
          if(autosaveTimer){clearTimeout(autosaveTimer);autosaveTimer=null;}
          await persistDraft();
        }
        const url=URL.createObjectURL(blob),link=document.createElement('a');
        link.href=url;link.download=filename(snapshot.title,snapshot.type);link.hidden=true;document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
        if(footnote)footnote.textContent='ファイルをダウンロードしました · 下書き保存済み';
      }catch(error){if(footnote)footnote.textContent='保存できませんでした: '+String(error.message||error);}
    }
    function scheduleAutosave(){
      if(autosaveTimer)clearTimeout(autosaveTimer);
      autosaveTimer=setTimeout(()=>{autosaveTimer=null;persistDraft().catch(error=>{if(footnote)footnote.textContent='自動保存エラー: '+String(error.message||error);});},900);
    }
    function loadCanvas(data,key){
      if(canvasState.dirty&&canvasState.key!==key&&!confirm('現在のCanvasには未保存の変更があります。切り替えてもよいですか？'))return false;
      if(autosaveTimer)clearTimeout(autosaveTimer);autosaveTimer=null;
      canvasState.key=key;canvasState.type=data.type||'code';canvasState.title=data.title||'Untitled';canvasState.source=String(data.content??'');canvasState.dirty=false;canvasState.savedBlobId=String(data.savedBlobId||'');
      titleNode.value=canvasState.title;editor.value=canvasState.source;setTab('preview');showPanel();
      if(footnote)footnote.textContent=canvasState.savedBlobId?'ローカル下書きを復元しました':'新しいCanvas · 編集内容は自動保存されます';
      return true;
    }
    function updateCanvas(data){
      if(!canvasState.key){loadCanvas(data,'canvas-agent-'+Date.now());return getCanvasSnapshot();}
      canvasState.type=data.type||canvasState.type;canvasState.title=data.title||canvasState.title;canvasState.source=String(data.content??'');canvasState.dirty=true;
      titleNode.value=canvasState.title;editor.value=canvasState.source;setTab('preview');showPanel();
      if(footnote)footnote.textContent='AIがCanvasを更新しました · 自動保存中';scheduleAutosave();
      return getCanvasSnapshot();
    }
    function getCanvasSnapshot(){return {open:canvasState.open,key:canvasState.key,type:canvasState.type,title:canvasState.title,content:canvasState.source,dirty:canvasState.dirty,savedBlobId:canvasState.savedBlobId};}
    function blankHtml(){return ['<!doctype html>','<html lang="ja">','<head>','  <meta charset="utf-8">','  <meta name="viewport" content="width=device-width, initial-scale=1">','  <title>新しいCanvas</title>','  <style>body{font-family:system-ui,sans-serif;padding:2rem;line-height:1.6}</style>','</head>','<body>','  <h1>Hello, Canvas!</h1>','  <p>ここから編集を始めましょう。</p>','</body>','</html>'].join('\n');}
    async function restoreDraft(){
      let draft=null;try{draft=JSON.parse(localStorage.getItem('nim-studio.v3.canvasDraft')||'null');}catch(_){}
      if(!draft||!draft.blobId||!root.NimFileLab)return false;
      try{
        const blob=await root.NimFileLab.get(draft.blobId);
        if(!blob)return false;
        const content=await blob.text();
        return loadCanvas({type:draft.type||'html',title:draft.title||'Canvas',content,savedBlobId:draft.blobId},'canvas-draft-'+draft.blobId);
      }catch(_){return false;}
    }
    function newCanvas(){
      loadCanvas({type:'html',title:'新しいCanvas.html',content:blankHtml()},'canvas-new-'+Date.now());
    }
    async function openWorkspace(){
      if(canvasState.key){showPanel();return;}
      if(await restoreDraft())return;
      newCanvas();
    }
    async function openLocalFile(file){
      if(!file)return;
      if(file.size>2*1024*1024){if(footnote)footnote.textContent='Canvasで開けるテキストファイルは2 MiB以下です';return;}
      const ext=(file.name.split('.').pop()||'').toLowerCase(),type=['html','htm'].includes(ext)?'html':(['md','markdown'].includes(ext)?'markdown':'code');
      if(!['html','htm','md','markdown','txt','js','mjs','ts','css','json','py','svg','xml','csv','yaml','yml'].includes(ext)){if(footnote)footnote.textContent='この形式はCanvasで直接編集できません';return;}
      const content=await file.text();loadCanvas({type,title:file.name,content},'canvas-file-'+Date.now());
    }
    titleNode.addEventListener('input',()=>{canvasState.title=titleNode.value;canvasState.dirty=true;if(footnote)footnote.textContent='名前を変更 · 自動保存中';scheduleAutosave();});
    titleNode.addEventListener('blur',()=>{if(!titleNode.value.trim()){titleNode.value='Untitled artifact';canvasState.title=titleNode.value;canvasState.dirty=true;scheduleAutosave();}});
    editor.addEventListener('input',()=>{canvasState.source=editor.value;canvasState.dirty=true;if(footnote)footnote.textContent='変更を検出 · 自動保存中';scheduleAutosave();});
    editor.addEventListener('keydown',event=>{
      if(event.key==='Tab'){
        event.preventDefault();const start=editor.selectionStart,end=editor.selectionEnd;
        editor.setRangeText('  ',start,end,'end');editor.dispatchEvent(new Event('input',{bubbles:true}));
      }else if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();setTab('preview');}
    });
    const askAIButton=document.getElementById('canvasAskAI');
    if(askAIButton)askAIButton.addEventListener('click',()=>{
      const prompt=document.getElementById('prompt');if(!prompt)return;
      const instruction='現在のCanvasを読み取り、次の指示に沿って対応してください。必要に応じて検索・計算・Python・添付ファイル分析を組み合わせ、変更が必要ならCanvasへ直接反映してください。';
      const current=prompt.value.trim();
      prompt.value=(current?current+'\n\n':'')+instruction+'\n';
      prompt.dispatchEvent(new Event('input',{bubbles:true}));
      if(closeButton)closeButton.click();
      prompt.focus();prompt.setSelectionRange(prompt.value.length,prompt.value.length);
    });
    previewTab.addEventListener('click',()=>setTab('preview'));codeTab.addEventListener('click',()=>setTab('code'));
    if(expandButton)expandButton.addEventListener('click',()=>setExpanded(!document.getElementById('appShell').classList.contains('canvas-expanded')));
    if(copyButton)copyButton.addEventListener('click',async()=>{
      try{
        if(navigator.clipboard&&navigator.clipboard.writeText)await navigator.clipboard.writeText(canvasState.source);
        else{editor.focus();editor.select();if(!document.execCommand('copy'))throw new Error('コピーできません');}
        copyButton.title='コードをコピーしました';copyButton.setAttribute('aria-label','コードをコピーしました');
      }catch(_){copyButton.title='コピーできませんでした';copyButton.setAttribute('aria-label','コピーできませんでした');}
    });
    closeButton.addEventListener('click',()=>{
      if(canvasState.dirty&&!confirm('Canvasを閉じますか？変更内容は自動保存されます。'))return;
      canvasState.open=false;const shell=document.getElementById('appShell');
      if(shell){shell.classList.remove('canvas-open');shell.classList.remove('canvas-expanded');}setExpanded(false);
      panel.setAttribute('inert','');panel.classList.remove('is-open');panel.setAttribute('aria-hidden','true');
    });
    function flushAutosave(){
      if(autosaveTimer){clearTimeout(autosaveTimer);autosaveTimer=null;}
      if(canvasState.dirty)persistDraft().catch(error=>{if(footnote)footnote.textContent='自動保存エラー: '+String(error.message||error);});
    }
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushAutosave();});
    root.addEventListener('pagehide',flushAutosave);
    document.addEventListener('keydown',event=>{
      if(canvasState.open&&panel.contains(document.activeElement)&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){
        event.preventDefault();save();return;
      }
      if(event.key==='Escape'&&canvasState.open&&!document.getElementById('artifactViewer')?.open){
        if(document.getElementById('appShell')?.classList.contains('canvas-expanded'))setExpanded(false);
        else closeButton.click();
      }
    });
    saveButton.addEventListener('click',save);
    if(openFileButton&&openFileInput){openFileButton.addEventListener('click',()=>openFileInput.click());openFileInput.addEventListener('change',()=>{const file=openFileInput.files&&openFileInput.files[0];openLocalFile(file).catch(error=>{if(footnote)footnote.textContent='ファイルを開けませんでした: '+String(error.message||error);});openFileInput.value='';});}
    if(newCanvasButton)newCanvasButton.addEventListener('click',()=>openWorkspace());
    if(createNewCanvasButton)createNewCanvasButton.addEventListener('click',()=>newCanvas());
    panel._loadCanvas=loadCanvas;panel._showCanvas=showPanel;panel._renderPreview=renderPreview;panel._setCanvasTab=setTab;panel._updateCanvas=updateCanvas;panel._getCanvasSnapshot=getCanvasSnapshot;panel._newCanvas=newCanvas;
  }
  if(typeof document!=='undefined'){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ensureCanvasPanel,{once:true});
    else ensureCanvasPanel();
  }
  function getMessageId(identity){
    if(!identity||typeof identity!=='object')return 'anonymous';
    if(!messageIds.has(identity))messageIds.set(identity,++messageSequence);
    return String(messageIds.get(identity));
  }
  function openCanvas(data,key,force){
    ensureCanvasPanel();const panel=document.getElementById('canvasPanel');
    if(!panel||typeof panel._loadCanvas!=='function')return false;
    if(canvasState.key!==key)return panel._loadCanvas(data,key);
    if(!canvasState.open||force)panel._showCanvas();return true;
  }
  function newCanvas(){ensureCanvasPanel();const panel=document.getElementById('canvasPanel');if(panel&&panel._newCanvas)panel._newCanvas();}
  function getCanvasSnapshot(){ensureCanvasPanel();const panel=document.getElementById('canvasPanel');return panel&&panel._getCanvasSnapshot?panel._getCanvasSnapshot():{open:false,key:'',type:'code',title:'',content:'',dirty:false};}
  function updateCanvas(data){ensureCanvasPanel();const panel=document.getElementById('canvasPanel');if(!panel||!panel._updateCanvas)throw new Error('Canvasを初期化できません');return panel._updateCanvas(data);}
  function createCanvasCard(segment,key){
    const card=document.createElement('section');card.className='kotoha-rich-card kotoha-canvas-card';
    const icon=document.createElement('span');icon.className='kotoha-rich-card-icon';icon.innerHTML=SVG.canvas;
    const title=document.createElement('strong');title.textContent=segment.title;
    const description=document.createElement('span');description.className='kotoha-canvas-description';
    description.textContent=segment.type==='html'?'HTMLプレビュー・編集に対応':segment.type==='markdown'?'Markdown文書を整形表示':'ソースコードを編集';
    const button=document.createElement('button');button.type='button';button.className='kotoha-canvas-open';
    button.innerHTML=SVG.open+'<span>Canvasを開く</span>';button.addEventListener('click',()=>openCanvas(segment,key,true));
    const meta=document.createElement('div');meta.className='kotoha-canvas-card-meta';meta.append(icon,title);
    card.append(meta,description,button);return card;
  }
  function hash(value){
    let h=2166136261;const text=String(value);
    for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}
    return (h>>>0).toString(36);
  }
  function insertInlineArtifacts(rootNode,references,onClick){
    const pending=new Map(references.map(item=>[item.token,item]));
    const walker=document.createTreeWalker(rootNode,4);
    const textNodes=[];while(walker.nextNode())textNodes.push(walker.currentNode);
    textNodes.forEach(textNode=>{
      const parent=textNode.parentElement;
      if(parent&&parent.closest('code,pre,a'))return;
      const value=textNode.nodeValue||'';
      if(!references.some(item=>value.includes(item.token)))return;
      const fragment=document.createDocumentFragment();let cursor=0;
      references.forEach(reference=>{
        const index=value.indexOf(reference.token,cursor);if(index<0)return;
        fragment.append(document.createTextNode(value.slice(cursor,index)));
        const figure=document.createElement('span');figure.className='kotoha-inline-artifact';
        const image=document.createElement('img');image.className='kotoha-inline-artifact-image';
        image.alt=reference.caption||reference.item.filename||'生成画像';image.loading='lazy';image.decoding='async';
        image.title='クリックして拡大表示';image.addEventListener('click',()=>{if(typeof onClick==='function')onClick(reference.item);});
        figure.append(image);
        if(reference.caption){const caption=document.createElement('span');caption.className='kotoha-inline-artifact-caption';caption.textContent=reference.caption;figure.append(caption);}
        fragment.append(figure);cursor=index+reference.token.length;
        Promise.resolve(root.NimFileLab&&root.NimFileLab.get(reference.item.blobId)).then(blob=>{
          if(!blob||!image.isConnected)return;
          const url=URL.createObjectURL(blob);image.dataset.objectUrl=url;image.src=url;
        }).catch(()=>{image.alt+='（画像を読み込めませんでした）';});
      });
      fragment.append(document.createTextNode(value.slice(cursor)));
      textNode.replaceWith(fragment);
    });
  }
  function releaseInlineArtifactUrls(body){
    if(!body||typeof URL==='undefined'||typeof URL.revokeObjectURL!=='function')return;
    body.querySelectorAll('.kotoha-inline-artifact-image[data-object-url]').forEach(image=>{
      try{URL.revokeObjectURL(image.dataset.objectUrl);}catch(_){}
      delete image.dataset.objectUrl;
    });
  }
  function renderInto(body,value,options){
    if(!body||typeof document==='undefined')return;
    const config=options||{},segments=parseBlocks(value,{streaming:!!config.streaming}),previous=new Map();
    body.querySelectorAll('[data-rich-block-key]').forEach(node=>previous.set(node.getAttribute('data-rich-block-key'),node));
    const fragment=document.createDocumentFragment(),identity=getMessageId(config.identity);
    segments.forEach((segment,index)=>{
      if(segment.kind==='markdown'){
        if(!segment.content)return;
        const node=document.createElement('div');node.className='kotoha-rich-text-segment';
        const inlineArtifacts=[];
        const markdown=String(segment.content).replace(/!\[([^\]]*)\]\(artifact:([^)]+)\)/gi,(whole,caption,filename)=>{
          const item=(Array.isArray(config.artifacts)?config.artifacts:[]).find(entry=>entry&&String(entry.filename||'').toLowerCase()===String(filename||'').trim().toLowerCase());
          if(!item)return whole;
          const token='KOTOHAARTIFACTTOKEN'+inlineArtifacts.length+'END';
          inlineArtifacts.push({token,item,caption:String(caption||'').trim()});
          if(typeof config.onArtifactInline==='function')config.onArtifactInline(item);
          return token;
        });
        node.innerHTML=root.NimMarkdown?root.NimMarkdown.renderMarkdown(markdown):'<pre>'+escapeHtml(markdown)+'</pre>';
        if(inlineArtifacts.length)insertInlineArtifacts(node,inlineArtifacts,config.onArtifactClick);
        fragment.append(node);return;
      }
      if(segment.kind==='pending'){fragment.append(createPending(segment));return;}
      const key=segment.kind==='widget'?'widget-'+index+'-'+hash(segment.title+'|'+segment.content):'canvas-'+identity+'-'+segment.index+'-'+hash(segment.title);
      let node=previous.get(key);
      if(!node){
        if(segment.kind==='widget')node=createWidget(segment);
        else{node=createCanvasCard(segment,key);if(canvasState.key!==key)openCanvas(segment,key,false);}
      }
      node.setAttribute('data-rich-block-key',key);previous.delete(key);fragment.append(node);
    });
    releaseInlineArtifactUrls(body);
    body.replaceChildren(fragment);
  }
  root.NimRichContent=Object.freeze({
    parseBlocks,buildSrcdoc,renderInto,openCanvas,newCanvas,getCanvasSnapshot,updateCanvas,frameSandbox:FRAME_SANDBOX,version:'1.2.0'
  });
})(globalThis);