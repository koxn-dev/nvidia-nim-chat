import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("index.html");
const css = read("style.css");
const app = read("app.js");
const pkg = JSON.parse(read("package.json"));
const layout = css.slice(css.lastIndexOf("/* v2.12.0 — viewport-first layout"));

test("release assets and package version stay in sync", () => {
  assert.equal(pkg.version, "2.30.0");
  assert.match(html, /v=2\.29\.0/);
  assert.doesNotMatch(html, /2\.11\.1/);
  assert.match(html, /style\.css\?v=2\.29\.0/);
});

test("the viewport itself never scrolls and the centered answer feed is the only chat scroll area", () => {
  assert.match(layout, /html,body\s*\{[^}]*overflow:hidden/s);
  assert.match(layout, /\.app-shell\s*\{[^}]*height:100dvh[^}]*overflow:hidden/s);
  assert.match(layout, /\.messages\s*\{[^}]*overflow-y:auto/s);
  assert.match(layout, /\.main-panel\s*\{[^}]*overflow:hidden/s);
  assert.match(layout, /\.messages\s*\{[^}]*display:flex[^}]*flex-direction:column[^}]*align-items:center/s);
  assert.match(layout, /\.message\s*\{[^}]*flex:0 0 auto[^}]*width:min\(100%,860px\)/s);
  assert.match(layout, /\.welcome\s*\{[^}]*margin:auto/s);
  assert.match(layout, /\.composer\s*\{[^}]*flex:0 0 auto/s);
});

test("settings expose only essential categories and keep navigation accessible", () => {
  const categories = [
    ["appearance", ".appearance-section"],
    ["connection", ".connection-section"],
    ["runtime", ".agent-runtime-section"],
    ["history", ".conversation-data-section"]
  ];
  for (const [, selector] of categories) assert.ok(html.includes(selector.slice(1)), `missing settings section ${selector}`);
  for (const [id] of categories) assert.ok(app.includes(`id:'${id}'`), `missing settings tab ${id}`);
  assert.match(app, /function initSettingsTabs\\(\\)/);
  assert.match(app, /initSettingsTabs\\(\\);/);
  assert.match(app, /ArrowRight.*ArrowDown/);
  assert.match(app, /ArrowLeft.*ArrowUp/);
  assert.match(layout, /\\.settings-scroll\\s*\\{[^}]*overflow:hidden/s);
  assert.match(layout, /\\.settings-tab-panel\\s*\\{[^}]*overflow:hidden/s);
  assert.match(layout, /\\.settings-tab-panel\\[hidden\\]\\s*\\{[^}]*display:none!important/s);
});

test("removed advanced API controls stay absent while essential connection and history controls remain", () => {
  const ids = [...html.matchAll(/\\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, "HTML IDs must remain unique");
  for (const id of ["base", "key", "keyPool", "modelTestSelect", "exportAll", "importHistoryButton", "deleteAllHistory", "clearKey", "settingsStatus"])
    assert.ok(ids.includes(id), `missing essential settings control #${id}`);
  for (const id of ["systemPrompt", "temperature", "topP", "maxTokens", "responseFormat", "jsonSchema", "tools", "toolChoice", "extraJson"])
    assert.ok(!ids.includes(id), `advanced setting #${id} must be removed`);
  assert.doesNotMatch(app, /state\\.prefs\\.(?:systemPrompt|responseFormat|jsonSchema|tools|toolChoice|extraJson)/);
  assert.match(app, /function buildBody\\(chat\\)/);
  assert.match(app, /temperature:0\\.7/);
  assert.match(app, /top_p:1/);
  assert.match(app, /max_tokens:2048/);
  assert.match(app, /NimReasoning\\.apply/);
});

test("sidebar and Canvas remain bounded to the viewport", () => {
  assert.match(layout, /\.sidebar,\.main-panel,\.canvas-panel\s*\{[^}]*overflow:hidden/s);
  assert.match(layout, /\.canvas-panel-view\s*\{[^}]*overflow:hidden/s);
  assert.match(layout, /\.canvas-preview\s*\{[^}]*overflow:auto/s);
});
