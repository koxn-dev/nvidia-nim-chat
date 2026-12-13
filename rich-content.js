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
    const titleNode=document.getElementById('canvasPanelTitle'),typeNode=document.getElementById('canvasTypeSelect');
    const closeButton=document.getElementById('canvasClose'),saveButton=document.getElementById('canvasSave');
    const previewTab=document.getElementById('canvasPreviewTab'),codeTab=document.getElementById('canvasCodeTab');
    const splitTab=document.getElementById('canvasSplitTab'),draftSelect=document.getElementById('canvasDraftSelect');
    const openFileButton=document.getElementById('canvasOpenFileButton'),openFileInput=document.getElementById('canvasOpenInput');
    const newCanvasButton=document.getElementById('canvasNewButton'),createNewCanvasButton=document.getElementById('canvasCreateNewButton');
    const expandButton=document.getElementById('canvasExpand'),copyButton=document.getElementById('canvasCopy');
    const askAIButton=document.getElementById('canvasAskAI'),footnote=document.querySelector('.canvas-panel-footnote');
    const DRAFT_INDEX_KEY='nim-studio.v4.canvasDrafts',LEGACY_DRAFT_KEY='nim-studio.v3.canvasDraft';
    const MAX_DRAFTS=30;
    let autosaveTimer=null,previewTimer=null,persistInFlight=null,currentTab='preview';
    function setFootnote(value){if(footnote)footnote.textContent=String(value||'');}
    function clearAutosaveTimer(){if(autosaveTimer){clearTimeout(autosaveTimer);autosaveTimer=null;}}
    function clearPreviewTimer(){if(previewTimer){clearTimeout(previewTimer);previewTimer=null;}}
    function draftIndex(){
      try{
        const value=JSON.parse(localStorage.getItem(DRAFT_INDEX_KEY)||'null');
        if(Array.isArray(value))return value.filter(item=>item&&typeof item.id==='string'&&typeof item.blobId==='string');
      }catch(_){}
      try{
        const legacy=JSON.parse(localStorage.getItem(LEGACY_DRAFT_KEY)||'null');
        if(legacy&&legacy.blobId)return [{id:'canvas-draft-'+legacy.blobId,blobId:String(legacy.blobId),title:String(legacy.title||'Canvas'),type:String(legacy.type||'html'),updatedAt:Number(legacy.updatedAt)||0}];
      }catch(_){}
      return [];
    }
    function writeDraftIndex(items){
      try{localStorage.setItem(DRAFT_INDEX_KEY,JSON.stringify(items));return true;}
      catch(_){throw new Error('下書き一覧を保存できません。ブラウザのローカル保存容量を確認してください');}
    }
    function refreshDraftSelect(){
      if(!draftSelect)return;
      const items=draftIndex().sort((a,b)=>(Number(b.updatedAt)||0)-(Number(a.updatedAt)||0));
      draftSelect.replaceChildren();
      const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='下書きを開く';draftSelect.append(placeholder);
      items.forEach(item=>{
        const option=document.createElement('option');option.value=item.id;
        const stamp=Number(item.updatedAt)?new Date(item.updatedAt).toLocaleDateString('ja-JP',{month:'numeric',day:'numeric'}):'';
        option.textContent=(item.title||'名称未設定')+(stamp?' · '+stamp:'');
        draftSelect.append(option);
      });
      draftSelect.hidden=items.length===0;
      draftSelect.value='';
      draftSelect.title=items.length?'保存済みCanvasを切り替え':'保存済みCanvasはありません';
    }
    function setExpanded(expanded){
      const shell=document.getElementById('appShell');if(shell)shell.classList.toggle('canvas-expanded',!!expanded);
      if(expandButton){expandButton.setAttribute('aria-pressed',String(!!expanded));expandButton.title=expanded?'通常表示に戻す':'Canvasを画面いっぱいに拡大';expandButton.setAttribute('aria-label',expandButton.title);}
    }
    function setTab(tab){
      currentTab=['preview','code','split'].includes(tab)?tab:'preview';
      const showPreview=currentTab!=='code',showEditor=currentTab!=='preview',isSplit=currentTab==='split';
      previewTab.setAttribute('aria-selected',String(currentTab==='preview'));
      codeTab.setAttribute('aria-selected',String(currentTab==='code'));
      if(splitTab)splitTab.setAttribute('aria-selected',String(isSplit));
      previewView.hidden=!showPreview;editorView.hidden=!showEditor;
      const shell=document.getElementById('appShell');if(shell)shell.classList.toggle('canvas-split',isSplit);
      if(showPreview)renderPreview();
      if(isSplit)setFootnote('分割表示 · 編集内容をプレビューへ反映します');
    }
    function filename(title=canvasState.title,type=canvasState.type){
      let name=String(title||'artifact').trim().replace(/[\\/:*?"<>|]/g,'-').replace(/[\x00-\x1f]/g,'-').replace(/^\.+/,'').slice(0,100)||'artifact';
      const ext=type==='markdown'?'md':type==='html'?'html':'txt';
      if(!/\\.[a-z0-9]{1,10}$/i.test(name))name+='.'+ext;
      return name;
    }
    function mimeFor(type){
      return type==='html'?'text/html;charset=utf-8':type==='markdown'?'text/markdown;charset=utf-8':'text/plain;charset=utf-8';
    }
    function renderPreview(){
      if(!preview)return;
      preview.replaceChildren();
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
      if(shell)shell.classList.add('canvas-open');
      panel.removeAttribute('inert');panel.classList.add('is-open');panel.setAttribute('aria-hidden','false');
    }
    function updateEditorHeader(){
      titleNode.value=canvasState.title;
      if(typeNode)typeNode.value=canvasState.type;
    }
    function snapshot(){
      return {source:canvasState.source,title:canvasState.title,type:canvasState.type,key:canvasState.key,savedBlobId:canvasState.savedBlobId};
    }
    function updateDraftIndex(entry){
      const items=draftIndex().filter(item=>item.id!==entry.id);
      items.unshift(entry);
      const removed=items.splice(MAX_DRAFTS);
      writeDraftIndex(items);
      removed.forEach(item=>{
        if(item.blobId&&!items.some(active=>active.blobId===item.blobId))root.NimFileLab?.remove(item.blobId).catch(()=>{});
      });
      refreshDraftSelect();
      return items;
    }
    async function persistDraft(){
      if(persistInFlight){
        const pending=persistInFlight;
        await pending;
        if(canvasState.dirty)return persistDraft();
        return pending;
      }
      if(!root.NimFileLab||typeof root.NimFileLab.store!=='function')throw new Error('ローカル保存領域を利用できません');
      clearAutosaveTimer();
      if(!canvasState.key)canvasState.key='canvas-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
      const current=snapshot(),key=current.key,previous=current.savedBlobId;
      const blob=new Blob([current.source],{type:mimeFor(current.type)});
      const file=new File([blob],filename(current.title,current.type),{type:blob.type,lastModified:Date.now()});
      const task=(async()=>{
        const next=await root.NimFileLab.store(file);
        const entry={id:key,blobId:next,title:current.title,type:current.type,updatedAt:Date.now()};
        try{updateDraftIndex(entry);}
        catch(error){await root.NimFileLab.remove(next).catch(()=>{});throw error;}
        if(previous&&previous!==next&&!draftIndex().some(item=>item.blobId===previous))root.NimFileLab.remove(previous).catch(()=>{});
        if(canvasState.key===key){
          canvasState.savedBlobId=next;
          if(canvasState.source===current.source&&canvasState.title===current.title&&canvasState.type===current.type){
            canvasState.dirty=false;
            setFootnote('下書き保存済み · '+new Date().toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'}));
          }else{
            canvasState.dirty=true;
            scheduleAutosave();
          }
        }
        return {blob,entry};
      })();
      persistInFlight=task;
      try{return await task;}finally{if(persistInFlight===task)persistInFlight=null;}
    }
    async function save(){
      clearAutosaveTimer();
      let draftSaved=true,lastError=null;
      for(let attempt=0;attempt<3&&canvasState.dirty;attempt++){
        try{await persistDraft();}
        catch(error){draftSaved=false;lastError=error;break;}
      }
      const current=snapshot(),blob=new Blob([current.source],{type:mimeFor(current.type)});
      try{
        const url=URL.createObjectURL(blob),link=document.createElement('a');
        link.href=url;link.download=filename(current.title,current.type);link.hidden=true;
        document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
        setFootnote(draftSaved?'ファイルをダウンロードしました · 下書き保存済み':'ファイルをダウンロードしました · 下書き保存失敗: '+String(lastError&&lastError.message||'保存領域を利用できません'));
      }catch(error){setFootnote('ダウンロードできませんでした: '+String(error.message||error));}
    }
    function scheduleAutosave(){
      clearAutosaveTimer();
      autosaveTimer=setTimeout(()=>{
        autosaveTimer=null;
        persistDraft().catch(error=>setFootnote('自動保存エラー: '+String(error.message||error)));
      },700);
    }
    function queueLivePreview(){
      if(currentTab!=='split')return;
      clearPreviewTimer();
      previewTimer=setTimeout(()=>{previewTimer=null;renderPreview();},220);
    }
    async function loadCanvas(data,key){
      const nextKey=String(key||'canvas-'+Date.now());
      const nextType=['html','markdown','code'].includes(data.type)?data.type:'code';
      const nextTitle=String(data.title||'Untitled').slice(0,100);
      const nextSource=String(data.content??'');
      if(canvasState.key===nextKey){
        if(canvasState.dirty&&canvasState.source!==nextSource){showPanel();setFootnote('手元で編集中の内容を保護しました。AIの新しい版は上書きしていません');return false;}
        if(!canvasState.dirty&&(canvasState.source!==nextSource||canvasState.title!==nextTitle||canvasState.type!==nextType)){
          canvasState.type=nextType;canvasState.title=nextTitle;canvasState.source=nextSource;
          canvasState.savedBlobId=String(data.savedBlobId||canvasState.savedBlobId||'');updateEditorHeader();editor.value=canvasState.source;
          setTab(nextType==='code'?'code':'preview');
        }
        showPanel();return true;
      }
      if(canvasState.dirty){
        if(!confirm('現在のCanvasに未保存の変更があります。下書きへ保存してから切り替えますか？'))return false;
        try{await persistDraft();}
        catch(error){setFootnote('切り替えを中止しました。先に保存してください: '+String(error.message||error));return false;}
        if(canvasState.dirty){setFootnote('編集中の内容が残っているため切り替えを中止しました');return false;}
      }
      clearAutosaveTimer();clearPreviewTimer();
      canvasState.key=nextKey;canvasState.type=nextType;canvasState.title=nextTitle;canvasState.source=nextSource;
      canvasState.dirty=false;canvasState.savedBlobId=String(data.savedBlobId||'');
      updateEditorHeader();editor.value=canvasState.source;
      setTab(nextType==='code'?'code':'preview');showPanel();
      setFootnote(canvasState.savedBlobId?'下書きを開きました':'新しいCanvas · 編集内容は自動保存されます');
      return true;
    }
    function markEdited(message){
      canvasState.dirty=true;
      if(footnote)setFootnote(message||'変更を検出 · 自動保存中');
      scheduleAutosave();queueLivePreview();
    }
    function setType(type){
      const next=['html','markdown','code'].includes(type)?type:'code';
      if(next===canvasState.type)return;
      const newExtension=next==='markdown'?'md':next==='html'?'html':'txt';
      if(/\.(?:html?|md|markdown|txt|js|mjs|ts|css|json|py|svg|xml|csv|ya?ml)$/i.test(canvasState.title))
        canvasState.title=canvasState.title.replace(/\.[a-z0-9]+$/i,'.'+newExtension);
      else if(!/\.[a-z0-9]{1,10}$/i.test(canvasState.title))canvasState.title+='.'+newExtension;
      canvasState.type=next;updateEditorHeader();markEdited('形式を変更しました · 自動保存中');
      if(currentTab==='preview'||currentTab==='split')renderPreview();
    }
    function updateCanvas(data){
      const nextType=['html','markdown','code'].includes(data.type)?data.type:canvasState.type||'code';
      const nextTitle=String(data.title||canvasState.title||'AI編集Canvas').slice(0,100);
      const nextSource=String(data.content??'');
      if(!canvasState.key){
        loadCanvas({type:nextType,title:nextTitle,content:nextSource},'canvas-agent-'+Date.now());
        return getCanvasSnapshot();
      }
      canvasState.type=nextType;canvasState.title=nextTitle;canvasState.source=nextSource;
      updateEditorHeader();editor.value=canvasState.source;
      setTab(nextType==='code'?'code':'preview');showPanel();
      markEdited('AIがCanvasを更新しました · 自動保存中');
      return getCanvasSnapshot();
    }
    function getCanvasSnapshot(){
      return {open:canvasState.open,key:canvasState.key,type:canvasState.type,title:canvasState.title,content:canvasState.source,dirty:canvasState.dirty,savedBlobId:canvasState.savedBlobId,view:currentTab};
    }
    function blankHtml(){
      return ['<!doctype html>','<html lang="ja">','<head>','  <meta charset="utf-8">','  <meta name="viewport" content="width=device-width, initial-scale=1">','  <title>新しいCanvas</title>','  <style>body{font-family:system-ui,sans-serif;padding:2rem;line-height:1.6}</style>','</head>','<body>','  <main>','    <h1>新しいCanvas</h1>','    <p>ここから編集を始めましょう。</p>','  </main>','</body>','</html>'].join('\n');
    }
    async function loadSavedDraft(id){
      const item=draftIndex().find(entry=>entry.id===id);
      if(!item)return;
      try{
        const blob=await root.NimFileLab.get(item.blobId);
        if(!blob)throw new Error('保存データが見つかりません');
        await loadCanvas({type:item.type,title:item.title,content:await blob.text(),savedBlobId:item.blobId},item.id);
      }catch(error){setFootnote('下書きを開けませんでした: '+String(error.message||error));}
    }
    async function restoreDraft(){
      const items=draftIndex().sort((a,b)=>(Number(b.updatedAt)||0)-(Number(a.updatedAt)||0));
      for(const item of items){
        try{
          const blob=await root.NimFileLab?.get(item.blobId);
          if(!blob)continue;
          const opened=await loadCanvas({type:item.type,title:item.title,content:await blob.text(),savedBlobId:item.blobId},item.id);
          if(opened)return true;
        }catch(_){}
      }
      return false;
    }
    function newCanvas(){
      return loadCanvas({type:'html',title:'新しいCanvas.html',content:blankHtml()},'canvas-new-'+Date.now());
    }
    async function openWorkspace(){
      if(canvasState.key){showPanel();return true;}
      if(await restoreDraft())return true;
      await newCanvas();return true;
    }
    async function openLocalFile(file){
      if(!file)return false;
      if(file.size>2*1024*1024){setFootnote('Canvasで開けるテキストファイルは2 MiB以下です');return false;}
      const ext=(file.name.split('.').pop()||'').toLowerCase();
      const type=['html','htm'].includes(ext)?'html':(['md','markdown'].includes(ext)?'markdown':'code');
      if(!['html','htm','md','markdown','txt','js','mjs','ts','css','json','py','svg','xml','csv','yaml','yml'].includes(ext)){setFootnote('この形式はCanvasで直接編集できません');return false;}
      const content=(await file.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
      return loadCanvas({type,title:file.name,content},'canvas-file-'+Date.now()+'-'+Math.random().toString(36).slice(2,7));
    }
    updateEditorHeader();
    titleNode.addEventListener('input',()=>{
      canvasState.title=titleNode.value;markEdited('名前を変更しました · 自動保存中');
    });
    titleNode.addEventListener('blur',()=>{
      if(!titleNode.value.trim()){titleNode.value='Untitled artifact';canvasState.title=titleNode.value;markEdited();}
    });
    if(typeNode)typeNode.addEventListener('change',()=>setType(typeNode.value));
    editor.addEventListener('input',()=>{
      canvasState.source=editor.value;markEdited('変更を検出 · 自動保存中');
    });
    editor.addEventListener('keydown',event=>{
      if(event.key==='Tab'){
        event.preventDefault();
        const start=editor.selectionStart,end=editor.selectionEnd;
        if(event.shiftKey){
          const lineStart=editor.value.lastIndexOf('\n',Math.max(0,start-1))+1;
          if(editor.value.slice(lineStart,lineStart+2)==='  '){
            editor.setRangeText('',lineStart,lineStart+2,'end');
            editor.dispatchEvent(new Event('input',{bubbles:true}));
            editor.setSelectionRange(Math.max(lineStart,start-2),Math.max(lineStart,start-2));
          }
        }else{
          editor.setRangeText('  ',start,end,'end');editor.dispatchEvent(new Event('input',{bubbles:true}));
        }
      }else if(event.key==='Enter'&&!event.shiftKey){
        const start=editor.selectionStart,end=editor.selectionEnd;
        const line=editor.value.slice(0,start).split('\n').pop()||'';
        const indent=(line.match(/^\s*/)||[''])[0],extra=canvasState.type==='code'&&/[{[(]\s*$/.test(line)?'  ':'';
        if(indent||extra){event.preventDefault();editor.setRangeText('\n'+indent+extra,start,end,'end');editor.dispatchEvent(new Event('input',{bubbles:true}));}
      }else if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){
        event.preventDefault();setTab(currentTab==='preview'?'code':'preview');
      }
    });
    if(askAIButton)askAIButton.addEventListener('click',()=>{
      const prompt=document.getElementById('prompt');if(!prompt)return;
      const instruction='Canvas「'+canvasState.title+'」（形式: '+canvasState.type+'）を読み取り、次の指示に沿って作業してください。既存内容を保ったまま必要箇所だけ編集し、完成した内容はupdate_canvasでCanvasへ反映してください。必要に応じて検索・計算・Python・添付ファイル分析も使ってください。';
      const current=prompt.value.trim();
      prompt.value=(current?current+'\n\n':'')+instruction+'\n';
      prompt.dispatchEvent(new Event('input',{bubbles:true}));
      if(closeButton)closeButton.click();
      prompt.focus();prompt.setSelectionRange(prompt.value.length,prompt.value.length);
    });
    previewTab.addEventListener('click',()=>setTab('preview'));
    codeTab.addEventListener('click',()=>setTab('code'));
    if(splitTab)splitTab.addEventListener('click',()=>setTab('split'));
    if(expandButton)expandButton.addEventListener('click',()=>setExpanded(!document.getElementById('appShell').classList.contains('canvas-expanded')));
    if(copyButton)copyButton.addEventListener('click',async()=>{
      try{
        if(navigator.clipboard&&navigator.clipboard.writeText)await navigator.clipboard.writeText(canvasState.source);
        else{editor.focus();editor.select();if(!document.execCommand('copy'))throw new Error('コピーできません');}
        copyButton.title='コードをコピーしました';copyButton.setAttribute('aria-label','コードをコピーしました');
        setFootnote('ソースをクリップボードへコピーしました');
      }catch(_){copyButton.title='コピーできませんでした';copyButton.setAttribute('aria-label','コピーできませんでした');setFootnote('コピーできませんでした');}
    });
    closeButton.addEventListener('click',async()=>{
      if(canvasState.dirty){
        setFootnote('変更を保存しています…');
        try{await persistDraft();}
        catch(error){setFootnote('保存できないためCanvasを開いたままにします: '+String(error.message||error));return;}
        if(canvasState.dirty){setFootnote('編集中の変更が残っているためCanvasを開いたままにします');return;}
      }
      clearAutosaveTimer();clearPreviewTimer();
      canvasState.open=false;const shell=document.getElementById('appShell');
      if(shell){shell.classList.remove('canvas-open');shell.classList.remove('canvas-expanded');shell.classList.remove('canvas-split');}
      setExpanded(false);panel.setAttribute('inert','');panel.classList.remove('is-open');panel.setAttribute('aria-hidden','true');
    });
    function flushAutosave(){
      clearAutosaveTimer();
      if(canvasState.dirty)persistDraft().catch(error=>setFootnote('自動保存エラー: '+String(error.message||error)));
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
    if(openFileButton&&openFileInput){
      openFileButton.addEventListener('click',()=>openFileInput.click());
      openFileInput.addEventListener('change',()=>{
        const file=openFileInput.files&&openFileInput.files[0];
        openLocalFile(file).catch(error=>setFootnote('ファイルを開けませんでした: '+String(error.message||error)));
        openFileInput.value='';
      });
    }
    if(draftSelect)draftSelect.addEventListener('change',()=>{
      const id=draftSelect.value;draftSelect.value='';if(id)loadSavedDraft(id);
    });
    if(newCanvasButton)newCanvasButton.addEventListener('click',()=>openWorkspace());
    if(createNewCanvasButton)createNewCanvasButton.addEventListener('click',()=>newCanvas());
    refreshDraftSelect();
    panel._loadCanvas=loadCanvas;panel._showCanvas=showPanel;panel._renderPreview=renderPreview;
    panel._setCanvasTab=setTab;panel._updateCanvas=updateCanvas;panel._getCanvasSnapshot=getCanvasSnapshot;panel._newCanvas=newCanvas;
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
    if(!canvasState.dirty&&canvasState.source!==String(data.content??''))return panel._loadCanvas(data,key);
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
      const reusedNode=!!node;
      if(!node){
        if(segment.kind==='widget')node=createWidget(segment);
        else node=createCanvasCard(segment,key);
      }
      if(segment.kind==='canvas'){
        if(!reusedNode&&canvasState.key!==key)openCanvas(segment,key,false);
        else if(canvasState.key===key&&!canvasState.dirty&&canvasState.source!==segment.content)openCanvas(segment,key,false);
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