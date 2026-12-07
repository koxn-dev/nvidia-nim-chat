import test from "node:test";
import assert from "node:assert/strict";
import "../math-engine.js";
import "../orchestrator-tools.js";
const tools=globalThis.NimOrchestratorTools;
test("legacy numeric evaluator remains compatible",()=>{
 assert.equal(tools.evaluateExpression("2 + 3 * (4 - 1)"),11);
 assert.equal(tools.evaluateExpression("(2 + 3)^2"),25);
 assert.equal(tools.evaluateExpression("-2^2"),-4);
 assert.equal(tools.evaluateExpression("sqrt(81)+abs(-2)"),11);
 assert.ok(Math.abs(tools.evaluateExpression("sin(pi/2)")-1)<1e-12);
 assert.equal(tools.evaluateExpression("max(3,9,4)"),9);
});
test("URL policy requires public HTTPS without credentials or literal IPs",()=>{
 assert.equal(tools.safeUrl("https://example.com/a").hostname,"example.com");
 assert.throws(()=>tools.safeUrl("http://example.com"),/HTTPS/);
 assert.throws(()=>tools.safeUrl("https://localhost"),/公開ドメイン/);
 assert.throws(()=>tools.safeUrl("https://192.168.0.1/"),/IPアドレス/);
 assert.throws(()=>tools.safeUrl("https://user:pass@example.com/"),/ユーザー名/);
});
test("JS sandbox validates empty and oversized code",()=>{
 assert.throws(()=>tools.validateJsCode("  "),/空です/);
 assert.throws(()=>tools.validateJsCode("x".repeat(12001)),/12,000/);
 assert.equal(tools.validateJsCode("console.log(1);"),"console.log(1);");
});
test("tool:calc accepts free-form math and symbolic operations",async()=>{
 assert.ok((await tools.execute("tool:calc","2+3*4")).includes("計算結果: 14"));
 assert.ok((await tools.execute("tool:calc","integrate(x^2,x)")).includes("記号積分"));
});
test("tool:calc returns numerical integration diagnostics",async()=>{
 const value=await tools.execute("tool:calc",JSON.stringify({op:"integrate",expr:"x^2",variable:"x",lower:0,upper:1}));
 assert.ok(value.includes("定積分の数値近似"));
 assert.ok(value.includes("推定絶対誤差"));
 assert.ok(value.includes("Gauss-Kronrod"));
});

test("tool:calc extracts Japanese instructions before parsing the formula",async()=>{
 assert.ok((await tools.execute("tool:calc","17*23を計算して")).includes("計算結果: 391"));
 assert.ok((await tools.execute("tool:calc","x^2を微分して")).includes("記号微分"));
 await assert.rejects(()=>tools.execute("tool:calc","これを計算して"),/数式|分離/);
});
