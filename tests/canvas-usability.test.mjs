import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("index.html");
const rich = read("rich-content.js");
const pkg = JSON.parse(read("package.json"));

test("Canvas entry opens the current workspace while the explicit new action creates a blank Canvas", () => {
  assert.match(html, /id="canvasNewButton"[^>]*title="Canvasを開く/);
  assert.match(html, /id="canvasCreateNewButton"/);
  assert.match(rich, /async function restoreDraft\(\)/);
  assert.match(rich, /async function openWorkspace\(\)/);
  assert.match(rich, /function newCanvas\(\)/);
  assert.match(rich, /newCanvasButton\.addEventListener\('click',\(\)=>openWorkspace\(\)\)/);
  assert.match(rich, /createNewCanvasButton\.addEventListener\('click',\(\)=>newCanvas\(\)\)/);
});

test("Canvas name can be edited and is included in local draft persistence and downloads", () => {
  assert.match(html, /id="canvasPanelTitle" type="text"/);
  assert.match(rich, /titleNode\.addEventListener\('input'/);
  assert.match(rich, /filename\(snapshot\.title,snapshot\.type\)/);
  assert.match(rich, /title:snapshot\.title/);
});

test("Canvas supports a save shortcut and flushes pending autosave on page exit", () => {
  assert.match(rich, /event\.key\.toLowerCase\(\)==='s'/);
  assert.match(rich, /root\.addEventListener\('pagehide',flushAutosave\)/);
  assert.match(rich, /document\.visibilityState==='hidden'\)flushAutosave/);
});

test("Canvas action labels clarify download versus automatic local draft saving", () => {
  assert.match(html, /Canvasをファイルとしてダウンロード/);
  assert.match(rich, /下書き保存済み/);
  assert.match(rich, /ファイルをダウンロードしました/);
});

test("v2.16.0 release metadata and visible version stay aligned", () => {
  assert.equal(pkg.version, "2.16.0");
  assert.match(html, /id="appVersion"[^>]*>v2\.16\.0</);
});
