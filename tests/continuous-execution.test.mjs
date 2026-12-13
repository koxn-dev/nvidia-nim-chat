import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("continuous execution is opt-in and defaults to 40 requests per minute", () => {
  assert.match(app, /agentContinuousMode:false,agentRequestsPerMinute:40/);
  assert.match(html, /id="agentContinuousMode" type="checkbox"/);
  assert.match(html, /id="agentRequestsPerMinute" type="number" min="1" max="40"/);
});

test("continuous mode removes fixed round and tool-count budgets only when enabled", () => {
  assert.match(app, /const continuousMode=state\.prefs\.agentContinuousMode===true/);
  assert.match(app, /continuousMode\?\{rounds:Infinity,calls:Infinity\}:autoAgentBudget/);
  assert.match(app, /for\(let round=0;continuousMode\|\|round<budget\.rounds;round\+\+\)/);
  assert.match(app, /toolLimits=continuousMode\?\{\}/);
});

test("every actual NIM chat completion request passes through the rolling limiter", () => {
  const limiterAt = app.indexOf("state.agentRateLimiter.acquire(signal");
  const fetchAt = app.indexOf("fetch(endpoint('chat/completions')");
  assert.ok(limiterAt >= 0);
  assert.ok(fetchAt > limiterAt);
  assert.match(app, /state\.activeAutoMetrics\)state\.activeAutoMetrics\.apiCalls\+\+/);
});

test("the existing Stop action aborts the request and also cancels limiter waits", () => {
  assert.match(app, /if\(state\.busy\)\{if\(state\.controller\)state\.controller\.abort\(\);return;\}/);
  assert.match(app, /state\.agentRateLimiter\.acquire\(signal/);
});

test("continuous mode includes progress-stall and conversation-compaction guards", () => {
  assert.match(app, /noProgressRounds>=3/);
  assert.match(app, /messages\.length>30/);
  assert.match(app, /evidence\.length>100/);
});


test("chat composer exposes a persisted toggle for continuous mode and displays the configured rate", () => {
  assert.match(html, /id="agentContinuousToggle"[^>]*aria-pressed="false"/);
  assert.match(html, /id="agentContinuousToggleLabel">継続 OFF/);
  assert.match(html, /id="agentRateSummary"/);
  assert.match(app, /function updateAgentModeControl\(\)/);
  assert.match(app, /agentContinuousToggle'\)\.addEventListener\('click'/);
  assert.match(app, /state\.prefs\.agentContinuousMode=state\.prefs\.agentContinuousMode!==true/);
  assert.match(app, /persist\(\);\s*updateAgentModeControl\(\)/);
  assert.match(app, /if\(state\.busy\)\{setStatus\('実行中のモード変更はできません/);
});


test("RPM indicator is hidden when continuous execution is off and active only when on",()=>{
  assert.match(app,/rate\.hidden=!visible\|\|!enabled/);
  assert.match(app,/rate\.textContent='稼働中 · 上限 '\+rpm\+' RPM'/);
  assert.match(app,/rate\.classList\.toggle\('is-active',enabled\)/);
});
