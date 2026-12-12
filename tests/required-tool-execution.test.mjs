import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("required tool tasks request an actual tool call on the first agent round", () => {
  assert.match(app, /body\.tool_choice=options\.toolChoice==='required'\?'required':'auto'/);
  assert.match(app, /const requireToolCall=round===0&&!!\(strategy&&strategy\.requiresToolLoop\)/);
  assert.match(app, /toolChoice:requireToolCall\?'required':'auto'/);
});

test("unsupported required tool choice falls back to auto without hiding the failure", () => {
  assert.match(app, /requiredChoiceUnsupported=requireToolCall&&/);
  assert.match(app, /tool_choice=requiredを受け付けないため、autoへフォールバック/);
  assert.match(app, /\[必須ツール未実行\]/);
  assert.match(app, /ツール処理は未実行です/);
});

test("tool-free conversations do not force tool calls", () => {
  assert.match(app, /const requireToolCall=round===0&&!!\(strategy&&strategy\.requiresToolLoop\)/);
});

test("tool loop respects classifier tool model and requested budget", () => {
  assert.match(app, /const preferredToolModel=profile\.toolModel/);
  assert.match(app, /if\(requested&&Number\.isInteger\(requested\.rounds\)&&Number\.isInteger\(requested\.calls\)\)/);
  assert.ok(app.indexOf("const requested=strategy&&strategy.toolBudget") < app.indexOf("const boundedPolicy=NimNemotronAuto.toolExecutionPolicy"));
});

test("required tool calls have deterministic recovery for common task kinds", () => {
  assert.match(app, /function buildRequiredToolFallback/);
  for (const name of ["get_current_time","fetch_url","search_web","search_papers","search_wikipedia","list_attachments"]) {
    assert.ok(app.includes("name='"+name+"'") || app.includes("name='"+name+"';") || app.includes("name='"+name+"'"), name);
  }
  assert.match(app, /Tool Recovery/);
});
