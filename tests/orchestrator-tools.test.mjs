import test from "node:test";
import assert from "node:assert/strict";
import "../math-engine.js";
import "../orchestrator-tools.js";
const tools=globalThis.NimOrchestratorTools;
test("calculator parses arithmetic with precedence",()=>{assert.equal(tools.evaluateExpression("2 + 3 * (4 - 1)"),11);assert.equal(tools.evaluateExpression("(2 + 3)^2"),25);assert.equal(tools.evaluateExpression("-2^2"),-4);});
test("calculator supports functions and constants",()=>{assert.equal(tools.evaluateExpression("sqrt(81)+abs(-2)"),11);assert.ok(Math.abs(tools.evaluateExpression("sin(pi/2)")-1)<1e-12);assert.equal(tools.evaluateExpression("max(3,9,4)"),9);});
test("calculator rejects code, division by zero and huge powers",()=>{assert.throws(()=>tools.evaluateExpression("alert(1)"),/未対応/);assert.throws(()=>tools.evaluateExpression("2/0"),/0では割れません/);assert.throws(()=>tools.evaluateExpression("2^1001"),/指数が大きすぎます/);assert.throws(()=>tools.evaluateExpression("2;fetch('https://example.com')"),/使用できない文字/);});
test("URL policy requires public HTTPS without credentials or literal IPs",()=>{assert.equal(tools.safeUrl("https://example.com/a").hostname,"example.com");assert.throws(()=>tools.safeUrl("http://example.com"),/HTTPS/);assert.throws(()=>tools.safeUrl("https://localhost"),/公開ドメイン/);assert.throws(()=>tools.safeUrl("https://192.168.0.1/"),/IPアドレス/);assert.throws(()=>tools.safeUrl("https://user:pass@example.com/"),/ユーザー名/);});
test("JS sandbox validates empty and oversized code",()=>{assert.throws(()=>tools.validateJsCode("  "),/空です/);assert.throws(()=>tools.validateJsCode("x".repeat(12001)),/12,000/);assert.equal(tools.validateJsCode("console.log(1);"),"console.log(1);");});

test("tool:calc runs a structured definite integral",async()=>{
 const value=await tools.execute("tool:calc",JSON.stringify({op:"integrate",expr:"x^2",variable:"x",lower:0,upper:1}));
 assert.match(value,/定積分の数値近似: 0\.333333333333/);
});
test("tool:calc rejects ambiguous free-form integral notation",async()=>{
 await assert.rejects(()=>tools.execute("tool:calc","int_0^1 x^2 dx"),/JSON形式/);
});
