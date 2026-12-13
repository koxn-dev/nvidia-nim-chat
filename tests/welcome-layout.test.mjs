import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("index.html");
const app = read("app.js");
const css = read("style.css");
const releaseCss = css.slice(css.lastIndexOf("/* v2.19.6 — center and tighten the welcome greeting block */"));

test("welcome greeting content is grouped separately from quick-start actions", () => {
  const intro = html.indexOf('<div class="welcome-intro">');
  const title = html.indexOf('id="welcomeGreeting"', intro);
  const copy = html.indexOf('id="welcomeMessage"', intro);
  const status = html.indexOf('id="welcomeStatus"', intro);
  const context = html.indexOf('id="welcomeContext"', intro);
  const quickStart = html.indexOf('<div class="welcome-section-head">', intro);
  assert.ok(intro >= 0 && title > intro && copy > title && status > copy && context > status && quickStart > context);
  assert.ok(app.includes('<div class="welcome-intro">'), "dynamic welcome markup must use the same wrapper");
});

test("welcome intro centers its text and uses compact status and date spacing", () => {
  for (const rule of [
    ".welcome-intro{",
    ".welcome-intro h1{",
    ".welcome-intro .welcome-copy{",
    ".welcome-intro .welcome-status{",
    ".welcome-intro .welcome-context{",
    "margin:15px auto 0",
    "margin:8px auto 0",
    "text-align:center"
  ]) assert.ok(releaseCss.includes(rule), "missing welcome layout rule: " + rule);
  assert.ok(releaseCss.includes("@media(max-width:760px)"), "mobile spacing overrides must be present");
});

test("welcome layout leaves the message feed and composer in place", () => {
  assert.ok(html.includes('id="messages"'));
  assert.ok(html.includes('id="composer"'));
  assert.ok(releaseCss.includes(".welcome-intro + .welcome-section-head"));
});

test("only the empty welcome state disables message-feed scrolling", () => {
  assert.ok(app.includes("classList.toggle('welcome-only',!chat||!chat.messages.length)"));
  assert.ok(css.includes(".messages.welcome-only{"));
  assert.ok(css.includes(".messages:not(.welcome-only){overflow-y:auto}"));
});

test("welcome screen adapts to available viewport and mobile keyboard changes", () => {
  assert.ok(app.includes("function initWelcomeViewportFit()"));
  assert.ok(app.includes("visualViewport"));
  assert.ok(app.includes("welcomeDensity"));
  assert.ok(css.includes("--app-visible-height"));
  assert.ok(css.includes('data-welcome-density="compact"'));
  assert.ok(css.includes('data-welcome-density="ultra-compact"'));
  assert.ok(css.includes('data-welcome-density="narrow"'));
});

test("welcome typography keeps readable minimum sizes and trims optional content first", () => {
  const adaptiveCss = css.slice(css.lastIndexOf("/* v2.19.7 — readable welcome layout"));
  for (const rule of [
    "font-size:clamp(30px,4.6vh,46px)",
    "font-size:clamp(12px,1.55vh,14px)",
    "font-size:12px",
    "min-height:clamp(58px,7vh,72px)",
    'data-welcome-density="ultra-compact"',
    'data-welcome-width="narrow"'
  ]) assert.ok(adaptiveCss.includes(rule), "missing readable welcome rule: " + rule);
  assert.ok(adaptiveCss.includes(".welcome-prompt-copy small,"));
  assert.ok(adaptiveCss.includes(".welcome-prompt-arrow{display:none}"));
  assert.ok(app.includes("height<430?'ultra-compact'"));
  assert.ok(app.includes("height<680?'compact'"));
});
