'use strict';
(function(){
 const DB='nim-studio-files',STORE='blobs';
 function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
 async function tx(mode,fn){const db=await openDB();return new Promise((resolve,reject)=>{const t=db.transaction(STORE,mode),s=t.objectStore(STORE);let r;try{r=fn(s);}catch(e){db.close();reject(e);return;}t.oncomplete=()=>{db.close();resolve(r&&r.result!==undefined?r.result:r);};t.onerror=()=>{db.close();reject(t.error);};t.onabort=()=>{db.close();reject(t.error||Error('IndexedDB transaction aborted'));};});}
 const store=file=>{const id='file-'+crypto.randomUUID();return tx('readwrite',s=>s.put(file,id)).then(()=>id);};
 const get=id=>tx('readonly',s=>s.get(id)),remove=id=>tx('readwrite',s=>s.delete(id));
 const TEXT=new Set(['txt','md','markdown','csv','tsv','json','jsonl','xml','yaml','yml','toml','ini','log','js','mjs','cjs','ts','tsx','jsx','html','htm','css','scss','less','py','ipynb','java','c','h','cpp','hpp','cs','go','rs','rb','php','sql','sh','bash','zsh','bat','ps1','diff','patch','svg','tex','rst','properties','env','dockerfile']);
 const ext=f=>(f.name.split('.').pop()||'').toLowerCase();
 function classify(name,type=''){
  const e=String(name||'').split('.').pop().toLowerCase(),m=String(type||'').toLowerCase();
  if(e==='pdf'||m==='application/pdf')return 'pdf';
  if(e==='docx'||m==='application/vnd.openxmlformats-officedocument.wordprocessingml.document')return 'docx';
  if(['xlsx','xls','xlsm'].includes(e))return 'spreadsheet';
  if(e==='pptx')return 'presentation';
  if(e==='odt')return 'document';
  if(e==='zip')return 'archive';
  if(TEXT.has(e)||['html','htm','rtf'].includes(e)||m.startsWith('text/'))return 'text';
  if(m.startsWith('image/'))return 'image';
  return 'file';
 }
 function htmlDecode(value){
  return String(value||'').replace(/&#x([0-9a-f]+);?/gi,(_,hex)=>String.fromCodePoint(parseInt(hex,16)))
   .replace(/&#(\d+);?/g,(_,number)=>String.fromCodePoint(Math.min(0x10ffff,Number(number))))
   .replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
   .replace(/&quot;/gi,'"').replace(/&apos;/gi,"'").replace(/&ndash;/gi,'–').replace(/&mdash;/gi,'—');
 }
 function inlineHtmlText(value){
  return htmlDecode(String(value||'').replace(/<img\b[^>]*\balt\s*=\s*(['"])(.*?)\1[^>]*>/gi,' [画像: $2] ')
   .replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,'')).replace(/[ \t]+/g,' ').trim();
 }
 function htmlToStructuredText(html){
  let source=String(html||'').replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|noscript|iframe)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
  source=source.replace(/<table\b[^>]*>[\s\S]*?<\/table\s*>/gi,table=>{
   const rows=[];
   table.replace(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi,(_,row)=>{
    const cells=[];row.replace(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi,(__,cell)=>{cells.push(inlineHtmlText(cell));return __;});
    if(cells.length)rows.push(cells.join(' | '));return _;
   });
   return '\n\n[表]\n'+rows.join('\n')+'\n[/表]\n\n';
  });
  source=source.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi,(_,level,body)=>'\n\n'+('#'.repeat(Number(level))+' '+inlineHtmlText(body))+'\n\n');
  source=source.replace(/<li\b[^>]*>([\s\S]*?)<\/li\s*>/gi,(_,body)=>'\n- '+inlineHtmlText(body));
  source=source.replace(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi,(_,body)=>'\n'+inlineHtmlText(body)+'\n');
  source=source.replace(/<br\s*\/?>/gi,'\n').replace(/<\/(div|section|article|ul|ol|dl|header|footer)\s*>/gi,'\n');
  source=source.replace(/<img\b[^>]*\balt\s*=\s*(['"])(.*?)\1[^>]*>/gi,'\n[画像: $2]\n');
  return htmlDecode(source.replace(/<[^>]*>/g,'')).replace(/\r/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n[ \t]+/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
 }
 function rtfToText(source){
  let text=String(source||'').replace(/\\'([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
   .replace(/\\u(-?\d+)\??/g,(_,number)=>String.fromCharCode((Number(number)+65536)%65536))
   .replace(/\\(?:par|line)\b ?/gi,'\n').replace(/\\tab\b ?/g,'\t')
   .replace(/\\([{}\\])/g,'$1').replace(/\\bin\d+[\s\S]{0,1000}/g,'')
   .replace(/\\[a-zA-Z]+-?\d* ?/g,'').replace(/[{}]/g,'');
  return text.replace(/\r/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
 }
 function pdfItemsToText(items){
  const placed=(Array.isArray(items)?items:[]).map((item,index)=>{
   const transform=Array.isArray(item.transform)?item.transform:[],x=Number(transform[4]),y=Number(transform[5]);
   const height=Math.abs(Number(transform[3]||transform[0]||item.height||10));
   return {index,x:Number.isFinite(x)?x:null,y:Number.isFinite(y)?y:null,height:Number.isFinite(height)&&height>0?height:10,width:Number.isFinite(Number(item.width))?Number(item.width):0,str:String(item.str||'')};
  }).filter(item=>item.str.length);
  if(!placed.length)return '';
  if(placed.some(item=>item.x===null||item.y===null))return placed.map(item=>item.str+' ').join('').replace(/[ \t]{2,}/g,' ').trim();
  placed.sort((a,b)=>b.y-a.y||a.x-b.x||a.index-b.index);
  const lines=[];
  for(const item of placed){
   let line=null;
   for(let i=lines.length-1;i>=0;i--){
    const candidate=lines[i],tolerance=Math.max(2,Math.min(5,Math.max(candidate.height,item.height)*.28));
    if(candidate.y-item.y>tolerance)break;
    if(Math.abs(candidate.y-item.y)<=tolerance){line=candidate;break;}
   }
   if(!line){line={y:item.y,height:item.height,items:[]};lines.push(line);}
   line.items.push(item);
  }
  lines.sort((a,b)=>b.y-a.y);let output='',previousY=null,previousHeight=10;
  for(const line of lines){
   line.items.sort((a,b)=>a.x-b.x||a.index-b.index);let value='',rightEdge=null;
   for(const item of line.items){
    const content=item.str.replace(/\s+/g,' ');
    if(rightEdge!==null&&item.x-rightEdge>Math.max(1.6,item.height*.18)&&! /^\s/.test(content)&&!/\s$/.test(value))value+=' ';
    value+=content;rightEdge=item.x+item.width;
   }
   value=value.trim();if(!value)continue;
   if(previousY!==null)output+=previousY-line.y>Math.max(previousHeight,line.height)*1.55?'\n\n':'\n';
   output+=value;previousY=line.y;previousHeight=line.height;
  }
  return output.replace(/\n{3,}/g,'\n\n').trim();
 }
 function zipBudget(files){
  const entries=(Array.isArray(files)?files:[]).filter(item=>item&&!item.dir);
  let total=0;const selected=[];
  for(const item of entries){
   const size=Number(item.uncompressedSize??item._data?.uncompressedSize),compressed=Number(item.compressedSize??item._data?.compressedSize);
   if(!Number.isFinite(size)||size<0||size>8*1024*1024)continue;
   if(Number.isFinite(compressed)&&compressed>0&&size/compressed>1000)continue;
   if(total+size>32*1024*1024)continue;
   total+=size;selected.push(item.name||'');
  }
  return {selected,totalUncompressedBytes:total,skipped:entries.length-selected.length};
 }
 async function pdfDocument(file){let x=globalThis.pdfjsLib;if(!x){x=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.mjs');globalThis.pdfjsLib=x;}x.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.mjs';return {lib:x,document:await x.getDocument({data:await file.arrayBuffer()}).promise};}
 async function pdfPage(file,pageNumber){
  const {document}=await pdfDocument(file),page=Number(pageNumber);
  try{
   if(!Number.isInteger(page)||page<1||page>document.numPages)throw Error('PDFページ番号は1〜'+document.numPages+'で指定してください');
   const data=await (await document.getPage(page)).getTextContent(),text=pdfItemsToText(data.items);
   if(!text)throw Error('このページから文字を抽出できません。スキャン画像PDFまたは空白ページの可能性があります。OCRは未対応です');
   return '[ページ '+page+'/'+document.numPages+']\n'+text;
  }finally{await document.destroy?.();}
 }
 async function pdf(file){
  const {document}=await pdfDocument(file);
  try{
   if(document.numPages>60)throw Error('PDFは60ページ以下にしてください');
   const out=[],emptyPages=[];
   for(let start=1;start<=document.numPages;start+=4){
    const numbers=Array.from({length:Math.min(4,document.numPages-start+1)},(_,index)=>start+index);
    const pages=await Promise.all(numbers.map(async number=>{
     const page=await document.getPage(number),data=await page.getTextContent();
     return {number,text:pdfItemsToText(data.items)};
    }));
    for(const page of pages){
     if(page.text)out.push('[ページ '+page.number+'/'+document.numPages+']\n'+page.text);
     else{emptyPages.push(page.number);out.push('[ページ '+page.number+'] テキスト抽出なし（スキャン画像または空白ページの可能性。OCR未対応）');}
    }
   }
   if(emptyPages.length===document.numPages)throw Error('PDFからテキストを抽出できません。全ページがスキャン画像または空白ページの可能性があります。OCRは未対応です');
   const full=out.join('\n\n'),truncated=full.length>180000;
   const text=truncated?full.slice(0,178500)+'\n\n[抽出上限に達したため一部を省略しました。ページ指定で必要範囲を再読込してください。]':full;
   const notes=[];if(emptyPages.length)notes.push('文字を抽出できないページ: '+emptyPages.join(', '));
   if(truncated)notes.push('全文は'+full.length.toLocaleString()+'文字あり、180,000文字まで収録');
   return {text,note:notes.join('。')};
  }finally{await document.destroy?.();}
 }
 async function docx(file){
  const mammoth=await import('https://cdn.jsdelivr.net/npm/mammoth@1.9.0/+esm');
  const arrayBuffer=await file.arrayBuffer(),converted=await mammoth.convertToHtml({arrayBuffer});
  let text=htmlToStructuredText(converted.value||'');
  if(!text)text=htmlToStructuredText((await mammoth.extractRawText({arrayBuffer})).value||'');
  const messages=(converted.messages||[]).filter(item=>item&&item.message).slice(0,8).map(item=>item.message);
  if(messages.length)text+='\n\n[DOCX解析メモ]\n'+messages.join('\n');
  return {text:text.slice(0,180000),note:messages.length?'Word文書の変換メモあり: '+messages.join(' / ').slice(0,500):''};
 }
 const SHEETJS_MODULE_URL='https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
 async function loadWorkbook(file){const x=await import(SHEETJS_MODULE_URL),b=x.read(await file.arrayBuffer(),{type:'array',cellFormula:true,cellDates:true});return {x,book:b};}
 function cellDisplay(cell){
  if(!cell)return '';
  if(cell.t==='e')return '[Excelエラー: '+String(cell.w??cell.v??'不明')+']';
  if(cell.w!==undefined&&cell.w!==null)return String(cell.w);
  if(cell.v instanceof Date)return cell.v.toISOString();
  return cell.v===undefined?'':String(cell.v);
 }
 function cellDescription(cell,address){return !cell?address+': (空)':address+': '+cellDisplay(cell)+(cell.f?' [数式: ='+cell.f+']':'');}
 function workbookText(x,book){
  const output=[];let totalCells=0,estimatedChars=0;
  for(const name of book.SheetNames){
   const sheet=book.Sheets[name],ref=sheet['!ref']||'';
   if(!ref){output.push('[シート: '+name+']\n（空のシート）');continue;}
   const range=x.utils.decode_range(ref),rowCount=range.e.r-range.s.r+1,colCount=range.e.c-range.s.c+1;
   const maxRows=Math.max(1,Math.min(rowCount,Math.floor(Math.max(1,10000-totalCells)/Math.max(1,colCount))));
   output.push('[シート: '+name+' / 範囲: '+ref+' / '+rowCount+'行×'+colCount+'列]');
   const merged=(sheet['!merges']||[]).slice(0,80).map(item=>x.utils.encode_range(item));
   if(merged.length)output.push('[結合セル: '+merged.join(', ')+']');
   for(let row=range.s.r;row<range.s.r+maxRows;row++){
    const values=[];
    for(let col=range.s.c;col<=range.e.c;col++){const address=x.utils.encode_cell({r:row,c:col}),cell=sheet[address];if(cell)values.push(cellDescription(cell,address));}
    if(values.length){const line='行 '+(row+1)+': '+values.join(' | ');output.push(line);estimatedChars+=line.length+1;}
    totalCells+=colCount;if(estimatedChars>175000)break;
   }
   if(maxRows<rowCount)output.push('[このシートの残り '+(rowCount-maxRows)+' 行は省略。read_spreadsheet_rangeで必要範囲を指定してください。]');
   if(estimatedChars>175000||totalCells>=10000)break;
  }
  const text=output.join('\n\n');return text.length>180000?text.slice(0,178500)+'\n\n[残りは省略。セル範囲を指定して再読込してください。]':text;
 }
 async function spreadsheetInfo(file){
  const {x,book}=await loadWorkbook(file);
  const sheets=book.SheetNames.map(name=>{
   const sheet=book.Sheets[name],ref=sheet['!ref']||'',range=ref?x.utils.decode_range(ref):null;
   const formulas=Object.keys(sheet).filter(address=>!address.startsWith('!')&&sheet[address]&&sheet[address].f),preview=[];
   if(range)for(let row=range.s.r;row<=Math.min(range.e.r,range.s.r+11);row++){
    const values=[];for(let col=range.s.c;col<=Math.min(range.e.c,range.s.c+11);col++){const address=x.utils.encode_cell({r:row,c:col}),cell=sheet[address];if(cell)values.push(cellDescription(cell,address));}
    if(values.length)preview.push(values.join(' | '));
   }
   return {name,range:ref,rows:range?range.e.r-range.s.r+1:0,columns:range?range.e.c-range.s.c+1:0,
    formulaCount:formulas.length,mergedRanges:(sheet['!merges']||[]).slice(0,80).map(item=>x.utils.encode_range(item)),
    preview:preview.join('\n'),formulas:formulas.slice(0,100).map(address=>({cell:address,formula:sheet[address].f,value:cellDisplay(sheet[address])}))};
  });
  return JSON.stringify({file:file.name,sheets},null,2).slice(0,30000);
 }
 async function spreadsheetRange(file,sheetName,rangeText){
  const {x,book}=await loadWorkbook(file),sheet=book.Sheets[String(sheetName||'')];
  if(!sheet)throw Error('指定されたシートが見つかりません: '+sheetName);
  const used=sheet['!ref'];if(!used)throw Error('指定シートにセル範囲がありません');
  let range;try{range=x.utils.decode_range(String(rangeText||used));}catch(_){throw Error('セル範囲を解析できません。A1:D20の形式で指定してください');}
  const cells=(range.e.r-range.s.r+1)*(range.e.c-range.s.c+1);
  if(cells<1||cells>600)throw Error('一度に読み取れるセルは1〜600個です');
  const usedRange=x.utils.decode_range(used);
  if(range.s.r<usedRange.s.r||range.s.c<usedRange.s.c||range.e.r>usedRange.e.r||range.e.c>usedRange.e.c)throw Error('指定範囲がシートの使用範囲 '+used+' を超えています');
  const rows=[];
  for(let row=range.s.r;row<=range.e.r;row++){
   const values=[];for(let col=range.s.c;col<=range.e.c;col++){const address=x.utils.encode_cell({r:row,c:col});values.push(cellDescription(sheet[address],address));}
   rows.push(values.join(' | '));
  }
  return '[ファイル: '+file.name+']\n[シート: '+sheetName+' / 範囲: '+rangeText+']\n'+rows.join('\n');
 }
 async function xlsx(file){const {x,book}=await loadWorkbook(file);return workbookText(x,book);}
 async function xlsx(file){const {x,book}=await loadWorkbook(file);return book.SheetNames.map(name=>{const sheet=book.Sheets[name],csv=x.utils.sheet_to_csv(sheet),formulas=Object.keys(sheet).filter(key=>!key.startsWith('!')&&sheet[key]&&sheet[key].f).slice(0,1200).map(address=>address+' = '+sheet[address].f+' [表示値: '+String(sheet[address].w??sheet[address].v??'')+']');return '[シート: '+name+' / 範囲: '+(sheet['!ref']||'不明')+']\n'+csv+(formulas.length?'\n[数式セル]\n'+formulas.join('\n'):'');}).join('\n\n').slice(0,180000);}
 function xmlElements(node,localName){return node.getElementsByTagNameNS?Array.from(node.getElementsByTagNameNS('*',localName)):Array.from(node.getElementsByTagName('a:'+localName));}
 function xmlParagraphText(paragraph){return xmlElements(paragraph,'t').map(item=>item.textContent||'').join('');}
 function parsePptxXml(xml){
  if(typeof DOMParser==='undefined')return {paragraphs:[htmlDecode(String(xml||'').replace(/<[^>]*>/g,' '))],tables:[]};
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)throw Error('PowerPoint内のXMLを解析できません');
  const shapes=doc.getElementsByTagNameNS?Array.from(doc.getElementsByTagNameNS('*','sp')):[],paragraphs=[];
  for(const shape of shapes){const lines=xmlElements(shape,'p').map(xmlParagraphText).map(value=>value.trim()).filter(Boolean);if(lines.length)paragraphs.push(lines.join('\n'));}
  const tables=(doc.getElementsByTagNameNS?Array.from(doc.getElementsByTagNameNS('*','tbl')):[]).map(table=>
   Array.from(table.getElementsByTagNameNS('*','tr')).map(row=>
    Array.from(row.getElementsByTagNameNS('*','tc')).map(cell=>xmlElements(cell,'p').map(xmlParagraphText).join(' ').trim()).join(' | ')
   ).filter(Boolean).join('\n')).filter(Boolean);
  return {paragraphs,tables};
 }
 async function pptx(file){
  const JSZip=await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm'),zip=await JSZip.loadAsync(await file.arrayBuffer());
  const names=Object.keys(zip.files).filter(name=>/^ppt\/slides\/slide\d+\.xml$/.test(name));
  names.sort((a,b)=>Number(a.match(/slide(\d+)/)[1])-Number(b.match(/slide(\d+)/)[1]));
  if(!names.length)throw Error('PowerPointにスライドが見つかりません');
  if(names.length>120)throw Error('PowerPointは120スライド以下にしてください');
  const output=[];
  for(const name of names){
   const number=Number(name.match(/slide(\d+)/)[1]),parsed=parsePptxXml(await zip.files[name].async('string')),parts=['[スライド '+number+']'];
   if(parsed.paragraphs.length)parts.push('[テキスト]\n'+parsed.paragraphs.join('\n'));
   parsed.tables.forEach((table,index)=>parts.push('[表 '+(index+1)+']\n'+table));
   const notesName='ppt/notesSlides/notesSlide'+number+'.xml';
   if(zip.files[notesName]){
    const notes=parsePptxXml(await zip.files[notesName].async('string')),noteText=notes.paragraphs.flat().filter(line=>line.trim()&&line.trim()!==String(number)).join('\n');
    if(noteText)parts.push('[発表者ノート]\n'+noteText);
   }
   output.push(parts.join('\n'));
  }
  const media=Object.keys(zip.files).filter(name=>/^ppt\/media\//.test(name)&&!zip.files[name].dir);
  if(media.length)output.push('[埋め込み画像: '+media.length+'件。画像内容の視覚解析は別途画像添付が必要です。]');
  const result=output.join('\n\n');
  return result.length>180000?result.slice(0,178500)+'\n\n[残りのスライドは省略されました。必要なスライド番号を指定してください。]':result;
 }
 async function zip(file){
  if(file.size>25*1024*1024)throw Error('ZIPは25 MiB以下にしてください');
  const JSZip=await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm'),archive=await JSZip.loadAsync(await file.arrayBuffer());
  const entries=Object.entries(archive.files).map(([name,entry])=>({name,dir:entry.dir,_data:entry._data}));
  const budget=zipBudget(entries),output=[];
  for(const name of budget.selected.slice(0,40)){
   const entry=archive.files[name],extension=(name.split('.').pop()||'').toLowerCase();
   if(TEXT.has(extension))output.push('[ZIP内: '+name+']\n'+(await entry.async('string')).slice(0,20000));
   else if(extension==='rtf')output.push('[ZIP内: '+name+']\n'+rtfToText(await entry.async('string')));
   else if(extension==='docx')output.push('[ZIP内: '+name+']\n'+(await docx(await entry.async('blob'))).text);
   else if(extension==='odt')output.push('[ZIP内: '+name+']\n'+(await odt(await entry.async('blob'))).text);
   if(output.join('\n\n').length>175000)break;
  }
  if(budget.skipped)output.push('[ZIP保護] '+budget.skipped+' 個の大容量・高圧縮率・未確認サイズの項目を安全上スキップしました。');
  const result=output.join('\n\n');
  return result.length>180000?result.slice(0,178500)+'\n\n[ZIP内の残りの内容は省略されました。必要なファイル名を指定してください。]':result;
 }
 async function odt(file){
  const JSZip=await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm'),archive=await JSZip.loadAsync(await file.arrayBuffer()),entry=archive.file('content.xml');
  if(!entry)throw Error('ODTのcontent.xmlが見つかりません');
  let xml=await entry.async('string');
  xml=xml.replace(/<text:h\b([^>]*)>([\s\S]*?)<\/text:h\s*>/gi,(_,attrs,body)=>{
    const found=attrs.match(/text:outline-level=["'](\d+)["']/i);
    const level=found?Math.min(6,Math.max(1,Number(found[1]))):2;
    return '<h'+level+'>'+body+'</h'+level+'>';
   }).replace(/<text:p\b[^>]*>/gi,'<p>').replace(/<\/text:p\s*>/gi,'</p>')
   .replace(/<text:line-break\s*\/>/gi,'<br>').replace(/<text:tab\s*\/>/gi,' ');
  return {text:htmlToStructuredText(xml),note:''};
 }
 async function extract(file){
  const extension=ext(file),mime=String(file.type||'').toLowerCase();
  if(extension==='pdf'||mime==='application/pdf'){const result=await pdf(file);return {kind:'pdf',status:'extracted',text:result.text,note:result.note};}
  if(extension==='docx')return {kind:'docx',status:'extracted',...(await docx(file))};
  if(['xlsx','xls','xlsm'].includes(extension))return {kind:'spreadsheet',status:'extracted',text:await xlsx(file),note:''};
  if(extension==='pptx')return {kind:'presentation',status:'extracted',text:await pptx(file),note:''};
  if(extension==='odt')return {kind:'document',status:'extracted',...(await odt(file))};
  if(extension==='zip')return {kind:'archive',status:'extracted',text:await zip(file),note:''};
  if(extension==='rtf')return {kind:'text',status:'extracted',text:rtfToText(await file.text()),note:''};
  if(['html','htm'].includes(extension)||mime==='text/html')return {kind:'text',status:'extracted',text:htmlToStructuredText(await file.text()),note:''};
  if(extension==='ipynb'){
   const notebook=JSON.parse(await file.text()),cells=Array.isArray(notebook.cells)?notebook.cells:[];
   const text=cells.map((cell,index)=>'[セル '+(index+1)+' / '+String(cell.cell_type||'unknown')+']\n'+(Array.isArray(cell.source)?cell.source.join(''):String(cell.source||''))).join('\n\n');
   return {kind:'text',status:'extracted',text:text.slice(0,180000),note:''};
  }
  if(TEXT.has(extension)||mime.startsWith('text/')||['application/json','application/xml','application/javascript'].includes(mime)){
   if(file.size>5*1024*1024)throw Error('テキストファイルは5 MiB以下です。大きなファイルは必要箇所を分割してください');
   const text=(await file.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
   if(text.includes('\u0000'))return {kind:'file',status:'stored-only',text:'',note:'バイナリ形式のため内容抽出できません'};
   return {kind:'text',status:'extracted',text:text.slice(0,180000),note:text.length>180000?'テキストが長いため一部を省略しました':''};
  }
  return {kind:'file',status:'stored-only',text:'',note:'元ファイルを保存しました。この形式の内容解析は未対応です'};
 }
 function readLines(text,startLine=1,endLine=120,maxChars=28000){const lines=String(text||'').split(/\r?\n/),start=Math.max(1,Math.floor(Number(startLine)||1)),end=Math.min(lines.length,Math.max(start,Math.floor(Number(endLine)||start)));if(end-start+1>300)throw Error('一度に読み取れる行数は300行までです');const output=[];let size=0;for(let i=start-1;i<end;i++){const line=String(i+1).padStart(5)+' | '+lines[i];if(size+line.length>maxChars)break;output.push(line);size+=line.length;}return {totalLines:lines.length,startLine:start,endLine:start+output.length-1,text:output.join('\n')};}
 function searchText(text,query,maxResults=8){
  const source=String(text||''),needle=String(query||'').trim();
  if(!needle)throw Error('検索語を入力してください');
  if(needle.length>300)throw Error('検索語は300文字以下です');
  const limit=Math.max(1,Math.min(20,Math.floor(Number(maxResults)||8))),lines=source.split(/\r?\n/),matches=[];
  const normalized=needle.toLocaleLowerCase();let totalMatches=0;
  for(let row=0;row<lines.length;row++){
   const line=lines[row],lower=line.toLocaleLowerCase();let offset=0;
   while(offset<lower.length){
    const index=lower.indexOf(normalized,offset);if(index<0)break;
    totalMatches++;
    if(matches.length<limit)matches.push({line:row+1,column:index+1,text:line.slice(0,1000),context:line.slice(Math.max(0,index-100),Math.min(line.length,index+needle.length+160))});
    offset=index+Math.max(1,normalized.length);
   }
  }
  return {query:needle,totalLines:lines.length,totalMatches,returned:matches.length,truncated:totalMatches>matches.length,matches};
 }
 globalThis.NimFileLab={store,get,remove,extract,classify,readLines,searchText,pdfPage,spreadsheetInfo,spreadsheetRange,pdfItemsToText,htmlToStructuredText,rtfToText,zipBudget,workbookText,cellDescription,sheetjsModuleUrl:SHEETJS_MODULE_URL};
})();