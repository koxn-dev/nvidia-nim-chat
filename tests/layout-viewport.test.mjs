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
  assert.equal(pkg.version, "2.28.0");
  assert.match(html, /v=2\.28\.0/);
  assert.doesNotMatch(html, /2\.11\.1/);
  assert.match(html, /style\.css\?v=2\.28\.0/);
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

test("settings are split into nine complete, keyboard-accessible categories", () => {
  const categories = [
    ["appearance", ".appearance-section"],
    ["connection", ".connection-section"],
    ["runtime", ".agent-runtime-section"],
    ["system", ".system-prompt-section"],
    ["generation", ".generation-section"],
    ["output", ".structured-output-section"],
    ["tools", ".function-tools-section"],
    ["model", ".model-options-section"],
    ["history", ".conversation-data-section"]
  ];
  for (const [, selector] of categories) assert.ok(html.includes(selector.slice(1)), `missing settings section ${selector}`);
  for (const [id] of categories) assert.ok(app.includes(`id:'${id}'`), `missing settings tab ${id}`);
  assert.match(app, /function initSettingsTabs\(\)/);
  assert.match(app, /initSettingsTabs\(\);/);
  assert.match(app, /ArrowRight.*ArrowDown/);
  assert.match(app, /ArrowLeft.*ArrowUp/);
  assert.match(layout, /\.settings-scroll\s*\{[^}]*overflow:hidden/s);
  assert.match(layout, /\.settings-tab-panel\s*\{[^}]*overflow:hidden/s);
  assert.match(layout, /\.settings-tab-panel\[hidden\]\s*\{[^}]*display:none!important/s);
});

test("settings tab initialization leaves all existing form controls present and settings IDs unique", () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, "HTML IDs must remain unique");
  for (const id of [
    "base", "key", "keyPool", "modelTestSelect", "temperature", "responseFormat",
    "jsonSchema", "tools", "extraJson", "exportAll", "importHistoryButton",
    "deleteAllHistory", "clearKey", "settingsStatus"
  ]) assert.ok(ids.includes(id), `missing settings control #${id}`);
  assert.match(app, /host\.replaceChildren\(nav,pages\)/);
  assert.match(app, /sections\.some\(section=>!section\)\)return/);
});

test("sidebar and Canvas remain bounded to the viewport", () => {
  assert.match(layout, /\.sidebar,\.main-panel,\.canvas-panel\s*\{[^}]*overflow:hidden/s);
  assert.match(layout, /\.canvas-panel-view\s*\{[^}]*overflow:hidden/s);
  assert.match(layout, /\.canvas-preview\s*\{[^}]*overflow:auto/s);
});
