import test from "node:test";
import assert from "node:assert/strict";
import "../markdown.js";

const renderMarkdown = globalThis.NimMarkdown.renderMarkdown;

test("renders headings, paragraphs, emphasis, and links", () => {
  const html = renderMarkdown("# Title\n\nA **bold** and *italic* word with ~~removed~~ text.\n\n[OpenAI](https://openai.com)");
  assert.match(html, /<h1>Title<\/h1>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<del>removed<\/del>/);
  assert.match(html, /href="https:\/\/openai\.com"/);
});

test("renders fenced code blocks as escaped code and provides a copy control", () => {
  const html = renderMarkdown("```js\nconst value = \"<script>\";\n```");
  assert.match(html, /class="markdown-code-block"/);
  assert.match(html, /class="language-js"/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /class="code-copy"/);
  assert.doesNotMatch(html, /<script>/);
});

test("renders ordered lists, task lists, blockquotes, and horizontal rules", () => {
  const html = renderMarkdown("1. First\n2. Second\n\n- [x] Done\n- [ ] Todo\n\n> A quote\n\n---");
  assert.match(html, /<ol>/);
  assert.match(html, /<li>First<\/li>/);
  assert.match(html, /type="checkbox" disabled checked/);
  assert.match(html, /type="checkbox" disabled/);
  assert.match(html, /<blockquote>/);
  assert.match(html, /class="markdown-rule"/);
});

test("renders GFM-style tables with column alignment", () => {
  const html = renderMarkdown("| Name | Count |\n|:---|---:|\n| Apples | 3 |");
  assert.match(html, /class="markdown-table"/);
  assert.match(html, /text-align:left/);
  assert.match(html, /text-align:right/);
  assert.match(html, /<td style="text-align:left">Apples<\/td>/);
});

test("does not execute raw HTML or unsafe link and image schemes", () => {
  const html = renderMarkdown("<img src=x onerror=alert(1)>\n\n[bad](javascript:alert(1))\n\n![bad](javascript:alert(1))");
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.doesNotMatch(html, /src="javascript:/i);
  assert.match(html, /markdown-invalid-link/);
});

test("supports safe images, autolinks, and inline code", () => {
  const html = renderMarkdown("`npm test` https://example.com and ![chart](https://example.com/chart.png)");
  assert.match(html, /markdown-inline-code/);
  assert.match(html, /href="https:\/\/example\.com"/);
  assert.match(html, /src="https:\/\/example\.com\/chart\.png"/);
});

test('code blocks expose a downloadable file with the requested filename', () => {
  const source = ['```python filename=analysis.py', 'print(1)', '```'].join('\n');
  const html = renderMarkdown(source);
  assert.match(html, /class="code-download"/);
  assert.match(html, /data-filename="analysis\.py"/);
  assert.match(html, /class="code-copy"/);
});
test('download filename paths are reduced to a basename', () => {
  const source = ['```js filename=..\\..\\main.js', 'console.log(1)', '```'].join('\n');
  const html = renderMarkdown(source);
  assert.match(html, /data-filename="main\.js"/);
  assert.ok(!html.includes('data-filename="..'));
});


test("renders display math in a dedicated block without Markdown paragraph wrapping", () => {
  const html = renderMarkdown("Before\n\n$$\n\\frac{1}{2} + \\sqrt{4}\n$$\n\nAfter");
  assert.match(html, /class="markdown-math-block"/);
  assert.match(html, /\\\[\\frac\{1\}\{2\}/);
  assert.match(html, /<p>Before<\/p>/);
  assert.match(html, /<p>After<\/p>/);
});

test("keeps math delimiters inside inline and fenced code as literal code", () => {
  const tick = String.fromCharCode(96);
  const fence = tick.repeat(3);
  const source = tick + "$x^2$" + tick + "\n\n" + fence + "tex\n\\frac{1}{2}\n$$\n" + fence;
  const html = renderMarkdown(source);
  assert.match(html, /<code class="markdown-inline-code">\$x\^2\$<\/code>/);
  assert.match(html, /class="markdown-code-block"/);
  assert.match(html, /\$\$/);
});
