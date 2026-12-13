import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const pkg = JSON.parse(read("package.json"));
const html = read("index.html");
const readme = read("README.md");

test("release version is a valid stable semantic version", () => {
  assert.match(pkg.version, /^[0-9]+[.][0-9]+[.][0-9]+$/);
});

test("every local CSS and JavaScript asset uses the package version for cache busting", () => {
  const references = [...html.matchAll(/(?:src|href)="([^"]+[.](?:js|css))[?]v=([^"]+)"/g)];
  assert.ok(references.length > 0, "HTML must reference versioned local assets");
  const mismatches = references
    .filter(([, , version]) => version !== pkg.version)
    .map(([, path, version]) => path + ": " + version);
  assert.deepEqual(mismatches, [], "all local assets must share package.json version");
});

test("local Worker entrypoints and imported bundles use the current package cache version", () => {
  const mathClient = read("math-engine-client.js");
  const mathWorker = read("math-worker.js");
  const pythonRunner = read("python-runner.js");
  assert.ok(mathClient.includes("math-worker.js?v=" + pkg.version));
  assert.ok(mathWorker.includes("math-engine.bundle.js?v=" + pkg.version));
  assert.ok(pythonRunner.includes("python-worker.js?v=" + pkg.version));
});

test("README changelog starts with the current package version", () => {
  const firstHeading = readme.match(/^## v([^ ]+)/m)?.[1];
  assert.equal(firstHeading, pkg.version);
});
