import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rich = readFileSync(new URL("../rich-content.js", import.meta.url), "utf8");
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const auto = readFileSync(new URL("../nemotron-auto.js", import.meta.url), "utf8");
const orchestrator = readFileSync(new URL("../orchestrator-tools.js", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");

test("Canvas can be created independently and opened from the composer", () => {
  assert.match(index, /id="canvasNewButton"/);
  assert.match(rich, /function newCanvas\(\)/);
  assert.match(rich, /panel\._newCanvas=newCanvas/);
  assert.match(rich, /getCanvasSnapshot/);
  assert.match(app, /hasMore:end<total/);
  assert.match(app, /max_chars:\{type:'integer'/);
  assert.match(app, /content:snapshot\.content\.slice\(start,end\)/);
  assert.match(rich, /DOMContentLoaded.*ensureCanvasPanel/);
});

test("Canvas supports local text-file import and IndexedDB draft autosave", () => {
  assert.match(index, /id="canvasOpenInput"/);
  assert.match(rich, /function openLocalFile/);
  assert.match(rich, /function persistDraft/);
  assert.match(rich, /nim-studio\.v3\.canvasDraft/);
  assert.match(rich, /scheduleAutosave\(\)/);
});

test("agent can read, update and execute the active Canvas with Python", () => {
  for (const name of ["read_canvas", "update_canvas", "run_canvas_python"]) {
    assert.ok(app.includes("name:'" + name + "'"), name);
    assert.ok(orchestrator.includes(name + ":{toolId:"), name);
  }
  assert.match(rich, /function updateCanvas\(data\)/);
  assert.match(auto, /workflow:\['read_canvas','update_canvas','run_canvas_python'/);
});

test("Canvas-oriented requests are routed to cross-tool workflow", () => {
  assert.match(auto, /workspaceIntent=/);
  assert.match(auto, /kind='workspace';execution='canvas-cross-tool-workflow'/);
  assert.match(auto, /'workspace'/);
});

test("Canvas workspace release metadata is aligned", () => {
  assert.equal(pkg.version, "2.27.0");
  assert.match(index, /app\.js\?v=2\.26\.0/);
});

test("Canvas preview surfaces do not inherit the full-width source editor layout", () => {
  assert.match(css, /\.canvas-preview>\.kotoha-sandbox-frame\{[^}]*max-width:760px/s);
  assert.match(css, /\.canvas-preview>\.canvas-markdown-render\{[^}]*max-width:760px/s);
  assert.match(css, /\.canvas-preview>\.canvas-code-preview\{[^}]*width:fit-content/s);
  assert.match(css, /\.canvas-editor-view #canvasEditor\{[^}]*width:100%/s);
});


test("Canvas supports split editing, recent drafts and a type selector", () => {
  assert.match(index, /id="canvasSplitTab"/);
  assert.match(index, /id="canvasDraftSelect"/);
  assert.match(index, /id="canvasTypeSelect"/);
  assert.match(css, /\.app-shell\.canvas-split \.canvas-panel\s*\{/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\);/);
  assert.match(rich, /DRAFT_INDEX_KEY='nim-studio\.v4\.canvasDrafts'/);
});

test("Canvas can update streaming content while preserving a user's dirty version", () => {
  assert.match(rich, /canvasState\.key===key&&!canvasState\.dirty&&canvasState\.source!==segment\.content/);
  assert.match(rich, /手元で編集中の内容を保護しました/);
});

test("Canvas switches and closes only after the dirty draft has been persisted", () => {
  const start=rich.indexOf("async function loadCanvas(data,key)");
  const end=rich.indexOf("function markEdited",start);
  const load=rich.slice(start,end);
  assert.ok(load.indexOf("await persistDraft()")<load.indexOf("canvasState.key=nextKey"));
  assert.match(rich, /panel\.removeAttribute\('inert'\)/);
  const closeStart=rich.indexOf("closeButton.addEventListener('click',async()=>");
  const closeEnd=rich.indexOf("function flushAutosave()",closeStart);
  const close=rich.slice(closeStart,closeEnd);
  assert.ok(close.indexOf("await persistDraft()")<close.indexOf("canvasState.open=false"));
  assert.match(close, /保存できないためCanvasを開いたままにします/);
});
