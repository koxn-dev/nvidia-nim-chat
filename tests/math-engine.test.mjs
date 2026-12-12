import test from "node:test";
import assert from "node:assert/strict";
import { executeMathRequest, executeMathText, evaluateExpression, extractMathExpression } from "../math-engine.js";
const req=(value)=>JSON.stringify(value);
const near=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<=tolerance,String(actual)+" != "+String(expected));

test("Math.js arithmetic, functions, constants, implicit multiplication and precedence",()=>{
 assert.equal(evaluateExpression("2 + 3 * (4 - 1)"),"11");
 assert.equal(evaluateExpression("2x + 3(x+1)",{variables:{x:2}}),"13");
 assert.equal(evaluateExpression("max(3,9,4)"),"9");
 assert.ok(Math.abs(Number(evaluateExpression("sin(pi/2)"))-1)<1e-12);
 assert.ok(Math.abs(Number(evaluateExpression("sin(45 deg)^2"))-.5)<1e-12);
});
test("Math.js matrices, complex numbers and units",()=>{
 assert.match(evaluateExpression("sqrt(-4)"),/2i/);
 assert.match(evaluateExpression("det([[-1,2],[3,1]])"),/-7/);
 assert.ok(evaluateExpression("12.7 cm to inch").includes("inch"));
});
test("exact fractions and high-precision arithmetic",()=>{
 assert.equal(executeMathRequest(req({op:"evaluate",expr:"1/3+1/6",mode:"exact"})).value,"1/2");
 assert.equal(executeMathRequest(req({op:"evaluate",expr:"0.1+0.2",mode:"high_precision"})).value,"0.3");
});
test("Nerdamer symbolic factorization, expansion, differentiation and integration",()=>{
 assert.ok(executeMathRequest(req({op:"factor",expr:"x^2-1"})).result.includes("x"));
 assert.ok(executeMathRequest(req({op:"expand",expr:"(x+1)^3"})).result.includes("x^3"));
 assert.ok(executeMathRequest(req({op:"differentiate_symbolic",expr:"sin(x^2)",variable:"x"})).result.includes("cos(x^2)"));
 const integral=executeMathRequest(req({op:"integrate_symbolic",expr:"sin(x)+cos(x)",variable:"x"})).result;
 assert.ok(integral.includes("sin(x)")||integral.includes("cos(x)"));
});
test("Nerdamer solves quadratic equations and linear systems",()=>{
 const roots=executeMathRequest(req({op:"solve",expr:"x^2-5*x+6",variable:"x"}));
 assert.equal(roots.solutions.length,2);
 assert.deepEqual(new Set(roots.solutions),new Set(["2","3"]));
 const system=executeMathRequest(req({op:"solve_system",equations:["x+y=5","x-y=1"],variables:["x","y"]}));
 assert.ok(system.result.includes("x => 3"));
 assert.ok(system.result.includes("y => 2"));
});
test("adaptive Gauss-Kronrod integration reports estimated error and evaluations",()=>{
 const result=executeMathRequest(req({op:"integrate",expr:"sin(x)",variable:"x",lower:0,upper:"pi"}));
 near(result.value,2,1e-10);
 assert.ok(result.estimatedError<1e-9);
 assert.ok(result.evaluations>=15);
 near(executeMathRequest(req({op:"integrate",expr:"x",lower:1,upper:0})).value,-.5);
 assert.equal(executeMathRequest(req({op:"integrate",expr:"x",lower:2,upper:2})).value,0);
});
test("numeric differentiation and compensated finite summation",()=>{
 near(executeMathRequest(req({op:"differentiate",expr:"exp(x)",variable:"x",at:0})).value,1,1e-8);
 const result=executeMathRequest(req({op:"sum",expr:"1/n^2",variable:"n",from:1,to:1000}));
 assert.equal(result.terms,1000);
 near(result.value,1.64393456668,1e-10);
});
test("free-form expressions, calculus notation and LaTeX fractions",()=>{
 assert.ok(executeMathText("2+3*4").includes("計算結果: 14"));
 assert.ok(executeMathText("integrate(x^2,x)").includes("記号積分"));
 near(executeMathRequest("int_0^1 x^2 dx").value,1/3,1e-9);
 near(executeMathRequest(String.fromCharCode(92)+"int_{0}^{1} x^2 dx").value,1/3,1e-9);
 const slash=String.fromCharCode(92);
 assert.equal(evaluateExpression(slash+"frac{1}{2}+"+slash+"sqrt{9}"),"3.5");
});
test("operation schemas and unsafe or oversized expressions are rejected",()=>{
 assert.throws(()=>executeMathRequest(req({op:"evaluate",expr:"2+2",extra:"bad"})));
 assert.throws(()=>evaluateExpression("import('https://example.com')"));
 assert.throws(()=>evaluateExpression("constructor.constructor(1)"));
 assert.throws(()=>evaluateExpression("x=5"));
 assert.throws(()=>evaluateExpression("1;2"));
 assert.throws(()=>evaluateExpression("9".repeat(6001)));
});
test("unsupported symbolic operations fail rather than returning an unevaluated formula",()=>{
 assert.throws(()=>executeMathRequest(req({op:"integrate_symbolic",expr:"sin(x)^sin(x)"})));
});

test("Japanese instructions are separated from mathematical expressions",()=>{
 assert.equal(extractMathExpression("2+2を計算して"),"2+2");
 assert.equal(extractMathExpression("次の式を計算して: 3x+2"),"3x+2");
 assert.equal(extractMathExpression("x^2を微分して"),"x^2");
 assert.ok(executeMathText("2+2を計算して").includes("計算結果: 4"));
 assert.ok(executeMathText("x^2を微分して").includes("記号微分:"));
 assert.equal(executeMathRequest(JSON.stringify({op:"evaluate",expr:"2+2を計算して"})).value,"4");
 assert.throws(()=>executeMathText("これを計算して"),/数式|分離/);
 assert.throws(()=>evaluateExpression("2+2を計算して"),/日本語/);
});

test("validates structured calc tasks and rejects Japanese, unknown LaTeX and function definitions",()=>{
 assert.deepEqual(NimMathEngine.validateCalcTask({op:"evaluate",expr:"2+2"}),{op:"evaluate",expr:"2+2"});
 assert.equal(NimMathEngine.validateCalcTask({op:"integrate",expr:"sin(x)",var:"x",min:0,max:1}).op,"integrate_numeric");
 assert.throws(()=>NimMathEngine.validateCalcTask({op:"evaluate",expr:"2+2 を計算して"}),/日本語|全角/);
 assert.throws(()=>NimMathEngine.validateCalcTask({op:"evaluate",expr:"\\diamond(x)"}),/独自記号|definitions/);
 assert.throws(()=>NimMathEngine.validateCalcTask({op:"evaluate",expr:"I(k)=k^2"}),/関数定義/);
 assert.throws(()=>NimMathEngine.validateCalcTask({op:"factor",expr:"x=2"}),/等式/);
});

test("empty or non-numeric numeric bounds and tolerances are rejected",()=>{
 assert.throws(()=>executeMathRequest(req({op:"integrate",expr:"x",lower:"",upper:1})),/空でない有限数値/);
 assert.throws(()=>executeMathRequest(req({op:"integrate",expr:"x",lower:0,upper:1,absoluteTolerance:""})),/空でない有限数値/);
 assert.throws(()=>executeMathRequest(req({op:"integrate",expr:"x",lower:null,upper:1})),/空でない有限数値/);
});
test("symbolic equation roots include residual substitution checks",()=>{
 const result=executeMathRequest(req({op:"solve",expr:"x^2-5*x+6",variable:"x"}));
 assert.equal(result.solutions.length,2);
 assert.equal(result.verification.length,2);
 assert.equal(result.allVerified,true);
 assert.ok(result.verification.every(item=>item.residual<=1e-8&&item.verified));
 const complex=executeMathRequest(req({op:"solve",expr:"x^2+1",variable:"x"}));
 assert.equal(complex.solutions.length,2);
 assert.equal(complex.allVerified,true);
});
test("numeric differentiation rejects an unrepresentable step",()=>{
 assert.throws(()=>executeMathRequest(req({op:"differentiate",expr:"x^2",variable:"x",at:1e300,step:1e-30})),/数値精度の限界/);
});
test("fraction, high precision and division-by-zero behavior are explicit",()=>{
 assert.equal(executeMathRequest(req({op:"evaluate",expr:"1/7",mode:"exact"})).value,"1/7");
 assert.equal(executeMathRequest(req({op:"evaluate",expr:"0.1+0.2",mode:"high_precision"})).value,"0.3");
 assert.throws(()=>executeMathRequest(req({op:"evaluate",expr:"1/0"})),/有限/);
});

test("zero-width integration validates the integrand before returning zero",()=>{
 assert.equal(executeMathRequest(req({op:"integrate",expr:"x^2",lower:2,upper:2})).value,0);
 assert.throws(()=>executeMathRequest(req({op:"integrate",expr:"unknown_function(x)",lower:2,upper:2})),/解析|評価|関数/);
});
test("symbolic derivatives and antiderivatives receive numerical sample checks",()=>{
 const derivative=executeMathRequest(req({op:"differentiate_symbolic",expr:"x^2+3*x","variable":"x"}));
 assert.equal(derivative.verification.verified,true);
 const integral=executeMathRequest(req({op:"integrate_symbolic",expr:"sin(x)+cos(x)","variable":"x"}));
 assert.equal(integral.verification.verified,true);
});
test("solve_system returns assignments with equation residual verification",()=>{
 const result=executeMathRequest(req({op:"solve_system",equations:["x+y=5","x-y=1"],variables:["x","y"]}));
 assert.equal(result.assignments.length,1);
 assert.equal(result.verification.length,1);
 assert.equal(result.verification[0].verified,true);
 assert.ok(result.verification[0].checks.every(check=>check.residual<=1e-8));
});
test("structured task validator supports solve systems, sums, limits and numeric derivatives",()=>{
 const system=NimMathEngine.validateCalcTask({op:"solve_system",equations:["x+y=5","x-y=1"],variables:["x","y"]});
 assert.equal(system.op,"solve_system");
 assert.equal(NimMathEngine.validateCalcTask({op:"sum",expr:"1/n^2",var:"n",from:1,to:10}).op,"sum");
 assert.equal(NimMathEngine.validateCalcTask({op:"limit",expr:"sin(x)/x",var:"x",point:0}).op,"limit");
 assert.equal(NimMathEngine.validateCalcTask({op:"differentiate_numeric",expr:"x^2",var:"x",at:2}).op,"differentiate");
 assert.throws(()=>NimMathEngine.validateCalcTask({op:"solve_system",equations:["x+y=5"],variables:["x","x"]}),/重複/);
});

test("structured validator preserves derivative order and rejects ambiguous mixed modes",()=>{
 const second=NimMathEngine.validateCalcTask({op:"differentiate",expr:"x^3",var:"x",order:2});
 assert.equal(second.op,"differentiate");assert.equal(second.order,2);
 const numeric=NimMathEngine.validateCalcTask({op:"differentiate_numeric",expr:"x^2",var:"x",at:2});
 assert.equal(numeric.op,"differentiate");assert.equal(numeric.at,2);
 assert.throws(()=>NimMathEngine.validateCalcTask({op:"differentiate_numeric",expr:"x^2",var:"x"}),/atが必要/);
 assert.throws(()=>NimMathEngine.validateCalcTask({op:"differentiate",expr:"x^2",var:"x",at:2,order:2}),/同時に指定できません/);
 assert.throws(()=>NimMathEngine.validateCalcTask({op:"differentiate_symbolic",expr:"x^2",var:"x",at:2}),/未対応フィールド/);
});

test("normalizes common Unicode math symbols, Greek letters and superscripts",()=>{
 assert.equal(evaluateExpression("2 × 3 + 8 ÷ 4"),"8");
 assert.equal(evaluateExpression("2² + 3³"),"31");
 assert.equal(evaluateExpression("α²+β²",{variables:{alpha:3,beta:4}}),"25");
 assert.equal(evaluateExpression("3 ≤ 4"),"true");
 assert.equal(evaluateExpression("5 ≠ 4"),"true");
 assert.equal(evaluateExpression("√9 + ∛8"),"5");
 assert.equal(evaluateExpression("⌊2.9⌋ + ⌈2.1⌉"),"5");
});
test("translates common extended LaTeX operators and roots",()=>{
 const slash=String.fromCharCode(92);
 assert.equal(evaluateExpression(slash+"frac{1}{2} + "+slash+"sqrt[3]{8}"),"1.5");
 assert.equal(evaluateExpression("2 "+slash+"times 3 "+slash+"leq 6"),"true");
 assert.equal(evaluateExpression(slash+"alpha^2+1",{variables:{alpha:2}}),"5");
});
test("expands user-defined binary operators and named functions safely",()=>{
 const operator={kind:"operator",symbol:"⋄",parameters:["a","b"],expression:"a^2+b^2"};
 const result=executeMathRequest(req({op:"evaluate",expr:"2 ⋄ 3",definitions:[operator]}));
 assert.equal(result.value,"13");
 assert.equal(result.customDefinitions.length,1);
 const nested=executeMathRequest(req({op:"evaluate",expr:"(2 ⋄ 3) ⋄ 4",definitions:[operator]}));
 assert.equal(nested.value,"185");
 const fn=executeMathRequest(req({op:"evaluate",expr:"I(4)",definitions:[{kind:"function",name:"I",parameters:["k"],expression:"k^2+1"}]}));
 assert.equal(fn.value,"17");
});
test("custom definitions carry through structured task validation and equation solving",()=>{
 const definitions=[{kind:"function",name:"f",parameters:["x"],expression:"x^2+1"}];
 const validated=NimMathEngine.validateCalcTask({op:"evaluate",expr:"f(3)",definitions});
 assert.deepEqual(validated.definitions,definitions);
 assert.equal(executeMathRequest(req(validated)).value,"10");
 const solved=NimMathEngine.validateCalcTask({op:"solve",expr:"f(x)=10",var:"x",definitions});
 assert.equal(executeMathRequest(req(solved)).solutions.length,2);
});
test("rejects cyclic or unsafe custom definitions and malformed custom operators",()=>{
 assert.throws(()=>executeMathRequest(req({op:"evaluate",expr:"f(2)",definitions:[{kind:"function",name:"f",parameters:["x"],expression:"f(x)+1"}]})),/循環/);
 assert.throws(()=>executeMathRequest(req({op:"evaluate",expr:"2 ⋄ 3",definitions:[{kind:"operator",symbol:"⋄",parameters:["a","b"],expression:"process.exit()"}]})),/安全|解析|評価|標準/);
 assert.throws(()=>executeMathRequest(req({op:"evaluate",expr:"2 ⋄ 3",definitions:[{kind:"operator",symbol:"∑",parameters:["a","b"],expression:"a+b"}]})),/演算子/);
});
