import test from "node:test";
import assert from "node:assert/strict";
import "../markdown.js";
const renderMarkdown=globalThis.NimMarkdown.renderMarkdown;
test("renders headings, emphasis, links and tables",()=>{
 const html=renderMarkdown("# Title\n\nA **bold** and *italic* word.\n\n[OpenAI](https://openai.com)\n\n| Name | Count |\n|:---|---:|\n| Apples | 3 |");
 assert.ok(html.includes("<h1>Title</h1>"));
 assert.ok(html.includes("<strong>bold</strong>"));
 assert.ok(html.includes("<em>italic</em>"));
 assert.ok(html.includes('href="https://openai.com"'));
 assert.ok(html.includes('class="markdown-table"'));
});
test("renders display mathematics in its own block",()=>{
 const slash=String.fromCharCode(92);
 const source="Before\n\n$$\n"+slash+"frac{1}{2}+"+slash+"sqrt{4}\n$$\n\nAfter";
 const html=renderMarkdown(source);
 assert.ok(html.includes('class="markdown-math-block"'));
 assert.ok(html.includes(slash+"["));
 assert.ok(html.includes(slash+"frac"));
});
test("preserves inline TeX and dollar-delimited math",()=>{
 const slash=String.fromCharCode(92);
 const source="A $x_i^2 + "+slash+"frac{1}{2}$ and "+slash+"("+slash+"sqrt{x_1}"+slash+") result.";
 const html=renderMarkdown(source);
 assert.ok(html.includes('markdown-inline-math'));
 assert.ok(html.includes(slash+"(x_i^2 + "+slash+"frac{1}{2}"+slash+")"));
 assert.ok(html.includes(slash+"("+slash+"sqrt{x_1}"+slash+")"));
});
test("inline and fenced code remain literal",()=>{
 const tick=String.fromCharCode(96),fence=tick.repeat(3);
 const html=renderMarkdown(tick+"$x_i^2$"+tick+"\n\n"+fence+"tex\n\\frac{1}{2}\n"+fence);
 assert.ok(html.includes('markdown-inline-code'));
 assert.ok(!html.includes('markdown-inline-math'));
 assert.ok(html.includes('markdown-code-block'));
});
test("raw HTML and dangerous URL schemes remain escaped",()=>{
 const html=renderMarkdown("<img src=x onerror=alert(1)>\n\n[bad](javascript:alert(1))");
 assert.ok(html.includes("&lt;img"));
 assert.ok(!html.includes('href="javascript:'));
});
