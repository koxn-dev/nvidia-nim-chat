import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const app = read("app.js");
const html = read("index.html");
const css = read("style.css");
const rich = read("rich-content.js");

test("generated images open in a large accessible artifact viewer", () => {
  assert.match(app, /artifact-preview-open/);
  assert.match(app, /previewButton\.addEventListener\('click',\(\)=>openArtifactViewer\(item\)\)/);
  assert.match(app, /artifactViewerStage/);
  assert.match(html, /id="artifactViewer"/);
  assert.match(html, /id="artifactViewerSave"/);
  assert.match(css, /\.artifact-preview\{display:block;width:auto;height:auto;max-width:min\(100%,760px\)/);
  assert.match(css, /\.artifact-viewer-image/);
});

test("text and HTML artifacts can open directly in Canvas", () => {
  assert.match(app, /function openArtifactInCanvas\(item\)/);
  assert.match(app, /NimRichContent\.openCanvas/);
  assert.match(app, /frame\.setAttribute\('sandbox','allow-scripts'\)/);
  assert.match(rich, /parseBlocks,buildSrcdoc,renderInto,openCanvas/);
});

test("Canvas exposes expand, copy, indentation, and preview shortcuts", () => {
  assert.match(html, /id="canvasExpand"/);
  assert.match(html, /id="canvasCopy"/);
  assert.match(rich, /canvas-expanded/);
  assert.match(rich, /event\.key==='Tab'/);
  assert.match(rich, /event\.key==='Enter'/);
  assert.match(css, /\.app-shell\.canvas-expanded \.canvas-panel/);
});
