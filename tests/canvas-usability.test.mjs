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
  assert.match(rich, /filename\(current\.title,current\.type\)/);
  assert.match(rich, /title:current\.title/);
});

test("overlapping autosaves preserve the latest editor state", () => {
  assert.match(rich, /if\(persistInFlight\)\{/);
  assert.match(rich, /canvasState\.source===current\.source&&canvasState\.title===current\.title&&canvasState\.type===current\.type/);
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

test("release package, visible version and asset cache keys are aligned", () => {
  assert.equal(pkg.version, "2.24.0");
  assert.match(html, /id="appVersion"[^>]*>v2\.22\.0</);
  assert.match(html, /app\.js\?v=2\.22\.0/);
  const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))\?v=([^"]+)"/g)];
  assert.ok(refs.length > 0);
  assert.ok(refs.every(([, , version]) => version === pkg.version));
});


test("Canvas supports a live split workspace and editable HTML, Markdown and code modes", () => {
  assert.match(html, /id="canvasSplitTab"/);
  assert.match(html, /id="canvasTypeSelect"/);
  assert.match(rich, /function setType\(type\)/);
  assert.match(rich, /function queueLivePreview\(\)/);
  assert.match(rich, /setTab\('split'\)/);
  assert.match(rich, /canvas-split/);
});

test("Canvas stores multiple drafts and offers a recent-draft switcher", () => {
  assert.match(html, /id="canvasDraftSelect"/);
  assert.match(rich, /DRAFT_INDEX_KEY='nim-studio\.v4\.canvasDrafts'/);
  assert.match(rich, /function updateDraftIndex\(entry\)/);
  assert.match(rich, /async function loadSavedDraft\(id\)/);
  assert.match(rich, /MAX_DRAFTS=30/);
});

test("Canvas persists dirty content before switching documents or closing", () => {
  const load = rich.slice(rich.indexOf("async function loadCanvas(data,key)"), rich.indexOf("function markEdited", rich.indexOf("async function loadCanvas(data,key)")));
  assert.ok(load.indexOf("await persistDraft()") < load.indexOf("canvasState.key=nextKey"));
  const closeStart=rich.indexOf("closeButton.addEventListener('click',async()=>");
  const closeEnd=rich.indexOf("function flushAutosave()",closeStart);
  const close=rich.slice(closeStart,closeEnd);
  assert.ok(close.indexOf("await persistDraft()")<close.indexOf("canvasState.open=false"));
  assert.match(close, /保存できないためCanvasを開いたままにします/);
  assert.match(rich, /切り替えを中止しました/);
});

test("streamed Canvas updates refresh the clean editor but never replace local unsaved edits", () => {
  assert.match(rich, /canvasState\.key===key&&!canvasState\.dirty&&canvasState\.source!==segment\.content/);
  assert.match(rich, /手元で編集中の内容を保護しました/);
  assert.match(rich, /if\(!canvasState\.dirty&&canvasState\.source!==String\(data\.content\?\?''\)\)/);
});

test("Canvas exports the latest contents and keeps file download available when local storage fails", () => {
  const save = rich.slice(rich.indexOf("async function save()"), rich.indexOf("function scheduleAutosave", rich.indexOf("async function save()")));
  assert.ok(save.indexOf("await persistDraft()") < save.indexOf("const current=snapshot()"));
  assert.match(save, /URL\.createObjectURL\(blob\)/);
  assert.match(save, /ファイルをダウンロードしました · 下書き保存失敗/);
});

test("Canvas editor provides auto indentation and updates split preview after edits", () => {
  assert.match(rich, /editor\.setRangeText\('  ',start,end,'end'\)/);
  assert.match(rich, /extra=canvasState\.type==='code'/);
  assert.match(rich, /scheduleLivePreview|queueLivePreview/);
});
