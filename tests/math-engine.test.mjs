import test from "node:test";
import assert from "node:assert/strict";
import "../math-engine.js";
const math=globalThis.NimMathEngine;
const req=x=>JSON.stringify(x);
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,String(a)+" != "+String(b));
test("arithmetic, functions, constants, implicit multiplication",()=>{
 near(math.execute(req({op:"evaluate",expr:"2+3*(4-1)"})).value,11);
 near(math.execute(req({op:"evaluate",expr:"sqrt(81)+abs(-2)"})).value,11);
 near(math.execute(req({op:"evaluate",expr:"2x+3(x+1)",variable:"x",variables:{x:2}})).value,13);
 near(math.execute(req({op:"evaluate",expr:"π/2"})).value,Math.PI/2);
});
test("numerical definite integration for polynomial and trigonometric expressions",()=>{
 const a=math.execute(req({op:"integrate",expr:"x^2",lower:0,upper:1}));
 near(a.value,1/3,1e-9);assert.ok(a.error<1e-8);
 near(math.execute(req({op:"integrate",expr:"sin(x)",lower:0,upper:Math.PI})).value,2,1e-8);
});
test("reversed and zero-width integration intervals",()=>{
 near(math.execute(req({op:"integrate",expr:"x",lower:1,upper:0})).value,-.5);
 assert.equal(math.execute(req({op:"integrate",expr:"x",lower:2,upper:2})).value,0);
});
test("symbolically integrates and differentiates polynomials",()=>{
 assert.equal(math.execute(req({op:"integrate_symbolic",expr:"3*x^2+2*x+1"})).display,"x^3 + x^2 + x + C");
 const d=math.execute(req({op:"integrate_symbolic",expr:"3*x^2+2*x+1",lower:0,upper:1}));
 near(d.value,3);
 assert.equal(math.execute(req({op:"differentiate_symbolic",expr:"3*x^3-2*x+7"})).display,"9*x^2 - 2");
});
test("numeric derivative and finite sums",()=>{
 near(math.execute(req({op:"differentiate",expr:"sin(x)",at:1,step:1e-6})).value,Math.cos(1),1e-8);
 const s=math.execute(req({op:"sum",expr:"1/n^2",variable:"n",from:1,to:1000}));
 assert.equal(s.terms,1000);near(s.value,1.64393456668,1e-10);
});
test("rejects free-form notation, unsupported symbolic forms and code",()=>{
 assert.throws(()=>math.execute("int_0^1 x^2 dx"),/JSON形式/);
 assert.throws(()=>math.execute(req({op:"integrate_symbolic",expr:"sin(x)"})),/多項式/);
 assert.throws(()=>math.execute(req({op:"evaluate",expr:"fetch('https://example.com')"})));
 assert.throws(()=>math.execute(req({op:"evaluate",expr:"1/0"})),/0では割れません/);
});
test("validates operation schemas and resource limits",()=>{
 assert.throws(()=>math.execute(req({op:"evaluate",expr:"2+2",lower:0})),/指定できません/);
 assert.throws(()=>math.execute(req({op:"integrate",expr:"x"})),/lowerとupper/);
 assert.throws(()=>math.execute(req({op:"sum",expr:"n",variable:"n",from:0,to:100001})),/項数/);
});
