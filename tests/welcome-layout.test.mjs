import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("index.html");
const app = read("app.js");
const css = read("style.css");

test("welcome greeting content is grouped in a centered intro, separate from quick-start actions", () => {
  assert.match(html, /<div class="welcome-intro">[\\s\\S]*?id="welcomeGreeting"[\\s\\S]*?id="welcomeMessage"[\\s\\S]*?id="welcomeStatus"[\\s\\S]*?id="welcomeContext"[\\s\\S]*?<\\/div>\\s*<div class="welcome-section-head">/);
  assert.match(app, /function welcomeMarkup\\(\\)\\{return `<div class="welcome">[\\s\\S]*?<div class="welcome-intro">/);
});

test("welcome intro centers heading, copy, fallback status and date/time with compact spacing", () => {
  assert.match(css, /\\.welcome-intro\\s*\\{[^}]*text-align:center/s);
  assert.match(css, /\\.welcome-intro h1\\s*\\{[^}]*text-align:center/s);
  assert.match(css, /\\.welcome-intro \\.welcome-copy\\s*\\{[^}]*margin:0 auto[^}]*text-align:center/s);
  assert.match(css, /\\.welcome-intro \\.welcome-status\\s*\\{[^}]*margin:15px auto 0/);
  assert.match(css, /\\.welcome-intro \\.welcome-context\\s*\\{[^}]*text-align:center/);
  assert.match(css, /@media\\(max-width:760px\\)\\s*\\{[\\s\\S]*?\\.welcome-intro \\.welcome-context/);
});

test("the greeting layout does not change chat feed or composer structure", () => {
  assert.match(html, /id="messages"/);
  assert.match(html, /id="composer"/);
  assert.match(css, /\\.welcome-intro \\+ \\.welcome-section-head/);
});
