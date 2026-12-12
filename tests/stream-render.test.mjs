import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import "../markdown.js";

test("streamed message flushes render both Markdown and closed math formulas", async () => {
  const source = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const match = source.match(/function flushStreamingMessage\(message\) \{([\s\S]*?)\n\}/);
  assert.ok(match, "stream flush function exists");
  const body = match[1];
  const markdownAt = body.indexOf("NimRichContent.renderInto(body,textOf(message.content)");
  const mathAt = body.indexOf("typesetMath(body)");
  assert.ok(markdownAt >= 0, "stream flush uses the rich-content parser, with Markdown fallback");
  assert.ok(mathAt > markdownAt, "stream flush typesets math after Markdown");
  assert.match(source, /const STREAM_RENDER_INTERVAL = 72/);
});

test("a formula becomes a math node when its closing delimiter arrives", () => {
  const slash = String.fromCharCode(92);
  const partial = "The result is $x^2 + " + slash + "frac{1}{2}";
  const complete = partial + "$.";
  const beforeClose = globalThis.NimMarkdown.renderMarkdown(partial);
  const afterClose = globalThis.NimMarkdown.renderMarkdown(complete);
  assert.ok(!beforeClose.includes("markdown-inline-math"));
  assert.ok(afterClose.includes("markdown-inline-math"));
  assert.ok(afterClose.includes(slash + "(x^2 + " + slash + "frac{1}{2}" + slash + ")"));
});
