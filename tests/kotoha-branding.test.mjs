import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("index.html");
const app = read("app.js");
const auto = read("nemotron-auto.js");
const profiles = read("kotoha-profiles.js");
const css = read("style.css");
const welcome = read("welcome-intelligence.js");

test("Kotoha is the visible product and assistant name", () => {
  assert.match(html, /<title>Kotoha Studio<\/title>/);
  assert.doesNotMatch(html, /class="brand(?:-mark)?"/, "sidebar wordmark and logo must be removed");
  assert.doesNotMatch(html, /class="canvas-panel-mark"/, "Canvas logo mark must be removed");
  assert.doesNotMatch(html, /class="brand-mark"/, "sidebar logo icon must stay removed");
  assert.doesNotMatch(html, /class="welcome-symbol"/, "welcome logo icon must stay removed");
  assert.match(html, /id="welcomeGreeting">こんにちは。/);
  assert.match(html, /id="welcomeStatus"/);
  assert.doesNotMatch(html, /class="welcome-symbol"/);
  assert.doesNotMatch(html, /AI ASSISTANT|<p class="eyebrow">KOTOHA<\/p>/);
  assert.match(app, /option\.textContent=profile\.label/);
  assert.match(app, /message\.model=selectedProfile\.label/);
  assert.match(app, /'ツール結果':'Kotoha'/);
});

test("the underlying NVIDIA model routing identifiers remain unchanged", () => {
  assert.match(auto, /AUTO_ID:'nemotron-auto'/);
  assert.match(app, /const NEMOTRON_IDS=globalThis\.NimNemotronAuto\.IDS/);
  assert.match(html, /kotoha-profiles\.js\?v=2\.20\.0/);
  for (const name of ["Kotoha Orbit", "Kotoha Kepler", "Kotoha Nova", "Kotoha Nebula"]) assert.match(profiles, new RegExp(name));
});

test("Kotoha continuous controls are only visible when Kotoha auto routing is selected", () => {
  assert.match(app, /const visible=!!profile/);
  assert.match(app, /button\.hidden=!visible/);
  assert.match(app, /rate\.hidden=!visible\|\|!enabled/);
});

test("welcome shortcuts fill the composer without sending automatically", () => {
  assert.match(html, /class="welcome-prompt" data-action="canvas-new"/);
  assert.match(html, /class="welcome-prompt" data-action="attach-file"/);
  assert.match(html, /class="welcome-prompt" data-prompt="このテーマをWebで調査/);
  assert.match(html, /class="welcome-prompt" data-prompt="添付したデータや指定した数値をPythonで分析/);
  assert.match(app, /event\.target\.closest\('\.welcome-prompt'\)/);
  assert.match(app, /el\.prompt\.value=prompt;el\.prompt\.focus\(\)/);
  assert.doesNotMatch(app.slice(app.indexOf("const promptButton=event.target.closest('.welcome-prompt')"), app.indexOf("const download=event.target.closest('.code-download')")), /send\(\)/);
});


test("sidebar only contains chat navigation and settings owns data import/export", () => {
  const sidebar = html.match(/<aside class="sidebar"[\s\S]*?<\/aside>/)?.[0] || "";
  const dialog = html.match(/<form class="settings-dialog"[\s\S]*?<\/form>/)?.[0] || "";
  assert.ok(sidebar);
  assert.doesNotMatch(sidebar, /exportAll|importFile|settingsOpen|設定・APIキー|会話をインポート|会話をエクスポート/);
  assert.match(html, /id="settingsTop"/);
  assert.match(dialog, /id="exportAll"/);
  assert.match(dialog, /id="importHistoryButton"/);
  assert.match(dialog, /id="importFile"/);
  assert.match(dialog, /インポートした会話は既存の履歴に追加/);
  assert.doesNotMatch(app, /#settingsOpen/);
  assert.match(app, /#importHistoryButton.*#importFile/);
});


test("temporary chats are explicitly separated from persisted history", () => {
  assert.match(html, /id="temporaryChat"/);
  assert.match(html, /id="temporaryChatBadge"/);
  assert.match(html, /id="deleteAllHistory"/);
  assert.match(html, /一時チャットはエクスポートされません/);
  assert.match(app, /temporaryActive:false,temporaryChat:null/);
  assert.match(app, /if\(state\.temporaryActive\)return state\.temporaryChat/);
  assert.match(app, /state\.temporaryChat=createChatRecord\('一時チャット'\)/);
  assert.match(app, /state\.history\.unshift\(createChatRecord\('新しいチャット'\)\)/);
  assert.match(app, /state\.history=\[\]/);
  assert.match(app, /localStorage\.setItem\(STORE\+'\.history',JSON\.stringify\(state\.history\.slice\(0,40\)\)\)/);
  assert.match(app, /confirmLeaveTemporaryChat/);
  assert.match(app, /#deleteAllHistory.*clearAllHistory/);
});


test("model selector uses short names and keeps descriptions in titles", () => {
  assert.match(app, /option\.textContent=profile\.label/);
  assert.match(app, /option\.title=profile\.description/);
  assert.match(app, /option\.textContent='Kotoha Lumen'/);
  assert.match(app, /option\.title='Kotohaのフォールバック用モデル/);
});


test("manual model selection only exposes Kotoha profiles and the Kotoha Lumen fallback", () => {
  assert.match(app, /const FALLBACK_MODEL_ID=NEMOTRON_IDS\.vl/);
  assert.match(app, /availableModels\(\)\.filter\(\(model\)=>model\.id===FALLBACK_MODEL_ID\)/);
  assert.match(app, /const fallback=state\.models\.find\(\(model\)=>model\.id===FALLBACK_MODEL_ID\)/);
  assert.match(app, /option\.textContent='Kotoha Lumen'/);
  assert.match(app, /const preferredModels=\[FALLBACK_MODEL_ID\]/);
  assert.doesNotMatch(app.slice(app.indexOf("function renderModelTestOptions"), app.indexOf("function renderModelOptions")), /state\.models\.forEach/);
  assert.doesNotMatch(app.slice(app.indexOf("function renderModelOptions"), app.indexOf("function selectedModel")), /主担当：/);
});


test("Intelligent UI and Canvas hooks are available in the chat surface", () => {
  assert.ok(html.includes('rich-content.js?v=2.20.0'));
  assert.match(html, /id="canvasPanel"/);
  assert.match(html, /id="canvasPreviewTab"/);
  assert.match(html, /id="canvasCodeTab"/);
  assert.match(html, /id="canvasSave"/);
  assert.match(html, /id="canvasClose"/);
  assert.ok(app.includes('NimRichContent.renderInto(body,textOf(message.content)'));
  assert.match(app, /<kotoha-widget title=/);
  assert.match(app, /<kotoha-canvas type=/);
  assert.ok(css.includes('.app-shell.canvas-open'));
  assert.match(css, /#18181b/);
});


test("all static DOM event targets referenced by wire() exist in index.html", () => {
  const wireStart = app.indexOf("function wire()");
  const wireEnd = app.indexOf("\n}\nlet migratedProfiles", wireStart);
  assert.ok(wireStart >= 0 && wireEnd > wireStart, "wire() boundaries exist");
  const wire = app.slice(wireStart, wireEnd);
  const ids = new Set([...html.matchAll(/\\bid="([^"]+)"/g)].map((match) => match[1]));
  const selectors = [...wire.matchAll(/\\$\\(['"]#([^'"]+)['"]\\)/g)].map((match) => match[1]);
  const missing = [...new Set(selectors.filter((id) => !ids.has(id)))];
  assert.deepEqual(missing, [], "wire() must not bind listeners to removed DOM elements");
  assert.doesNotMatch(wire, /#welcomeSettings['"]/);
});


test("welcome greeting is constrained to AI-generated こんにちは and refreshes every three hours", () => {
  assert.match(app, /const WELCOME_REFRESH_INTERVAL_MS=3\*60\*60\*1000/);
  assert.match(app, /scheduleWelcomeRefresh\(\)/);
  assert.match(app, /document\.addEventListener\('visibilitychange'/);
  assert.match(app, /view\.greeting\.startsWith\('こんにちは'\)/);
  assert.match(app, /挨拶を更新中/);
  assert.doesNotMatch(app, /今日のひとことをAIが生成しています/);
  assert.doesNotMatch(app, /class="welcome-symbol"/);
  assert.match(app, /details\.open=message\.orchestrationLogsOpen===true/);
  assert.match(app, /逐語的な内部思考/);
});


test("brand marks are absent across every main application surface", () => {
  for (const selector of ["brand", "brand-mark", "canvas-panel-mark", "welcome-symbol"]) {
    assert.doesNotMatch(html, new RegExp('class="[^"]*' + selector + '[^"]*"'));
  }
  assert.match(css, /\.brand,\.brand-mark,\.canvas-panel-mark,\.welcome-symbol/);
  assert.doesNotMatch(html, /<strong>Kotoha<\/strong>/);
});

test("typography has consistent desktop and mobile upper bounds", () => {
  assert.match(css, /--chat-font-size:14\.5px/);
  assert.match(css, /--chat-heading-1:22px/);
  assert.match(css, /--chat-heading-2:19px/);
  assert.match(css, /--chat-heading-3:17px/);
  assert.match(css, /--chat-font-size:14px/);
  assert.match(css, /\.welcome h1\{font-size:clamp\(24px,3vw,32px\)/);
  assert.match(css, /\.message-body h1\{font-size:min\(1\.35em,var\(--chat-heading-1\)\)/);
  assert.match(css, /\.message-body pre,.message-body pre code\{font-size:12px/);
});


test("reasoning summaries and orchestration logs are collapsed by default", () => {
  assert.match(app, /details\.open=message\.reasoningSummaryOpen===true/);
  assert.match(app, /details\.open=message\.orchestrationLogsOpen===true/);
  assert.doesNotMatch(app, /details\.open=message\.(?:reasoningSummaryOpen|orchestrationLogsOpen)!==false/);
});
