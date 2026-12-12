import test from 'node:test';
import assert from 'node:assert/strict';
import '../file-lab.js';
const files=globalThis.NimFileLab;
test('classifies common document and archive formats',()=>{assert.equal(files.classify('report.pdf'),'pdf');assert.equal(files.classify('notes.docx'),'docx');assert.equal(files.classify('budget.xlsx'),'spreadsheet');assert.equal(files.classify('slides.pptx'),'presentation');assert.equal(files.classify('bundle.zip'),'archive');});
test('classifies common text and image files',()=>{assert.equal(files.classify('source.ts'),'text');assert.equal(files.classify('table.csv','text/csv'),'text');assert.equal(files.classify('photo.webp','image/webp'),'image');});
test('classifies additional structured office and markup formats',()=>{
 assert.equal(files.classify('handout.odt'),'document');
 assert.equal(files.classify('memo.rtf'),'text');
 assert.equal(files.classify('page.html'),'text');
});
test('unknown binary formats remain attachable as generic files',()=>{assert.equal(files.classify('model.onnx','application/octet-stream'),'file');assert.equal(files.classify('video.mov','video/quicktime'),'file');});

test('line reads are bounded and include stable line numbers',()=>{
 const result=files.readLines('alpha\nbeta\ngamma',2,3);
 assert.equal(result.totalLines,3);
 assert.equal(result.startLine,2);
 assert.equal(result.endLine,3);
 assert.match(result.text,/2 \| beta/);
 assert.throws(()=>files.readLines('a\n'.repeat(400),1,400),/300行/);
});
test('document search is case-insensitive and bounded',()=>{
 const result=files.searchText('Page 1\nTotal Cost\npage 3\nTOTAL COST', 'total cost', 5);
 assert.equal(result.returned,2);
 assert.deepEqual(result.matches.map(hit=>hit.line),[2,4]);
 assert.throws(()=>files.searchText('x',''),/検索語/);
});


test('uses the official SheetJS browser ESM URL for spreadsheet imports',()=>{
 assert.equal(files.sheetjsModuleUrl,'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
 assert.equal(files.classify('legacy.xls'),'spreadsheet');
 assert.equal(files.classify('macro.xlsm'),'spreadsheet');
});

test('reconstructs PDF text order, lines and paragraphs from coordinates',()=>{
 const items=[
  {str:'World',transform:[10,0,0,10,60,90],width:30},
  {str:'Hello',transform:[10,0,0,10,10,90],width:25},
  {str:'Second',transform:[10,0,0,10,10,75],width:32},
  {str:'paragraph',transform:[10,0,0,10,10,30],width:50}
 ];
 assert.equal(files.pdfItemsToText(items),'Hello World\nSecond\n\nparagraph');
});
test('preserves headings, lists, tables and image alt text from HTML',()=>{
 const text=files.htmlToStructuredText('<h1>Title</h1><p>Intro <b>bold</b></p><ul><li>One</li><li>Two</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><img alt="Chart">');
 assert.match(text,/# Title/);assert.match(text,/Intro bold/);assert.match(text,/- One/);
 assert.match(text,/A \| B/);assert.match(text,/1 \| 2/);assert.match(text,/\[画像: Chart\]/);
});
test('extracts RTF paragraph, tab and Unicode content',()=>{
 const text=files.rtfToText(String.raw`{\rtf1\ansi Hello\par World\tab test \u2605?}`);
 assert.match(text,/Hello/);assert.match(text,/World/);assert.match(text,/test/);assert.match(text,/★/);
});
test('ZIP budget skips oversized, high-ratio and unknown-size entries',()=>{
 const result=files.zipBudget([
  {name:'ok.txt',uncompressedSize:1000,compressedSize:100},
  {name:'huge.bin',uncompressedSize:9*1024*1024,compressedSize:1000},
  {name:'bomb.txt',uncompressedSize:10*1024*1024,compressedSize:10},
  {name:'unknown.txt'}
 ]);
 assert.deepEqual(result.selected,['ok.txt']);assert.equal(result.skipped,3);
});
