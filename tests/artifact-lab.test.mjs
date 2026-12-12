import test from 'node:test';
import assert from 'node:assert/strict';
import '../artifact-lab.js';
const lab=globalThis.NimArtifactLab;
test('validates supported output formats and safe filenames',()=>{
 assert.equal(lab.validateSpec({format:'pdf',filename:'report.pdf'}).format,'pdf');
 assert.throws(()=>lab.validateSpec({format:'exe',filename:'tool.exe'}),/未対応/);
 assert.throws(()=>lab.validateSpec({format:'xlsx',filename:'report.csv'}),/拡張子/);
 assert.throws(()=>lab.validateSpec({format:'pdf',filename:'../bad.pdf'}),/使用できない文字/);
});
test('serializes CSV with RFC4180 quoting',()=>{
 const lf=String.fromCharCode(10),crlf=String.fromCharCode(13,10);
 const expected=['Name,Value',"'=1+1,SAFE",'"A, B","""quoted"""','"line'+lf+'break",4'].join(crlf);
 const actual=lab.serializeCsv(['Name','Value'],[['=1+1','SAFE'],['A, B','"quoted"'],['line'+lf+'break',4]]);
 assert.equal(actual.charCodeAt(0),0xFEFF);
 assert.equal(actual.slice(1),expected);
});
test('sanitizes SVG scripts, event handlers and remote references while retaining safe text',()=>{
 const svg='<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><style>@import url(https://evil.example/a.css)</style><image href="https://evil.example/a.png"/><text>safe</text></svg>';
 const clean=lab.sanitizeSvg(svg);
 assert.equal(clean.includes('<script'),false);
 assert.equal(clean.includes('onload'),false);
 assert.equal(clean.includes('@import'),false);
 assert.equal(clean.includes('https://evil.example'),false);
 assert.equal(clean.includes('<text>safe</text>'),true);
});
test('generates deterministic chart SVGs from bounded numeric series',()=>{
 const svg=lab.chartSvg({type:'line',title:'Sales',labels:['Jan','Feb','Mar'],series:[{name:'Revenue',values:[10,20,15]}]});
 assert.ok(svg.includes('<svg'));assert.ok(svg.includes('Sales'));assert.ok(svg.includes('Revenue'));assert.ok(svg.includes('<polyline'));
 assert.throws(()=>lab.chartSvg({type:'bar',series:[{values:[1,NaN]}]}),/有限数値/);
});
test('validates scatter points and creates a flowchart with direction and decision node',()=>{
 const scatter=lab.chartSvg({type:'scatter',series:[{name:'Points',values:[[1,2],[2,4],[3,3]]}]});
 assert.ok(scatter.includes('<circle'));
 assert.throws(()=>lab.chartSvg({type:'scatter',series:[{values:[1,2]}]}),/散布図/);
 const diagram=lab.diagramSvg({title:'Flow',direction:'horizontal',nodes:[{id:'start',label:'Start',kind:'start'},{id:'check',label:'Condition?',kind:'decision'},{id:'end',label:'Done',kind:'end'}],edges:[{from:'start',to:'check',label:'Next'},{from:'check',to:'end'}]});
 assert.ok(diagram.includes('<polygon'));
 assert.ok(diagram.includes('marker-end'));
 assert.throws(()=>lab.diagramSvg({nodes:[{id:'a'},{id:'b'}],edges:[{from:'a',to:'missing'}]}),/存在しない/);
});
test('validates scatter points and creates a flowchart with direction and decision node',()=>{
 const scatter=lab.chartSvg({type:'scatter',series:[{name:'Points',values:[[1,2],[2,4],[3,3]]}]});
 assert.ok(scatter.includes('<circle'));
 assert.throws(()=>lab.chartSvg({type:'scatter',series:[{values:[1,2]}]}),/散布図/);
 const diagram=lab.diagramSvg({title:'Flow',direction:'horizontal',nodes:[{id:'start',label:'Start',kind:'start'},{id:'check',label:'Condition?',kind:'decision'},{id:'end',label:'Done',kind:'end'}],edges:[{from:'start',to:'check',label:'Next'},{from:'check',to:'end'}]});
 assert.ok(diagram.includes('<polygon'));
 assert.ok(diagram.includes('marker-end'));
 assert.throws(()=>lab.diagramSvg({nodes:[{id:'a'},{id:'b'}],edges:[{from:'a',to:'missing'}]}),/存在しない/);
});
test('limits generated artifact payloads and validates document data shape',()=>{
 assert.throws(()=>lab.validateSpec({format:'docx',filename:'a.docx',data:[]}),/dataはJSONオブジェクト/);
 assert.throws(()=>lab.validateSpec({format:'txt',filename:'a.txt',content:'x'.repeat(180001)}),/180,000文字/);
});

test('protects formula-like CSV strings without modifying numeric negative values',()=>{
 assert.equal(lab.csvCellText('=2+2'),"'=2+2");
 assert.equal(lab.csvCellText('  @SUM(A1:A2)'),"'  @SUM(A1:A2)");
 assert.equal(lab.csvCellText(-42),'-42');
});
test('normalizes document table rows to a consistent column count',()=>{
 const rows=lab.tableRows({headers:['A','B'],rows:[[1],[2,3]]});
 assert.deepEqual(rows.map(row=>row.cells),[['A','B'],[1,''],[2,3]]);
 assert.throws(()=>lab.tableRows({headers:Array(21).fill('x')}),/20列/);
});
test('verifies required Office package entries before creating a file attachment',()=>{
 assert.equal(lab.verifyContainerEntries('docx',['[Content_Types].xml','word/document.xml']),true);
 assert.throws(()=>lab.verifyContainerEntries('pptx',['[Content_Types].xml']),/不完全/);
});
test('checks PDF, PNG and Office file signatures',()=>{
 assert.equal(lab.verifyByteSignature('pdf',new TextEncoder().encode('%PDF-1.7\\n%%EOF')),true);
 assert.equal(lab.verifyByteSignature('png',new Uint8Array([137,80,78,71,13,10,26,10])),true);
 assert.equal(lab.verifyByteSignature('docx',new Uint8Array([80,75,3,4])),true);
 assert.throws(()=>lab.verifyByteSignature('pdf',new TextEncoder().encode('not pdf')),/PDF/);
});
test('wraps PDF text to the requested canvas width',()=>{
 const ctx={measureText:value=>({width:Array.from(value).length*10})};
 assert.deepEqual(lab.wrapCanvasText(ctx,'ABCDEFGHIJ',35),['ABC','DEF','GHI','J']);
});
