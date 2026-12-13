import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("short welcome generations disable hidden reasoning and allow visible output room", () => {
  assert.match(app, /autoApplyEffort\(body,candidate\.engine,'off'\)/);
  assert.match(app, /max_tokens:256/);
  assert.match(app, /body\.chat_template_kwargs=Object\.assign/);
  assert.match(app, /enable_thinking:budget>0/);
});

test("Spark remains first choice and Pulsar is attempted as fallback", () => {
  const spark = app.indexOf("engine:'bolt',label:'Kotoha Spark'");
  const pulsar = app.indexOf("engine:'lightning',label:'Kotoha Pulsar'");
  assert.ok(spark >= 0 && pulsar > spark);
  assert.match(app, /A failure for Spark should not prevent trying the configured Pulsar fallback/);
});

test("welcome fallback keeps a diagnostic without showing a generic failure banner", () => {
  assert.match(app, /setWelcomeView\(context,welcomeFallback\(context\),'標準の挨拶を表示中',welcomeGenerationFailure/);
  assert.match(app, /statusNode\.title=String\(diagnostic\|\|''\)/);
  assert.doesNotMatch(app, /AI生成に失敗したため標準の挨拶を表示中/);
});
