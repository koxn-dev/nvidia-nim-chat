import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../tool-guidance.js";

const guidance = globalThis.NimToolGuidance;
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("every advertised agent tool has a dedicated operating guide", () => {
  const start = app.indexOf("const AUTO_AGENT_TOOLS=[");
  const end = app.indexOf("function buildAutoAgentTools(", start);
  assert.ok(start >= 0 && end > start);
  const catalog = app.slice(start, end);
  const names = [...catalog.matchAll(/name:'([^']+)'/g)].map(match => match[1]);
  assert.equal(names.length, 22);
  for (const name of names) assert.equal(guidance.hasGuide(name), true, "missing guide: " + name);
});

test("enrichTools appends individual instructions without changing schemas", () => {
  const tool = {
    type: "function",
    function: {
      name: "search_papers",
      description: "Search academic papers.",
      parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] }
    }
  };
  const [enriched] = guidance.enrichTools([tool]);
  assert.notEqual(enriched, tool);
  assert.match(enriched.function.description, /【個別運用指示】/);
  assert.match(enriched.function.description, /DOI/);
  assert.deepEqual(enriched.function.parameters, tool.function.parameters);
  assert.equal(tool.function.description, "Search academic papers.");
});

test("system guidance only lists tools that are actually available", () => {
  const tools = [{ function: { name: "search_web" } }, { function: { name: "fetch_url" } }];
  const result = guidance.buildSystemGuidance(tools, { kind: "web-search" });
  assert.match(result, /search_web → fetch_url/);
  assert.doesNotMatch(result, /search_papers/);
});

test("task-specific workflows cover the main tool groups", () => {
  const cases = [
    ["workspace", ["read_canvas", "update_canvas", "run_canvas_python"]],
    ["document", ["list_attachments", "search_attachment", "read_attachment"]],
    ["research", ["search_web", "search_papers", "search_wikipedia", "fetch_url"]],
    ["statistics", ["calculate_statistics", "run_python"]],
    ["artifact", ["create_artifact"]]
  ];
  for (const [kind, expected] of cases) {
    const result = guidance.buildSystemGuidance(expected.map(name => ({ function: { name } })), { kind });
    for (const name of expected) assert.ok(result.includes(name), kind + " should include " + name);
  }
});

test("browser entrypoint loads the guidance module before the application", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.indexOf("tool-guidance.js") < html.indexOf("app.js"));
  assert.match(app, /NimToolGuidance\.enrichTools/);
  assert.match(app, /NimToolGuidance\.buildSystemGuidance/);
});

test("search tool guidance requires Jina as primary and forbids automatic alternatives", () => {
  const tools = ["search_web", "search_papers", "search_wikipedia", "fetch_url"].map(name => ({ function: { name } }));
  const result = guidance.buildSystemGuidance(tools, { kind: "research" });
  assert.match(result, /検索処理の基盤はJina Search／Jina Reader/);
  assert.match(result, /別検索エンジンやWorkerで隠さない/);
  const descriptions = guidance.enrichTools(tools).map(item => item.function.description).join("\n");
  assert.match(descriptions, /Jina Searchを唯一の標準Web検索エンジン/);
  assert.match(descriptions, /Jina Searchで論文候補を発見/);
});

test("search guidance tells the agent how to distinguish image files from source pages", () => {
  const tools = [{ function: { name: "search_web" } }];
  const enriched = guidance.enrichTools(tools)[0].function.description;
  assert.match(enriched, /imageUrlと元ページURLを区別/);
  assert.match(enriched, /画像本体URLがない候補を画像として提示しない/);
});
