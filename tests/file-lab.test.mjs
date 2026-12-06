import test from 'node:test';
import assert from 'node:assert/strict';
import '../file-lab.js';
const files=globalThis.NimFileLab;
test('classifies common document and archive formats',()=>{assert.equal(files.classify('report.pdf'),'pdf');assert.equal(files.classify('notes.docx'),'docx');assert.equal(files.classify('budget.xlsx'),'spreadsheet');assert.equal(files.classify('slides.pptx'),'presentation');assert.equal(files.classify('bundle.zip'),'archive');});
test('classifies common text and image files',()=>{assert.equal(files.classify('source.ts'),'text');assert.equal(files.classify('table.csv','text/csv'),'text');assert.equal(files.classify('photo.webp','image/webp'),'image');});
test('unknown binary formats remain attachable as generic files',()=>{assert.equal(files.classify('model.onnx','application/octet-stream'),'file');assert.equal(files.classify('video.mov','video/quicktime'),'file');});
