'use strict';
(function(){
 const DB='nim-studio-files',STORE='blobs';
 function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
 async function tx(mode,fn){const db=await openDB();return new Promise((resolve,reject)=>{const t=db.transaction(STORE,mode),s=t.objectStore(STORE);let r;try{r=fn(s);}catch(e){db.close();reject(e);return;}t.oncomplete=()=>{db.close();resolve(r&&r.result!==undefined?r.result:r);};t.onerror=()=>{db.close();reject(t.error);};t.onabort=()=>{db.close();reject(t.error||Error('IndexedDB transaction aborted'));};});}
 const store=file=>{const id='file-'+crypto.randomUUID();return tx('readwrite',s=>s.put(file,id)).then(()=>id);};
 const get=id=>tx('readonly',s=>s.get(id)),remove=id=>tx('readwrite',s=>s.delete(id));
 const TEXT=new Set(['txt','md','markdown','csv','tsv','json','jsonl','xml','yaml','yml','toml','ini','log','js','mjs','cjs','ts','tsx','jsx','html','htm','css','scss','less','py','ipynb','java','c','h','cpp','hpp','cs','go','rs','rb','php','sql','sh','bash','zsh','bat','ps1','diff','patch','svg','tex','rst','properties','env','dockerfile']);
 const ext=f=>(f.name.split('.').pop()||'').toLowerCase();
 async function pdf(file){let x=globalThis.pdfjsLib;if(!x){x=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.mjs');globalThis.pdfjsLib=x;}x.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.mjs';const d=await x.getDocument({data:await file.arrayBuffer()}).promise;if(d.numPages>60)throw Error('PDFは60ページ以下にしてください');const out=[];for(let n=1;n<=d.numPages;n++){const p=await d.getPage(n),c=await p.getTextContent();out.push('[ページ '+n+']\n'+c.items.map(v=>v.str||'').join(' '));}const text=out.join('\n\n');if(!text.trim())throw Error('テキスト抽出できません（スキャンPDFのOCRは未対応）');return text.slice(0,180000);}
 async function docx(file){const m=await import('https://cdn.jsdelivr.net/npm/mammoth@1.9.0/+esm');return (await m.extractRawText({arrayBuffer:await file.arrayBuffer()})).value.slice(0,180000);}
 async function xlsx(file){const x=await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm'),b=x.read(await file.arrayBuffer(),{type:'array'});return b.SheetNames.map(n=>'[シート: '+n+']\n'+x.utils.sheet_to_csv(b.Sheets[n])).join('\n\n').slice(0,180000);}
 async function pptx(file){const z=await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm'),b=await z.loadAsync(await file.arrayBuffer()),names=Object.keys(b.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,c)=>Number(a.match(/slide(\d+)/)[1])-Number(c.match(/slide(\d+)/)[1])),out=[];for(const n of names.slice(0,80)){const xml=await b.files[n].async('string'),doc=new DOMParser().parseFromString(xml,'application/xml');out.push('['+n+'] '+Array.from(doc.getElementsByTagName('a:t')).map(v=>v.textContent).join(' '));}return out.join('\n').slice(0,180000);}
 async function zip(file){const z=await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm'),b=await z.loadAsync(await file.arrayBuffer()),out=[];for(const [n,f] of Object.entries(b.files)){if(f.dir||out.length>=40)continue;const e=(n.split('.').pop()||'').toLowerCase();if(TEXT.has(e))out.push('[ZIP内: '+n+']\n'+(await f.async('string')).slice(0,20000));else if(e==='docx')out.push('[ZIP内: '+n+']\n'+await docx(await f.async('blob')));}return out.join('\n\n').slice(0,180000);}
 async function extract(file){const e=ext(file),m=file.type||'';
  if(e==='pdf'||m==='application/pdf')return {kind:'pdf',status:'extracted',text:await pdf(file)};
  if(e==='docx')return {kind:'docx',status:'extracted',text:await docx(file)};
  if(['xlsx','xls','xlsm'].includes(e))return {kind:'spreadsheet',status:'extracted',text:await xlsx(file)};
  if(e==='pptx')return {kind:'presentation',status:'extracted',text:await pptx(file)};
  if(e==='zip')return {kind:'archive',status:'extracted',text:await zip(file)};
  if(TEXT.has(e)||m.startsWith('text/')||['application/json','application/xml','application/javascript'].includes(m)){if(file.size>600*1024)throw Error('テキストファイルは600KB以下');const text=await file.text();if(text.includes('\u0000'))return {kind:'file',status:'stored-only',text:'',note:'バイナリ形式のため内容抽出できません'};return {kind:'text',status:'extracted',text:text.slice(0,180000)};}
  return {kind:'file',status:'stored-only',text:'',note:'元ファイルを保存しました。この形式の内容解析は未対応です'};
 }
 globalThis.NimFileLab={store,get,remove,extract};
})();