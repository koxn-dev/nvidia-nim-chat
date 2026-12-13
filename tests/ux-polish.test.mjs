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
  assert.equal(pkg.version, "2.19.2");
  assert.match(html, /id="appVersion"[^>]*>v2\.19\.2</);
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


test("welcome surface presents four descriptive quick-start cards", () => {
  assert.match(html, /class="welcome-eyebrow">KOTOHA WORKSPACE/);
  assert.match(html, /class="welcome-section-head"/);
  assert.match(html, /class="welcome-prompt-icon"/);
  assert.match(html, /class="welcome-prompt-copy"/);
  assert.match(html, /ファイルを分析/);
  assert.match(html, /Webで調査/);
  assert.match(html, /Pythonで分析/);
  assert.match(app, /function welcomeMarkup\(\)/);
  assert.match(app, /el\.messages\.innerHTML=welcomeMarkup\(\)/);
});

test("connection state uses plain-language labels instead of raw model counts", () => {
  assert.match(app, /const status=available>0\?'接続済み':\(unknown>0\?'確認中'/);
  assert.match(app, /el\.connection\.classList\.toggle\('ok',available>0\)/);
  assert.doesNotMatch(app, /el\.connection\.textContent=state\.models\.length\?\(available\+' Models'\)/);
});

test("empty conversation history explains how to get started", () => {
  assert.match(app, /className='history-empty'/);
  assert.match(app, /会話はまだありません/);
});

test("automatic Orbit mode hides a disabled reasoning selector", () => {
  assert.match(app, /classList\.toggle\('auto-reasoning',automatic\)/);
  assert.match(css, /\.composer\.auto-reasoning \.chat-controls\{display:none\}/);
});

test("mobile settings controls and quick-start cards retain usable touch sizes", () => {
  assert.match(css, /\.settings-tab\{[^}]*min-height:40px/s);
  assert.match(css, /\.composer textarea\{[^}]*font-size:16px/s);
  assert.match(css, /\.welcome-prompt\{[^}]*min-height:78px/s);
});

test("Tools menu selector is a valid standalone CSS rule", () => {
  assert.doesNotMatch(css, /\\\\n\.composer-more-menu/);
  assert.match(css, /\.composer-more-menu\{position:absolute/);
});


test("Tools menu stays within narrow and short viewports", () => {
  assert.match(css, /min-width:\s*min\(260px, calc\(100vw - 24px\)\)/);
  assert.match(css, /max-height:\s*min\(62dvh, calc\(100dvh - 140px\), 440px\)/);
  assert.match(css, /overflow-y:\s*auto/);
  assert.match(css, /overscroll-behavior:\s*contain/);
  assert.match(css, /\.composer-more-menu \.agent-mode-chip\s*\{[^}]*width:\s*auto/s);
});


test("composer Tools menu uses accessible icon-only controls", () => {
  const start = html.indexOf('<details class="composer-more">');
  const tools = html.slice(start, html.indexOf("</details>", start));
  assert.match(tools, /aria-label="ツールと追加設定"/);
  assert.match(tools, /id="agentContinuousToggle"[^>]*aria-label=/);
  assert.match(tools, /id="toggleMediaUrl"[^>]*aria-label="URLを添付"/);
  assert.match(tools, /id="chatExplainSummary"[^>]*aria-label="回答の考え方を要約"/);
  assert.match(tools, /summarize/);
  assert.match(css, /\.composer-more-menu\{display:flex/);
  assert.match(css, /\.sr-only\{/);
  assert.match(app, /button\.setAttribute\('aria-label',enabled\?'継続実行をOFFにする':'継続実行をONにする'\)/);
});
