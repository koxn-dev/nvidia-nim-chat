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
