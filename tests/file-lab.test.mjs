import test from 'node:test';
import assert from 'node:assert/strict';
import '../file-lab.js';
const files=globalThis.NimFileLab;
test('classifies common document and archive formats',()=>{assert.equal(files.classify('report.pdf'),'pdf');assert.equal(files.classify('notes.docx'),'docx');assert.equal(files.classify('budget.xlsx'),'spreadsheet');assert.equal(files.classify('slides.pptx'),'presentation');assert.equal(files.classify('bundle.zip'),'archive');});
test('classifies common text and image files',()=>{assert.equal(files.classify('source.ts'),'text');assert.equal(files.classify('table.csv','text/csv'),'text');assert.equal(files.classify('photo.webp','image/webp'),'image');});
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
