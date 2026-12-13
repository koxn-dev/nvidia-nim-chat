import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../api-config.js";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const pkg = JSON.parse(read("package.json"));
const config = globalThis.NimApiConfig;

test("custom API endpoints require HTTPS, except loopback development endpoints", () => {
  assert.equal(config.parseBase("https://api.example.com/v1/"), "https://api.example.com/v1");
  assert.equal(config.parseBase("http://localhost:8000/v1"), "http://localhost:8000/v1");
  assert.equal(config.parseBase("http://127.0.0.1:8000"), "http://127.0.0.1:8000");
  assert.throws(() => config.parseBase("http://api.example.com/v1"), /HTTPS/);
  assert.throws(() => config.parseBase("javascript:alert(1)"), /HTTPS/);
});

test("custom API endpoint rejects embedded credentials, query strings and fragments", () => {
  assert.throws(() => config.parseBase("https://user:pass@api.example.com/v1"), /ユーザー名/);
  assert.throws(() => config.parseBase("https://api.example.com/v1?token=secret"), /クエリ/);
  assert.throws(() => config.parseBase("https://api.example.com/v1#fragment"), /フラグメント/);
  assert.throws(() => config.parseBase("https://api.example.com/v 1"), /空白・制御文字/);
});

test("invalid legacy settings fall back to the configured Worker", () => {
  assert.equal(config.normalizeBase("http://api.example.com/v1"), config.DEFAULT_API_BASE);
  assert.equal(config.normalizeBase("https://user:pass@example.com"), config.DEFAULT_API_BASE);
  assert.equal(config.normalizeBase(""), config.DEFAULT_API_BASE);
});

test("the Python Worker cache URL always matches the current release", () => {
  const source = read("python-runner.js");
  assert.ok(source.includes("python-worker.js?v=" + pkg.version));
  assert.ok(!/python-worker\.js\?v=2\.8\.22/.test(source));
});

test("Python execution has explicit import, builtin and workspace file restrictions", () => {
  const source = read("python-worker.js");
  assert.match(source, /_USER_MODULE_ALLOWLIST/);
  assert.match(source, /def _restricted_import/);
  assert.match(source, /def _workspace_open/);
  assert.match(source, /resolved\.parents/);
  assert.match(source, /_safe_builtins\.pop\(_blocked_builtin, None\)/);
  assert.match(source, /"__builtins__": _safe_builtins/);
});

test("ZIP document parsers use the reviewed JSZip release", () => {
  assert.match(read("file-lab.js"), /jszip@3\.10\.2/);
  assert.match(read("artifact-lab.js"), /jszip@3\.10\.2/);
  assert.doesNotMatch(read("file-lab.js") + read("artifact-lab.js"), /jszip@3\.10\.1/);
});

test("all local assets and visible release metadata use package version", () => {
  const html = read("index.html");
  assert.ok(html.includes("api-config.js?v=" + pkg.version));
  assert.ok(html.includes('id="appVersion" aria-label="アプリバージョン">v' + pkg.version));
  assert.ok([...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))\?v=([^"]+)"/g)]
    .every(([, , version]) => version === pkg.version));
});

test("weekly dependency update configuration covers npm and GitHub Actions", () => {
  const configText = read(".github/dependabot.yml");
  assert.match(configText, /package-ecosystem: "npm"/);
  assert.match(configText, /package-ecosystem: "github-actions"/);
  assert.equal((configText.match(/interval: "weekly"/g) || []).length, 2);
});
