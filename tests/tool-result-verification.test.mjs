import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("auto tool results are verified before being marked successful and cached", () => {
  const execution = app.indexOf("let content=await executeAutoToolCall");
  const verification = app.indexOf("const verification=NimOrchestratorTools.verifyToolResult", execution);
  const failureGuard = app.indexOf("if(!verification.ok)", verification);
  const success = app.indexOf("return {content:String(content??''),ok:true}", verification);
  assert.ok(execution >= 0, "tool execution call must exist");
  assert.ok(verification > execution, "result verification must run after execution");
  assert.ok(failureGuard > verification, "failed verification must throw before success");
  assert.ok(success > failureGuard, "only verified results may be returned as successful");
});

test("tool execution failures retain retry classification and HTTP status", () => {
  const verificationBlock = app.slice(
    app.indexOf("const verification=NimOrchestratorTools.verifyToolResult"),
    app.indexOf("if(typeof content==='string')", app.indexOf("const verification=NimOrchestratorTools.verifyToolResult"))
  );
  assert.match(verificationBlock, /failure\.retryable=NimNemotronAuto\.isRetryableToolFailure/);
  assert.match(verificationBlock, /failure\.status=verification\.status/);
});
