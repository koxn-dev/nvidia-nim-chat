import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("index.html");
const rich = read("rich-content.js");
const pkg = JSON.parse(read("package.json"));

test("the composer opens the current workspace and the explicit New button creates a blank Canvas", () => {
  assert.match(html, /id="canvasNewButton"[^>]*title="Canvasを開く/);
  assert.match(html, /id="canvasCreateNewButton"/);
  assert.match(html, /<div class="canvas-tab-group" role="tablist"/);
  assert.match(rich, /async function restoreDraft\(\)/);
  assert.match(rich, /async function openWorkspace\(\)/);
  assert.match(rich, /function newCanvas\(\)/);
  assert.match(rich, /newCanvasButton\.addEventListener\('click',\(\)=>openWorkspace\(\)\)/);
  assert.match(rich, /createNewCanvasButton\.addEventListener\('click',\(\)=>newCanvas\(\)\)/);
});

test("the Canvas title is editable and its name is included in autosaved drafts and downloads", () => {
  assert.match(html, /id="canvasPanelTitle" type="text"/);
  assert.match(rich, /titleNode\.addEventListener\('input'/);
  assert.match(rich, /filename\(snapshot\.title,snapshot\.type\)/);
  assert.match(rich, /title:snapshot\.title/);
});

test("overlapping autosaves preserve the latest editor state", () => {
  assert.match(rich, /if\(persistInFlight\)return persistInFlight/);
  assert.match(rich, /canvasState\.source===snapshot\.source&&canvasState\.title===snapshot\.title/);
  assert.match(rich, /else\{\s*canvasState\.dirty=true;\s*scheduleAutosave\(\)/);
});

test("Canvas flushes pending autosave on page hiding and page exit", () => {
  assert.match(rich, /root\.addEventListener\('pagehide',flushAutosave\)/);
  assert.match(rich, /document\.visibilityState==='hidden'\)flushAutosave/);
});

test("the Canvas-wide save shortcut and download feedback are available", () => {
  assert.match(rich, /panel\.contains\(document\.activeElement\)[\s\S]*?event\.key\.toLowerCase\(\)==='s'/);
  assert.match(rich, /ファイルをダウンロードしました/);
  assert.match(html, /Canvasをファイルとしてダウンロード/);
});

test("v2.19.0 package, visible version and asset cache keys are aligned", () => {
  assert.equal(pkg.version, "2.19.0");
  assert.match(html, /id="appVersion"[^>]*>v2\.19\.0</);
  assert.match(html, /app\.js\?v=2\.19\.0/);
  const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))\?v=([^"]+)"/g)];
  assert.ok(refs.length > 0);
  assert.ok(refs.every(([, , version]) => version === pkg.version));
});
