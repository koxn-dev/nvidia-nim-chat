import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../kotoha-profiles.js", import.meta.url), "utf8");
const context = { module: { exports: {} } };
vm.runInNewContext(source, context, { filename: "kotoha-profiles.js" });
const profiles = context.module.exports;

test("four Kotoha specialist profiles retain stable IDs and labels", () => {
  assert.deepEqual([...profiles.list()].map((item) => item.label), [
    "Kotoha Orbit"
  ]);
  assert.equal(profiles.get("nemotron-auto").key, "orbit");
  assert.equal(profiles.get("kotoha-axiom").label, "Kotoha Kepler");
  assert.equal(profiles.get("kotoha-atlas").label, "Kotoha Nova");
  assert.equal(profiles.get("kotoha-forge").label, "Kotoha Nebula");
  assert.equal(profiles.isProfileId("kotoha-atlas"), true);
  assert.equal(profiles.isProfileId("nvidia/example-model"), false);
  assert.equal(profiles.resolveSpecialist({kind:"math"}).key,"axiom");
  assert.equal(profiles.resolveSpecialist({kind:"research"}).key,"atlas");
  assert.equal(profiles.resolveSpecialist({kind:"artifact"}).key,"forge");
  assert.equal(profiles.resolveSpecialist({kind:"conversation"}).key,"orbit");
  assert.equal(profiles.resolveSpecialist({kind:"general"},"この主張の論理的な矛盾と反例を検証して").key,"axiom");
});

test("Axiom prioritizes Math Worker and rigorous reasoning for mathematical proofs", () => {
  const result = profiles.specializeTaskProfile("kotoha-axiom", {
    kind: "math", level: "medium", localMathTaskCount: 0, model: "vl",
    effort: "medium", allowedTools: [], toolBudget: { rounds: 2, calls: 3 }
  }, "この式を厳密に証明して、反例がないか確認して", {
    availableModelKeys: ["lightning", "vl", "ultra"]
  });
  assert.equal(result.kind, "math");
  assert.equal(result.execution, "nim-parse-then-math-worker");
  assert.equal(result.model, "ultra");
  assert.ok(result.allowedTools.includes("calculate"));
  assert.ok(result.allowedTools.includes("run_python"));
  assert.equal(result.kotohaProfile, "axiom");
});

test("Atlas exposes research tools for research-oriented requests", () => {
  const result = profiles.specializeTaskProfile("kotoha-atlas", {
    kind: "general", level: "medium", model: "vl", effort: "low",
    allowedTools: [], toolBudget: { rounds: 2, calls: 3 }
  }, "最新の研究動向を複数の論文と公式資料で調査して比較", {
    availableModelKeys: ["lightning", "vl"], documentCount: 0
  });
  assert.equal(result.kind, "research");
  assert.equal(result.execution, "server-research-search");
  for (const tool of ["search_web", "search_papers", "search_wikipedia", "fetch_url"]) {
    assert.ok(result.allowedTools.includes(tool));
  }
  assert.equal(result.requiresToolLoop, true);
});

test("Forge prioritizes code execution and artifact tools when requested", () => {
  const result = profiles.specializeTaskProfile("kotoha-forge", {
    kind: "general", level: "medium", model: "vl", effort: "low",
    allowedTools: [], toolBudget: { rounds: 2, calls: 3 }
  }, "HTMLとJavaScriptでアプリを作成して、ブラウザで動作テストして", {
    availableModelKeys: ["lightning", "vl"]
  });
  assert.equal(result.kind, "artifact");
  assert.equal(result.requiresToolLoop, true);
  assert.ok(result.allowedTools.includes("create_artifact"));
  assert.ok(result.allowedTools.includes("run_javascript"));
});


test("Auto orchestration exposes only Kotoha-series engine labels", () => {
  assert.deepEqual(["lightning","bolt","omni","vl","ultra"].map((key) => profiles.engineLabel(key)), [
    "Kotoha Pulsar", "Kotoha Spark", "Kotoha Echo", "Kotoha Lumen", "Kotoha Zenith"
  ]);
  assert.equal(profiles.engineLabel("unknown-provider/model"), "Kotoha Orbit");
});
