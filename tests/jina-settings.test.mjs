import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("index.html");
const app = read("app.js");

test("Jina API key is a separate password field in settings", () => {
  assert.match(html, /id="jinaKey" type="password"/);
  assert.match(html, /Jina API Key/);
  assert.match(html, /jina\.ai\/api-dashboard\/key-manager/);
});

test("Jina API key is restored from and saved to browser configuration", () => {
  assert.match(app, /value\.jinaKey = value\.jinaKey\.trim\(\)/);
  assert.match(app, /#jinaKey'\)\.value=state\.config\.jinaKey/);
  assert.match(app, /jinaKey:\$\('#jinaKey'\)\.value\.trim\(\)/);
  assert.match(app, /localStorage\.setItem\(STORE\+'\.config',JSON\.stringify\(state\.config\)\)/);
});

test("delete-all-keys action clears NVIDIA and Jina keys from state, inputs and storage", () => {
  const start = app.indexOf("$('#clearKey').addEventListener('click',()=>{");
  const end = app.indexOf("$('#settings').addEventListener('submit'", start);
  assert.ok(start >= 0 && end > start, "key deletion event handler must exist");
  const handler = app.slice(start, end);
  assert.match(handler, /state\.config\.key=''/);
  assert.match(handler, /state\.config\.keys=\[\]/);
  assert.match(handler, /state\.config\.jinaKey=''/);
  assert.match(handler, /\$\('#key'\)\.value=''/);
  assert.match(handler, /\$\('#keyPool'\)\.value=''/);
  assert.match(handler, /\$\('#jinaKey'\)\.value=''/);
  assert.match(handler, /persist\(\)/);
  assert.match(html, /id="clearKey">すべてのAPIキーを削除/);
});
