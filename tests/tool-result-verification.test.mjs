import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("auto tool execution uses the shared verified execution boundary before caching success", () => {
  const execution = app.indexOf("NimAgentReliability.runVerifiedTool");
  const verification = app.indexOf("NimOrchestratorTools.verifyToolResult", execution);
  const success = app.indexOf("return {content:String(content??''),ok:true,durationMs:execution.durationMs}", verification);
  assert.ok(execution >= 0, "shared verified execution must exist");
  assert.ok(verification > execution, "the production verifier must be passed to the boundary");
  assert.ok(success > verification, "only verified results may be returned as successful");
});

test("tool execution failures use a bounded, idempotency-aware retry decision", () => {
  const failureBlock = app.slice(app.indexOf("const message=NimAgentReliability.sanitizeErrorMessage"));
  assert.match(failureBlock, /NimAgentReliability\.decideRetry/);
  assert.match(failureBlock, /retry\.retry/);
  assert.match(failureBlock, /retryReason:retry\.reason/);
});

test("tool execution activity records duration and redacts visible error messages", () => {
  assert.match(app, /NimAgentReliability\.formatDuration/);
  assert.match(app, /sanitizeErrorMessage\(content\|\|'原因不明',220\)/);
  assert.match(app, /durationMs:Number\(item\.result\.durationMs\)\|\|0/);
});
