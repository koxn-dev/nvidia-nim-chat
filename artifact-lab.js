'use strict';
(function(root){
 const FORMATS=new Set(['txt','md','json','csv','html','svg','png','pdf','docx','xlsx','pptx']);
 const MIME={txt:'text/plain;charset=utf-8',md:'text/markdown;charset=utf-8',json:'application/json',csv:'text/csv;charset=utf-8',html:'text/html;charset=utf-8',svg:'image/svg+xml',png:'image/png',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
 const COLORS=['#4776b5','#d27a37','#3b9876','#9867b7','#c45d73','#4e9fae'];
 const esc=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 function validateSpec(spec){
  if(!spec||typeof spec!=='object'||Array.isArray(spec))throw new Error('成果物の指定はJSONオブジェクトで入力してください');
  const format=String(spec.format||'').toLowerCase();
  if(!FORMATS.has(format))throw new Error('未対応のファイル形式です: '+format);
  const filename=String(spec.filename||'').trim();
  if(!filename||filename.length>120||/[\\/:*?"<>|\u0000-\u001f]/.test(filename))throw new Error('ファイル名が空、または使用できない文字を含みます');
  if(!filename.toLowerCase().endsWith('.'+format))throw new Error('ファイル名の拡張子は .'+format+' にしてください');
  const data=spec.data===undefined?{}:spec.data;
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('dataはJSONオブジェクトで指定してください');
  const content=spec.content===undefined?'':String(spec.content);
  if(content.length>180000)throw new Error('contentは180,000文字以下にしてください');
  if(JSON.stringify(data).length>500000)throw new Error('dataは500,000文字以下にしてください');
  return {format,filename,title:String(spec.title||filename.replace(/\.[^.]+$/,'' )).slice(0,180),content,data};
 }
 function csvCellText(value){
  let text=String(value??'');
  if(typeof value==='string'&&/^[\u0000-\u0020]*[=+\-@]/.test(text))text="'"+text;
  return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;
 }
 function serializeCsv(headers,rows,options={}){
  const values=[];if(Array.isArray(headers)&&headers.length)values.push(headers);
  if(Array.isArray(rows))rows.forEach(row=>{if(!Array.isArray(row))throw new Error('CSVの各行は配列で指定してください');values.push(row);});
  const body=values.map(row=>row.map(csvCellText).join(',')).join('\r\n');
  return (options.bom===false?'':'\uFEFF')+body;
 }
 function tableRows(table,label='表'){
  const headers=Array.isArray(table&&table.headers)?table.headers:[];
  const rows=Array.isArray(table&&table.rows)?table.rows:[];
  if(headers.length>20||rows.length>1000)throw new Error(label+'は20列・1,000行以下にしてください');
  if(rows.some(row=>!Array.isArray(row)))throw new Error(label+'の各行は配列で指定してください');
  const columns=Math.max(headers.length,...rows.map(row=>row.length),0);
  if(columns>20)throw new Error(label+'は20列以下にしてください');
  const result=[];if(headers.length)result.push({header:true,cells:headers});
  rows.forEach(row=>result.push({header:false,cells:row}));
  return result.map(item=>({header:item.header,cells:Array.from({length:columns},(_,index)=>item.cells[index]??'')}));
 }
 function verifyContainerEntries(format,entries){
  const names=new Set(Array.isArray(entries)?entries:[]);
  const required={docx:['[Content_Types].xml','word/document.xml'],xlsx:['[Content_Types].xml','xl/workbook.xml'],pptx:['[Content_Types].xml','ppt/presentation.xml']}[format]||[];
  const missing=required.filter(name=>!names.has(name));
  if(missing.length)throw new Error(format.toUpperCase()+'ファイルの内部構造が不完全です: '+missing.join(', '));
  return true;
 }
 function verifyByteSignature(format,bytes){
  const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes||[]);
  if(format==='pdf'){
   const head=String.fromCharCode(...data.slice(0,5)),tail=String.fromCharCode(...data.slice(Math.max(0,data.length-2048)));
   if(head!=='%PDF-'||!tail.includes('%%EOF'))throw new Error('PDFのヘッダーまたは終端マーカーが不正です');
  }
  if(format==='png'&&!(data.length>=8&&data[0]===137&&data[1]===80&&data[2]===78&&data[3]===71&&data[4]===13&&data[5]===10&&data[6]===26&&data[7]===10))throw new Error('PNGのファイル署名が不正です');
  if(['docx','xlsx','pptx'].includes(format)&&!(data.length>=4&&data[0]===0x50&&data[1]===0x4b&&data[2]===0x03&&data[3]===0x04))throw new Error('OfficeファイルのZIP署名が不正です');
  return true;
 }
 async function verifyGeneratedBlob(format,blob){
  const bytes=new Uint8Array(await blob.arrayBuffer());verifyByteSignature(format,bytes);
  if(['docx','xlsx','pptx'].includes(format)){
   const mod=await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm'),JSZip=mod.default||mod;
   const archive=await JSZip.loadAsync(blob,{checkCRC32:true});
   verifyContainerEntries(format,Object.keys(archive.files).filter(name=>!archive.files[name].dir));
  }
  return true;
 }
 function chartSvg(chart){
  if(!chart||typeof chart!=='object')throw new Error('chartオブジェクトが必要です');
  const type=['line','bar','scatter'].includes(chart.type)?chart.type:'line';
  const series=Array.isArray(chart.series)?chart.series:[];
  if(!series.length||series.length>12)throw new Error('chart.seriesは1〜12系列で指定してください');
  const w=1000,h=560,left=88,right=44,top=76,bottom=100,pw=w-left-right,ph=h-top-bottom;
  if(type==='scatter'&&series.some(item=>!Array.isArray(item.values)||item.values.some(point=>!Array.isArray(point)||point.length!==2||!point.every(value=>Number.isFinite(Number(value))))))throw new Error('散布図の各点は有限数値の[x,y]配列で指定してください');
  const all=series.flatMap(item=>Array.isArray(item.values)?item.values.map(v=>Array.isArray(v)?Number(v[1]):Number(v)):[]);
  if(!all.length||all.some(value=>!Number.isFinite(value)))throw new Error('グラフの値は有限数値で指定してください');
  const scatterX=type==='scatter'?series.flatMap(item=>item.values.map(point=>Number(point[0]))):[];
  let min=Math.min(0,...all),max=Math.max(0,...all);if(min===max){min-=1;max+=1;}const pad=(max-min)*.08;min-=pad;max+=pad;
  let minX=scatterX.length?Math.min(...scatterX):0,maxX=scatterX.length?Math.max(...scatterX):1;
  if(chart.xMin!==undefined)minX=Number(chart.xMin);if(chart.xMax!==undefined)maxX=Number(chart.xMax);
  if(!Number.isFinite(minX)||!Number.isFinite(maxX))throw new Error('散布図のX軸範囲が不正です');
  if(minX===maxX){minX-=1;maxX+=1;}
  const y=value=>top+(max-value)/(max-min)*ph;
  const categories=Array.isArray(chart.labels)?chart.labels:[];
  const maxCount=Math.max(1,...series.map(item=>Array.isArray(item.values)?item.values.length:0));
  const x=index=>left+(maxCount===1?pw/2:index*pw/(maxCount-1));
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><rect width="100%" height="100%" fill="#fff"/><text x="'+left+'" y="42" font-size="26" font-family="sans-serif" font-weight="700" fill="#222">'+esc(chart.title||'グラフ')+'</text>';
  for(let tick=0;tick<=5;tick++){const value=min+(max-min)*tick/5,yy=y(value);svg+='<line x1="'+left+'" y1="'+yy+'" x2="'+(w-right)+'" y2="'+yy+'" stroke="#e4e7eb"/><text x="'+(left-12)+'" y="'+(yy+5)+'" font-size="14" text-anchor="end" fill="#555">'+Number(value.toPrecision(4))+'</text>';}
  svg+='<line x1="'+left+'" y1="'+top+'" x2="'+left+'" y2="'+(top+ph)+'" stroke="#555"/><line x1="'+left+'" y1="'+(top+ph)+'" x2="'+(w-right)+'" y2="'+(top+ph)+'" stroke="#555"/>';
  series.forEach((item,index)=>{
   const values=Array.isArray(item.values)?item.values:[];
   if(values.length>500)throw new Error('1系列は500点以下にしてください');
   const color=COLORS[index%COLORS.length];
   if(type==='bar'){
    const slot=pw/Math.max(1,maxCount),barW=Math.min(50,slot*.72/series.length);
    values.forEach((raw,i)=>{const value=Number(Array.isArray(raw)?raw[1]:raw),xx=x(i)-barW*series.length/2+barW*index,yy=y(value),zero=y(0);svg+='<rect x="'+xx+'" y="'+Math.min(yy,zero)+'" width="'+(barW-3)+'" height="'+Math.max(1,Math.abs(zero-yy))+'" fill="'+color+'"/>';});
   }else{
    const pts=values.map((raw,i)=>{const value=Number(Array.isArray(raw)?raw[1]:raw);const xx=type==='scatter'?left+(Number(raw[0])-minX)/(maxX-minX)*pw:x(i);return [xx,y(value)];});
    if(type==='line'&&pts.length>1)svg+='<polyline points="'+pts.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="3"/>';
    pts.forEach(p=>svg+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="5" fill="'+color+'"/>');
   }
   const label=esc(item.name||('系列 '+(index+1))),lx=left+index*190;
   svg+='<rect x="'+lx+'" y="'+(h-34)+'" width="13" height="13" fill="'+color+'"/><text x="'+(lx+21)+'" y="'+(h-22)+'" font-size="15" fill="#333">'+label+'</text>';
  });
  categories.slice(0,Math.min(maxCount,20)).forEach((label,index)=>{if(index%Math.max(1,Math.ceil(maxCount/12))===0)svg+='<text x="'+x(index)+'" y="'+(top+ph+28)+'" text-anchor="middle" font-size="13" fill="#555">'+esc(label)+'</text>';});
  svg+='<text x="'+(left+pw/2)+'" y="'+(h-4)+'" text-anchor="middle" font-size="14" fill="#444">'+esc(chart.xLabel||'')+'</text><text x="20" y="'+(top+ph/2)+'" transform="rotate(-90 20 '+(top+ph/2)+')" text-anchor="middle" font-size="14" fill="#444">'+esc(chart.yLabel||'')+'</text></svg>';
  return svg;
 }
 function sanitizeSvg(source){
  let text=String(source||'').trim().replace(/^<\?xml[^>]*>\s*/i,'');
  if(!/^<svg[\s>]/i.test(text))throw new Error('SVGのルート要素が見つかりません');
  text=text.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'').replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject\s*>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,'');
  text=text.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,'');
  text=text.replace(/\s+style\s*=\s*("[^"]*(?:url\s*\(|@import)[^"]*"|'[^']*(?:url\s*\(|@import)[^']*')/gi,'');
  text=text.replace(/\s+(?:href|xlink:href)\s*=\s*("(?!(?:#|data:image\/(?:png|jpeg);base64,))[^"]*"|'(?!(?:#|data:image\/(?:png|jpeg);base64,))[^']*'|(?!(?:#|data:image\/(?:png|jpeg);base64,))[^\s>]+)/gi,'');
  if(/javascript:|file:|@import|url\s*\(|<iframe\b|<object\b|<embed\b/i.test(text))throw new Error('SVGに危険な要素・参照が含まれています');
  return text;
 }
 function diagramSvg(diagram){
  if(!diagram||typeof diagram!=='object')throw new Error('diagramオブジェクトが必要です');
  const nodes=Array.isArray(diagram.nodes)?diagram.nodes:[],edges=Array.isArray(diagram.edges)?diagram.edges:[];
  if(nodes.length<1||nodes.length>30)throw new Error('diagram.nodesは1〜30個で指定してください');
  if(edges.length>60)throw new Error('diagram.edgesは60本以下にしてください');
  const horizontal=diagram.direction==='horizontal',nodeW=horizontal?200:300,nodeH=84,gap=horizontal?140:42;
  const maxCols=horizontal?Math.min(nodes.length,4):1,cols=maxCols,rows=Math.ceil(nodes.length/cols);
  const w=1200,h=horizontal?Math.max(520,220+rows*150):Math.max(520,180+nodes.length*125);
  const positions=new Map(),ids=new Set();
  nodes.forEach((node,index)=>{
   const id=String(node.id||'node_'+(index+1));if(ids.has(id))throw new Error('diagramのnode idが重複しています: '+id);ids.add(id);
   const col=horizontal?index%cols:0,row=horizontal?Math.floor(index/cols):index;
   const defaultX=horizontal?70+col*(nodeW+gap):(w-nodeW)/2,defaultY=horizontal?120+row*150:100+row*(nodeH+gap);
   const x=Number.isFinite(Number(node.x))?Number(node.x):defaultX,y=Number.isFinite(Number(node.y))?Number(node.y):defaultY;
   if(x<0||y<0||x+nodeW>w||y+nodeH>h)throw new Error('diagramのノード配置がキャンバス範囲外です');
   positions.set(id,{x,y,w:nodeW,h:nodeH,label:String(node.label??id).slice(0,100),kind:String(node.kind||'process')});
  });
  const palette={start:{fill:'#e3f2e8',stroke:'#3b8a59'},end:{fill:'#e3f2e8',stroke:'#3b8a59'},decision:{fill:'#fff2cc',stroke:'#b28a2e'},process:{fill:'#e9f0fb',stroke:'#4d73ad'},warning:{fill:'#fde8e7',stroke:'#c35b55'}};
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><defs><marker id="arr" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L0,6 L9,3 z" fill="#64748b"/></marker></defs><rect width="100%" height="100%" fill="#fff"/><text x="60" y="55" font-size="27" font-family="sans-serif" font-weight="700" fill="#1f2937">'+esc(diagram.title||'フローチャート')+'</text>';
  edges.forEach(edge=>{
   const from=positions.get(String(edge.from)),to=positions.get(String(edge.to));if(!from||!to)throw new Error('diagramの矢印が存在しないnode idを参照しています');
   const rightward=horizontal&&to.x>=from.x&&Math.abs(to.y-from.y)<nodeH*1.5;
   const x1=rightward?from.x+from.w:from.x+from.w/2,y1=rightward?from.y+from.h/2:from.y+from.h;
   const x2=rightward?to.x:to.x+to.w/2,y2=rightward?to.y+to.h/2:to.y;
   const mid=rightward?(x1+x2)/2:(y1+y2)/2;
   const path=rightward?'M'+x1+' '+y1+' C'+mid+' '+y1+', '+mid+' '+y2+', '+x2+' '+y2:'M'+x1+' '+y1+' C'+x1+' '+mid+', '+x2+' '+mid+', '+x2+' '+y2;
   svg+='<path d="'+path+'" fill="none" stroke="#64748b" stroke-width="3" marker-end="url(#arr)"/>';
   if(edge.label)svg+='<text x="'+(rightward?mid:(x1+x2)/2)+'" y="'+(rightward?y1-10:mid-8)+'" text-anchor="middle" font-size="14" fill="#475569">'+esc(edge.label).slice(0,400)+'</text>';
  });
  positions.forEach(node=>{
   const colors=palette[node.kind]||palette.process;
   if(node.kind==='decision')svg+='<polygon points="'+(node.x+node.w/2)+','+node.y+' '+(node.x+node.w)+','+(node.y+node.h/2)+' '+(node.x+node.w/2)+','+(node.y+node.h)+' '+node.x+','+(node.y+node.h/2)+'" fill="'+colors.fill+'" stroke="'+colors.stroke+'" stroke-width="2.5"/>';
   else svg+='<rect x="'+node.x+'" y="'+node.y+'" width="'+node.w+'" height="'+node.h+'" rx="13" fill="'+colors.fill+'" stroke="'+colors.stroke+'" stroke-width="2.5"/>';
   const words=Array.from(node.label),lines=[];let line='';
   for(const ch of words){if(line.length>=18){lines.push(line);line='';}line+=ch;}if(line)lines.push(line);
   const startY=node.y+node.h/2-(lines.length-1)*12;
   lines.slice(0,3).forEach((value,index)=>svg+='<text x="'+(node.x+node.w/2)+'" y="'+(startY+index*24)+'" text-anchor="middle" font-size="18" font-family="sans-serif" fill="#233044">'+esc(value)+'</text>');
  });
  svg+='</svg>';return svg;
 }
 function sectionsOf(data){
  const sections=Array.isArray(data.sections)?data.sections:[];
  if(sections.length>100)throw new Error('文書のセクションは100個以下にしてください');
  return sections;
 }
 function tablesOf(data){
  const tables=Array.isArray(data.tables)?data.tables:[];
  if(tables.length>30)throw new Error('表は30個以下にしてください');
  return tables;
 }
 async function svgImage(svg){
  const blob=new Blob([svg],{type:'image/svg+xml'}),url=URL.createObjectURL(blob);
  try{const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('SVG画像を描画できません'));image.src=url;});return image;}
  finally{URL.revokeObjectURL(url);}
 }
 async function svgToPng(svg){
  const image=await svgImage(svg),canvas=document.createElement('canvas');
  const scale=Math.min(1,3000/(image.naturalWidth||1000),2000/(image.naturalHeight||560));
  canvas.width=Math.max(1,Math.round((image.naturalWidth||1000)*scale));canvas.height=Math.max(1,Math.round((image.naturalHeight||560)*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvasを利用できません');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG生成に失敗しました')),'image/png'));
 }
 async function svgToPngData(svg){
  const blob=await svgToPng(svg),bytes=new Uint8Array(await blob.arrayBuffer());
  let binary='',chunk=0x8000;for(let i=0;i<bytes.length;i+=chunk)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(bytes.length,i+chunk)));
  const dimensions=String(svg).match(/<svg[^>]*\bwidth=["'](\d+)["'][^>]*\bheight=["'](\d+)["']/i)||String(svg).match(/<svg[^>]*\bheight=["'](\d+)["'][^>]*\bwidth=["'](\d+)["']/i);
  const width=dimensions?Number(dimensions[1]):1000,height=dimensions?Number(dimensions[2]):560;
  return {blob,bytes,data:'data:image/png;base64,'+btoa(binary),width,height};
 }
 function wrapCanvasText(ctx,text,maxWidth){
  const lines=[];let line='';
  for(const char of Array.from(String(text??''))){
   if(char==='\n'){lines.push(line);line='';continue;}
   const next=line+char;
   if(line&&ctx.measureText(next).width>maxWidth){lines.push(line);line=char;}else line=next;
  }
  if(line||!lines.length)lines.push(line);
  return lines;
 }
 function drawWrapped(ctx,text,x,y,maxWidth,lineHeight){
  const lines=wrapCanvasText(ctx,text,maxWidth);
  for(const line of lines){ctx.fillText(line,x,y);y+=lineHeight;}
  return y;
 }
 async function buildPdf(spec){
  const mod=await import('https://cdn.jsdelivr.net/npm/jspdf@4.2.1/+esm'),JsPDF=mod.jsPDF||mod.default?.jsPDF||mod.default;
  const pdf=new JsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true}),sections=sectionsOf(spec.data),tables=tablesOf(spec.data),pageW=1240,pageH=1754;
  let canvas,ctx,y,pageNumber=1;
  const newPage=()=>{
   canvas=document.createElement('canvas');canvas.width=pageW;canvas.height=pageH;ctx=canvas.getContext('2d');
   if(!ctx)throw new Error('PDF描画用Canvasを利用できません');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,pageW,pageH);ctx.fillStyle='#18202b';
   ctx.font='bold 42px system-ui, sans-serif';ctx.fillText(spec.title,80,100);
   ctx.strokeStyle='#d9dee5';ctx.beginPath();ctx.moveTo(80,130);ctx.lineTo(pageW-80,130);ctx.stroke();y=195;
  };
  const savePage=()=>{
   ctx.fillStyle='#7a8796';ctx.font='16px system-ui, sans-serif';ctx.textAlign='right';
   ctx.fillText(String(pageNumber),pageW-80,pageH-42);ctx.textAlign='left';
   pdf.addImage(canvas.toDataURL('image/jpeg',.92),'JPEG',0,0,210,297);
  };
  const ensure=height=>{if(y+height>pageH-100){savePage();pdf.addPage();pageNumber++;newPage();}};
  const text=(value,style='normal')=>{
   const color=style==='heading'?'#23344a':'#28313d';
   const font=style==='heading'?'bold 30px system-ui, sans-serif':'22px system-ui, sans-serif';
   const lineHeight=style==='heading'?42:32;
   ctx.font=font;
   const lines=wrapCanvasText(ctx,value,pageW-180);
   for(const line of lines){
    ensure(lineHeight+8);
    ctx.fillStyle=color;ctx.font=font;
    ctx.fillText(line,90,y);y+=lineHeight;
   }
   y+=8;
  };
  newPage();
  if(spec.content)String(spec.content).split(/\n{2,}/).forEach(paragraph=>text(paragraph));
  for(const section of sections){
   if(section.heading)text(section.heading,'heading');
   if(section.text)String(section.text).split(/\n{2,}/).forEach(paragraph=>text(paragraph));
   for(const bullet of section.bullets||[])text('• '+bullet);
  }
  for(const table of tables){
   if(table.title)text(table.title,'heading');
   const normalized=tableRows(table,'PDF表');if(!normalized.length)continue;
   const cols=normalized[0].cells.length,cw=(pageW-180)/cols;
   const drawRow=row=>{
    ctx.font=row.header?'bold 17px system-ui':'16px system-ui';
    const wrapped=row.cells.map(cell=>wrapCanvasText(ctx,String(cell??''),Math.max(24,cw-14)));
    const rowHeight=Math.max(42,Math.max(...wrapped.map(lines=>lines.length))*22+16);
    if(rowHeight>pageH-320)throw new Error('PDF表の1行が長すぎます。長文は表の外へ移すか、行を分割してください');
    ensure(rowHeight+4);
    ctx.font=row.header?'bold 17px system-ui':'16px system-ui';
    ctx.fillStyle=row.header?'#e9eef5':'#fff';ctx.fillRect(90,y-5,pageW-180,rowHeight);
    ctx.strokeStyle='#d7dde5';ctx.lineWidth=1;ctx.strokeRect(90,y-5,pageW-180,rowHeight);
    row.cells.forEach((cell,index)=>{
     const x=90+index*cw;if(index){ctx.beginPath();ctx.moveTo(x,y-5);ctx.lineTo(x,y-5+rowHeight);ctx.stroke();}
     ctx.fillStyle='#18202b';wrapped[index].forEach((line,lineIndex)=>ctx.fillText(line,x+7,y+16+lineIndex*21));
    });
    y+=rowHeight;
   };
   normalized.forEach(drawRow);
  }
  if(spec.data.chart||spec.data.diagram){
   text(spec.data.diagram?'図':'グラフ','heading');
   const vector=spec.data.diagram?diagramSvg(spec.data.diagram):chartSvg(spec.data.chart),image=await svgImage(vector);
   const scale=Math.min((pageW-180)/image.naturalWidth,560/image.naturalHeight),iw=image.naturalWidth*scale,ih=image.naturalHeight*scale;
   ensure(ih+40);ctx.drawImage(image,90,y-20,iw,ih);y+=ih+20;
  }
  savePage();return pdf.output('blob');
 }
ctx.drawImage(image,90,y-20,iw,ih);y+=ih+20;
  }
  pdf.addImage(canvas.toDataURL('image/jpeg',.9),'JPEG',0,0,210,297);
  return pdf.output('blob');
 }
 async function buildDocx(spec){
  const m=await import('https://cdn.jsdelivr.net/npm/docx@9.16.2/+esm'),children=[];
  const {Document,Packer,Paragraph,TextRun,HeadingLevel,Table,TableRow,TableCell,WidthType,ImageRun,ShadingType,BorderStyle}=m;
  children.push(new Paragraph({text:spec.title,heading:HeadingLevel.TITLE}));
  if(spec.content)String(spec.content).split(/\n{2,}/).forEach(paragraph=>children.push(new Paragraph({text:paragraph})));
  const headingLevels=[HeadingLevel.HEADING_1,HeadingLevel.HEADING_2,HeadingLevel.HEADING_3];
  for(const section of sectionsOf(spec.data)){
   if(section.heading){
    const level=Math.max(1,Math.min(3,Math.floor(Number(section.level)||1)));
    children.push(new Paragraph({text:String(section.heading),heading:headingLevels[level-1],keepNext:true}));
   }
   if(section.text)String(section.text).split(/\n{2,}/).forEach(paragraph=>children.push(new Paragraph({children:[new TextRun(paragraph)]})));
   (section.bullets||[]).forEach(item=>children.push(new Paragraph({text:String(item),bullet:{level:0}})));
  }
  for(const table of tablesOf(spec.data)){
   if(table.title)children.push(new Paragraph({text:String(table.title),heading:HeadingLevel.HEADING_2,keepNext:true}));
   const normalized=tableRows(table,'Word表');if(!normalized.length)continue;
   const count=normalized[0].cells.length,width=Math.floor(9000/count),border={style:BorderStyle.SINGLE,size:1,color:'D7DEE8'};
   children.push(new Table({
    width:{size:100,type:WidthType.PERCENTAGE},columnWidths:Array(count).fill(width),
    borders:{top:border,bottom:border,left:border,right:border,insideHorizontal:border,insideVertical:border},
    rows:normalized.map(row=>new TableRow({
     tableHeader:row.header,cantSplit:true,
     children:row.cells.map(cell=>new TableCell({
      width:{size:width,type:WidthType.DXA},verticalAlign:'center',
      ...(row.header?{shading:{type:ShadingType.CLEAR,fill:'E9EEF5'}}:{}),
      children:[new Paragraph({children:[new TextRun({text:String(cell??''),bold:row.header})]})]
     }))
    }))
   }));
   children.push(new Paragraph({text:'',spacing:{after:120}}));
  }
  if(spec.data.chart||spec.data.diagram){
   const vector=spec.data.diagram?diagramSvg(spec.data.diagram):chartSvg(spec.data.chart),image=await svgToPngData(vector);
   const ratio=image.width/image.height,fitW=Math.min(570,320*ratio),fitH=Math.min(320,570/ratio);
   children.push(new Paragraph({children:[new ImageRun({data:image.bytes,transformation:{width:fitW,height:fitH}})]}));
  }
  return Packer.toBlob(new Document({sections:[{properties:{page:{margin:{top:900,right:900,bottom:900,left:900}}},children}]}));
 }
 async function buildXlsx(spec){
  const x=await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs'),book=x.utils.book_new(),sheets=Array.isArray(spec.data.sheets)?spec.data.sheets:[];
  if(!sheets.length)throw new Error('Excelにはdata.sheetsが必要です');
  if(sheets.length>30)throw new Error('Excelシートは30個以下にしてください');
  let totalCells=0;const usedNames=new Set();
  sheets.forEach((item,index)=>{
   const headers=Array.isArray(item.headers)?item.headers:[],sourceRows=Array.isArray(item.rows)?item.rows:[];
   if(sourceRows.some(row=>!Array.isArray(row)))throw new Error('Excelの各行は配列で指定してください');
   const rows=[];if(headers.length)rows.push(headers);sourceRows.forEach(row=>rows.push(row));
   if(!rows.length)rows.push(['データなし']);
   const columns=Math.max(1,...rows.map(row=>row.length));
   if(columns>200||rows.length>10000)throw new Error('Excelの1シートは200列・10,000行以下にしてください');
   totalCells+=rows.length*columns;if(totalCells>100000)throw new Error('Excel全体のセル数は100,000以下にしてください');
   const matrix=rows.map(row=>Array.from({length:columns},(_,col)=>row[col]??''));
   const sheet=x.utils.aoa_to_sheet(matrix.map(row=>row.map(cell=>cell&&typeof cell==='object'&&typeof cell.formula==='string'?'':cell)));
   rows.forEach((row,r)=>row.forEach((cell,c)=>{
    if(cell&&typeof cell==='object'&&typeof cell.formula==='string'){
     const formula=cell.formula.replace(/^=/,'').trim();if(!formula||formula.length>2000)throw new Error('Excelの数式が空、または長すぎます');
     const address=x.utils.encode_cell({r,c}),formulaCell={t:'n',f:formula};
     if(typeof cell.value==='number'&&Number.isFinite(cell.value))formulaCell.v=cell.value;
     else if(typeof cell.value==='string'){formulaCell.t='str';formulaCell.v=cell.value;}
     sheet[address]=formulaCell;
    }else if(typeof cell==='string'&&/^[\u0000-\u0020]*[=+\-@]/.test(cell)){
     sheet[x.utils.encode_cell({r,c})]={t:'s',v:cell};
    }
   }));
   sheet['!cols']=Array.from({length:columns},(_,col)=>{
    const maxLength=Math.max(10,...matrix.slice(0,500).map(row=>String(row[col]??'').length));
    return {wch:Math.min(42,maxLength+2)};
   });
   const used=sheet['!ref'];if(headers.length&&used)sheet['!autofilter']={ref:used};
   let name=String(item.name||('Sheet'+(index+1))).replace(/[\\/?*\[\]:]/g,'_').slice(0,31)||('Sheet'+(index+1));
   const base=name;let suffix=1;
   while(usedNames.has(name.toLocaleLowerCase())){const tail='_'+(++suffix);name=base.slice(0,31-tail.length)+tail;}
   usedNames.add(name.toLocaleLowerCase());x.utils.book_append_sheet(book,sheet,name);
  });
  const data=x.write(book,{bookType:'xlsx',type:'array',cellDates:true});return new Blob([data],{type:MIME.xlsx});
 }
 async function buildPptx(spec){
  const m=await import('https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/+esm'),Pptx=m.default||m,deck=new Pptx();
  deck.layout='LAYOUT_WIDE';deck.author='NIM Studio';deck.subject='AI生成資料';deck.title=spec.title;deck.lang='ja-JP';
  const slides=Array.isArray(spec.data.slides)?spec.data.slides:[];
  if(!slides.length)throw new Error('PowerPointにはdata.slidesが必要です');
  if(slides.length>80)throw new Error('PowerPointスライドは80枚以下にしてください');
  for(let index=0;index<slides.length;index++){
   const item=slides[index],slide=deck.addSlide();slide.background={color:'FFFFFF'};
   slide.addText(String(item.title||spec.title),{x:.55,y:.35,w:12.2,h:.6,fontFace:'Aptos Display',fontSize:26,bold:true,color:'203044',margin:0});
   slide.addShape(deck.ShapeType.line,{x:.55,y:1.05,w:12.2,h:0,line:{color:'D7DEE8',width:1}});
   let y=1.35;
   if(item.body){slide.addText(String(item.body),{x:.75,y,w:11.8,h:1.5,fontFace:'Aptos',fontSize:17,color:'28313D',fit:'shrink',valign:'mid'});y+=1.7;}
   if(Array.isArray(item.bullets)&&item.bullets.length){
    slide.addText(item.bullets.map(value=>({text:String(value),options:{bullet:{indent:18},hanging:4,breakLine:true}})),{x:.85,y,w:11.5,h:Math.min(3.0,7-y),fontFace:'Aptos',fontSize:16,color:'28313D',paraSpaceAfterPt:8,fit:'shrink'});y+=Math.min(3.1,item.bullets.length*.36+.3);
   }
   if(item.table&&Array.isArray(item.table.rows)){
    const normalized=tableRows(item.table,'PowerPoint表');
    if(normalized.length){
     const rows=normalized.map(row=>row.cells.map(value=>String(value??''))),height=Math.min(3.3,Math.max(.65,normalized.length*.32));
     if(y+height>6.65)throw new Error('スライド '+(index+1)+' の表がページ下端を超えます。表を分割してください');
     slide.addTable(rows,{x:.7,y,w:11.9,h:height,border:{pt:1,color:'D7DEE8'},fontSize:12,autoFit:true,color:'28313D',fill:'FFFFFF',margin:.06,rowH:.28});
     y+=height+.2;
    }
   }
   if(item.chart||item.diagram){
    const vector=item.diagram?diagramSvg(item.diagram):chartSvg(item.chart),image=await svgToPngData(vector);
    const ratio=image.width/image.height,maxH=Math.min(5.5,7-y),maxW=11.9;
    if(maxH<.7)throw new Error('スライド '+(index+1)+' の文章・表が多すぎて図を配置できません。内容を複数スライドに分けてください');
    const fitW=Math.min(maxW,maxH*ratio),fitH=Math.min(maxH,maxW/ratio);
    slide.addImage({data:image.data,x:.7+(maxW-fitW)/2,y:y+(maxH-fitH)/2,w:fitW,h:fitH});
   }
   slide.addText(String(index+1)+' / '+slides.length,{x:11.8,y:7.12,w:1,h:.2,fontSize:9,color:'7A8796',align:'right'});
  }
  return await deck.write('blob');
 }
 async function create(rawSpec){
  const spec=validateSpec(rawSpec);let blob,content=spec.content;
  if(spec.format==='txt'||spec.format==='md'||spec.format==='json'||spec.format==='csv'){
   if(spec.format==='json'&&content){const parsed=JSON.parse(content);content=JSON.stringify(parsed,null,2);}
   if(spec.format==='csv'&&!content)content=serializeCsv(spec.data.headers,spec.data.rows,{bom:spec.data.csvBom!==false});
   if(spec.format==='json'&&!content)content=JSON.stringify(spec.data,null,2);
   blob=new Blob([content],{type:MIME[spec.format]});
  }else if(spec.format==='html'){
   let html=content||String(spec.data.html||'');html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'').replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,'');
   blob=new Blob([html],{type:MIME.html});
  }else if(spec.format==='svg'){
   const svg=spec.data.diagram?diagramSvg(spec.data.diagram):(spec.data.chart?chartSvg(spec.data.chart):sanitizeSvg(content||spec.data.svg||''));
   blob=new Blob([sanitizeSvg(svg)],{type:MIME.svg});
  }else if(spec.format==='png'){
   const svg=spec.data.diagram?diagramSvg(spec.data.diagram):(spec.data.chart?chartSvg(spec.data.chart):(content||spec.data.svg||''));
   if(!svg)throw new Error('PNGにはSVG形式のcontent、data.svg、またはdata.chartが必要です');
   blob=await svgToPng(sanitizeSvg(svg));
  }else if(spec.format==='pdf')blob=await buildPdf(spec);
  else if(spec.format==='docx')blob=await buildDocx(spec);
  else if(spec.format==='xlsx')blob=await buildXlsx(spec);
  else if(spec.format==='pptx')blob=await buildPptx(spec);
  if(!blob||!blob.size)throw new Error('ファイルを生成できませんでした');
  if(blob.size>20*1024*1024)throw new Error('生成ファイルは20 MiB以下にしてください');
  await verifyGeneratedBlob(spec.format,blob);
  return {filename:spec.filename,format:spec.format,mime:MIME[spec.format],size:blob.size,description:String(spec.data.description||'').slice(0,300),blob};
 }
 root.NimArtifactLab=Object.freeze({create,validateSpec,serializeCsv,csvCellText,tableRows,verifyContainerEntries,verifyByteSignature,wrapCanvasText,chartSvg,diagramSvg,sanitizeSvg,formats:[...FORMATS],mime:MIME});
})(globalThis);
