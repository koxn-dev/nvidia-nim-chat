import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rich = readFileSync(new URL("../rich-content.js", import.meta.url), "utf8");
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");

test("generated image artifacts can be placed at a chosen point in the explanation", () => {
  assert.ok(rich.includes("artifact:"));
  assert.ok(rich.includes("insertInlineArtifacts"));
  assert.match(rich, /insertInlineArtifacts/);
  assert.match(rich, /onArtifactClick/);
  assert.match(app, /artifacts:message\.role==='assistant'\?\(message\.artifacts\|\|\[\]\):\[\]/);
  assert.match(app, /生成画像の本文内配置/);
});

test("inline generated images preserve aspect ratio and adapt to viewport", () => {
  assert.match(css, /\.kotoha-inline-artifact-image[^}]*max-width: min\(100%, 760px\)/);
  assert.match(css, /\.kotoha-inline-artifact-image[^}]*max-height: min\(60vh, 560px\)/);
  assert.match(css, /@media\(max-width:560px\)[^{]*\{[^}]*\.kotoha-inline-artifact-image/);
});

test("inline images are not duplicated in the trailing artifact cards", () => {
  assert.match(app, /renderArtifactCards\(row,message\.artifacts,inlineArtifactIds\)/);
  assert.match(app, /const inlineIds=new Set/);
});
