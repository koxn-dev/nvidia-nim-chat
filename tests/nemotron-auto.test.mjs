import test from "node:test";
import assert from "node:assert/strict";
import "../nemotron-auto.js";
const auto=globalThis.NimNemotronAuto;
test("requires all five model IDs",()=>{assert.equal(auto.stackAvailability(auto.ORDER.map(k=>({id:auto.IDS[k]}))).available,true);assert.deepEqual(auto.stackAvailability([{id:auto.IDS.lightning}]).missing,["bolt","omni","vl","ultra"]);});
test("parses valid router JSON",()=>{const d=auto.parseDecision('{"thought":"解析します","next_action":"omni","effort":"low","instruction":"画像を解析","is_final":false}');assert.equal(d.next_action,"omni");});
test("rejects invalid action and invalid final tool route",()=>{assert.throws(()=>auto.parseDecision('{"thought":"x","next_action":"eval","effort":"high","instruction":"","is_final":false}'));assert.throws(()=>auto.parseDecision('{"thought":"x","next_action":"tool:calc","effort":"low","instruction":"2+2","is_final":true}'));});
test("maps media to Omni",()=>{assert.equal(auto.chooseMediaAction(["audio","image"]),"omni");assert.equal(auto.chooseMediaAction(["video"]),"omni");assert.equal(auto.chooseMediaAction(["text"]),null);});
test("router prompt requests operational status rather than private reasoning",()=>{assert.match(auto.routerSystemPrompt(),/内部推論や思考の逐語的な説明を出さない/);});

test("forces unprocessed media through Omni or VL before text-only agents and tools",()=>{
  assert.equal(auto.enforceMediaAction("bolt",["image"],false),"omni");
  assert.equal(auto.enforceMediaAction("tool:calc",["video"],false),"omni");
  assert.equal(auto.enforceMediaAction("vl",["image"],false),"vl");
  assert.equal(auto.enforceMediaAction("vl",["audio"],false),"omni");
  assert.equal(auto.enforceMediaAction("bolt",["image"],true),"bolt");
});

test("router prompt specifies structured math operations and symbolic scope",()=>{
 assert.match(auto.routerSystemPrompt(),/JSONオブジェクト文字列/);
 assert.match(auto.routerSystemPrompt(),/integrate_symbolic/);
 assert.match(auto.routerSystemPrompt(),/多項式のみ/);
 assert.match(auto.routerSystemPrompt(),/定積分のJSON例/);
});

test("image-specific step plan adds up to three steps before the normal five-step workflow",()=>{
 assert.deepEqual(auto.getStepPlan([]),{imageSteps:0,normalSteps:5,totalSteps:5,hasImage:false});
 assert.deepEqual(auto.getStepPlan(["image"]),{imageSteps:3,normalSteps:5,totalSteps:8,hasImage:true});
 assert.deepEqual(auto.getStepPlan(["audio"]),{imageSteps:0,normalSteps:5,totalSteps:5,hasImage:false});
});
test("skips extra image review for clean text, but reviews problem and math images",()=>{
 const plain=auto.parseMediaReport(JSON.stringify({status:"clear",confidence:.95,task_type:"text",findings:"text",issues:[],uncertain_items:[]}));
 assert.equal(auto.shouldReviewMedia(plain,0,1),false);
 const math=auto.parseMediaReport(JSON.stringify({status:"clear",confidence:.98,task_type:"math",findings:"x^2",issues:[],uncertain_items:[]}));
 assert.equal(auto.shouldReviewMedia(math,0,1),true);
 assert.equal(auto.shouldReviewMedia(math,1,1),false);
});
test("unreadable and malformed image reports request repeated review",()=>{
 const report=auto.parseMediaReport(JSON.stringify({status:"needs_review",confidence:.4,task_type:"math",issues:["blur"],uncertain_items:["x or ×"]}));
 assert.equal(auto.shouldReviewMedia(report,1,1),true);
 const malformed=auto.parseMediaReport("cannot read this image");
 assert.equal(malformed.valid,false);assert.equal(auto.shouldReviewMedia(malformed,1,1),true);
});
test("image analysis prompts request structured objective reports",()=>{
 assert.match(auto.imageAnalysisPrompt("primary"),/JSONオブジェクト/);
 assert.match(auto.imageAnalysisPrompt("review",{issues:["blur"]}),/画像そのものと照合/);
});
