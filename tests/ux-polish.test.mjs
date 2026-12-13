import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const pkg = JSON.parse(read("package.json"));
const html = read("index.html");
const app = read("app.js");
const rich = read("rich-content.js");
const css = read("style.css");

test("visible release version and every local asset cache key stay aligned", () => {
  assert.equal(pkg.version, "2.17.1");
  assert.match(html, /id="appVersion"[^>]*>v2\.17\.1</);
  const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))[?]v=([^"]+)"/g)];
  assert.ok(refs.length > 0);
  assert.ok(refs.every(([, , version]) => version === pkg.version));
});

test("welcome actions expose the main work paths and are wired", () => {
  for (const action of ["canvas-new", "attach-file"]) {
    assert.match(html, new RegExp('data-action="' + action + '"'));
    assert.ok(app.includes("action==='" + action + "'"));
  }
  assert.match(html, /data-prompt="[^"]*Webで調査/);
  assert.match(html, /data-prompt="[^"]*Pythonで分析/);
});

test("composer keeps common actions visible and moves advanced controls into Tools", () => {
  const start = html.indexOf('<details class="composer-more">');
  const tools = html.slice(start, html.indexOf("</details>", start));
  assert.ok(start >= 0);
  assert.match(tools, /id="agentContinuousToggle"/);
  assert.match(tools, /id="toggleMediaUrl"/);
  assert.match(html, /aria-label="ツールと追加設定"/);
  assert.match(css, /\.composer-more-menu\s*\{/);
});

test("Canvas has a direct AI handoff and keyboard save shortcut", () => {
  assert.match(html, /id="canvasAskAI"/);
  assert.match(rich, /現在のCanvasを読み取り/);
  assert.match(rich, /event\.key\.toLowerCase\(\)==='s'/);
  assert.match(rich, /prompt\.focus\(\)/);
});
