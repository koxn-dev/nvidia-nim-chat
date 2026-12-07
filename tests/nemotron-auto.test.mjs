import test from "node:test";
import assert from "node:assert/strict";
import "../nemotron-auto.js";
const auto=globalThis.NimNemotronAuto;
test("requires Omni, VL and Ultra while Lightning and Bolt are optional",()=>{
 const complete=auto.stackAvailability(auto.ORDER.map(k=>({id:auto.IDS[k]})));
 assert.equal(complete.available,true);
 const withoutBolt=auto.stackAvailability(auto.REQUIRED.map(k=>({id:auto.IDS[k]})));
 assert.equal(withoutBolt.available,true);
 assert.deepEqual(withoutBolt.missing,[]);
 assert.deepEqual(withoutBolt.optionalMissing,["lightning","bolt"]);
 assert.deepEqual(auto.stackAvailability([{id:auto.IDS.lightning}]).missing,["omni","vl","ultra"]);
});
test("parses valid router JSON",()=>{const d=auto.parseDecision('{"thought":"解析します","next_action":"omni","effort":"low","instruction":"画像を解析","is_final":false}');assert.equal(d.next_action,"omni");});
test("rejects invalid action and invalid final tool route but accepts Lightning final",()=>{assert.throws(()=>auto.parseDecision('{"thought":"x","next_action":"eval","effort":"high","instruction":"","is_final":false}'));assert.throws(()=>auto.parseDecision('{"thought":"x","next_action":"tool:calc","effort":"low","instruction":"2+2","is_final":true}'));assert.equal(auto.parseDecision('{"thought":"短い回答","next_action":"lightning","effort":"off","instruction":"回答","is_final":true}').next_action,"lightning");});
test("maps media to Omni",()=>{assert.equal(auto.chooseMediaAction(["audio","image"]),"omni");assert.equal(auto.chooseMediaAction(["video"]),"omni");assert.equal(auto.chooseMediaAction(["image"]),"vl");assert.equal(auto.chooseMediaAction(["text"]),null);});
test("router prompt requests operational status rather than private reasoning",()=>{assert.match(auto.routerSystemPrompt(),/内部推論や思考の逐語的な説明を出さない/);});

test("forces unprocessed media through Omni or VL before text-only agents and tools",()=>{
  assert.equal(auto.enforceMediaAction("bolt",["image"],false),"vl");
  assert.equal(auto.enforceMediaAction("tool:calc",["video"],false),"omni");
  assert.equal(auto.enforceMediaAction("vl",["image"],false),"vl");
  assert.equal(auto.enforceMediaAction("vl",["audio"],false),"omni");
  assert.equal(auto.enforceMediaAction("bolt",["image"],true),"bolt");
});

test("router prompt specifies structured math operations and symbolic scope",()=>{
 assert.match(auto.routerSystemPrompt(),/JSONオブジェクト文字列/);
 assert.match(auto.routerSystemPrompt(),/integrate_symbolic/);
 assert.match(auto.routerSystemPrompt(),/記号積分はNerdamerが解けた場合だけ/);
 assert.match(auto.routerSystemPrompt(),/Gauss-Kronrod法/);
 assert.match(auto.routerSystemPrompt(),/例:.*"op":"integrate"/);
});

test("workflow step plan counts image review, one Omni media pass and five reasoning steps",()=>{
 assert.deepEqual(auto.getStepPlan([]),{imageSteps:0,audioVideoSteps:0,normalSteps:5,totalSteps:5,hasImage:false,hasAudioVideo:false});
 assert.deepEqual(auto.getStepPlan(["image"]),{imageSteps:3,audioVideoSteps:0,normalSteps:5,totalSteps:8,hasImage:true,hasAudioVideo:false});
 assert.deepEqual(auto.getStepPlan(["audio"]),{imageSteps:0,audioVideoSteps:1,normalSteps:5,totalSteps:6,hasImage:false,hasAudioVideo:true});
 assert.deepEqual(auto.getStepPlan(["image","video"]),{imageSteps:3,audioVideoSteps:1,normalSteps:5,totalSteps:9,hasImage:true,hasAudioVideo:true});
});
test("avoids redundant review for clear high-confidence math images",()=>{
 const plain=auto.parseMediaReport(JSON.stringify({status:"clear",confidence:.95,task_type:"text",findings:"text",issues:[],uncertain_items:[]}));
 assert.equal(auto.shouldReviewMedia(plain,0,1),false);
 const math=auto.parseMediaReport(JSON.stringify({status:"clear",confidence:.98,task_type:"math",findings:"x^2",issues:[],uncertain_items:[]}));
 assert.equal(auto.shouldReviewMedia(math,0,1),false);
 const uncertain=auto.parseMediaReport(JSON.stringify({status:"clear",confidence:.91,task_type:"math",findings:"x^2",issues:[],uncertain_items:[]}));
 assert.equal(auto.shouldReviewMedia(uncertain,0,1),true);
 assert.equal(auto.shouldReviewMedia(math,0,2),true);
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

test("allows VL to be a direct final-answer model",()=>{
 const d=auto.parseDecision('{"thought":"中程度なのでVLで回答","next_action":"vl","effort":"low","instruction":"回答","is_final":true}');
 assert.equal(d.next_action,"vl");assert.equal(d.is_final,true);
});
test("routes quick prompts to Bolt, medium prompts to VL, and difficult tasks to Ultra",()=>{
 assert.equal(auto.classifyTask("こんにちは",[]).model,"lightning");
 assert.equal(auto.classifyTask("中学数学の一次方程式を説明して",[]).model,"vl");
 assert.equal(auto.classifyTask("このアルゴリズムの詳細設計と計算量証明を行って",[]).model,"ultra");
});
test("prefers VL for image tasks and Omni for audio or video",()=>{
 assert.equal(auto.classifyTask("この問題を解いて",["image"]).model,"vl");
 assert.equal(auto.classifyTask("会話を文字起こしして",["audio"]).model,"omni");
 assert.equal(auto.classifyTask("動画を要約して",["video"]).model,"omni");
});
test("normalizes non-tool decisions to the task's preferred model",()=>{
 const base={thought:"analysis",next_action:"ultra",effort:"high",instruction:"",is_final:false};
 assert.equal(auto.applyRoutingPolicy(base,auto.classifyTask("これを説明して",[]),[]).next_action,"vl");
 assert.equal(auto.applyRoutingPolicy(base,auto.classifyTask("短く挨拶して",[]),[]).next_action,"lightning");
 assert.equal(auto.applyRoutingPolicy(base,auto.classifyTask("複雑な証明を行って",[]),[]).next_action,"ultra");
});
test("never routes unprocessed media to text-only or final models",()=>{
 const base={thought:"x",next_action:"ultra",effort:"high",instruction:"",is_final:true};
 assert.equal(auto.applyRoutingPolicy(base,auto.classifyTask("問題を解く",[]),["image"]).next_action,"vl");
 assert.equal(auto.applyRoutingPolicy(base,auto.classifyTask("会話を要約する",[]),["audio"]).next_action,"omni");
});
test("preserves explicit local tool actions for the router to execute",()=>{
 const tool={thought:"calc",next_action:"tool:calc",effort:"off",instruction:'{"op":"evaluate","expr":"2+2"}',is_final:false};
 assert.equal(auto.applyRoutingPolicy(tool,auto.classifyTask("計算して",[]),[]).next_action,"tool:calc");
});
test("fallback chain moves upward for reliability",()=>{
 assert.equal(auto.fallbackModel("bolt"),"vl");
 assert.equal(auto.fallbackModel("vl"),"ultra");
 assert.equal(auto.fallbackModel("omni"),"vl");
});

test("empty text with no media defaults to VL rather than Bolt",()=>{
 assert.equal(auto.classifyTask("",[]).model,"vl");
});
test("ordinary explanations and summaries default to VL",()=>{
 assert.equal(auto.classifyTask("光合成について説明して",[]).model,"vl");
 assert.equal(auto.classifyTask("この文章を要約して",[]).model,"vl");
});

test("router guidance explicitly makes VL the medium-task default",()=>{
 assert.match(auto.routerSystemPrompt(),/中程度.*vl/);
 assert.match(auto.routerSystemPrompt(),/複雑な推論.*ultra/);
});

test("tool router is skipped for ordinary chat and used for deterministic tool intents",()=>{
 assert.equal(auto.shouldUseRouter("こんにちは"),false);
 assert.equal(auto.shouldUseRouter("光合成について説明して"),false);
 assert.equal(auto.shouldUseRouter("この文章を要約して"),false);
 assert.equal(auto.shouldUseRouter("17*23を計算して"),true);
 assert.equal(auto.shouldUseRouter("今何時？"),true);
 assert.equal(auto.shouldUseRouter("https://example.com を読んで要約して"),true);
 assert.equal(auto.shouldUseRouter("このコードを実行して"),true);
});
test("long multi-constraint prompts are classified as hard tasks",()=>{
 assert.equal(auto.classifyTask("この設計について詳しく教えて。".repeat(100),[]).model,"ultra");
});

test("accepts Lightning as a final route and keeps tool routes non-final",()=>{
 const result=auto.parseDecision(JSON.stringify({thought:"高速回答",next_action:"lightning",effort:"off",instruction:"回答を作成",is_final:true}));
 assert.equal(result.next_action,"lightning");
 assert.equal(result.is_final,true);
});

test("router and quick-answer model fall back to Super VL when Lightning is missing",()=>{
 const core=auto.REQUIRED.map(k=>({id:auto.IDS[k]}));
 assert.equal(auto.routerModel(core),"vl");
 assert.equal(auto.routerModel([...core,{id:auto.IDS.lightning}]),"lightning");
 const quick=auto.classifyTask("こんにちは",[]);
 assert.equal(auto.normalizeTaskProfile(quick,core).model,"vl");
 assert.equal(auto.normalizeTaskProfile(quick,[...core,{id:auto.IDS.lightning}]).model,"lightning");
});
test("optional Bolt routes fall back to Super VL when Bolt is absent",()=>{
 const base=auto.classifyTask("短い挨拶をして",[]);
 assert.equal(auto.normalizeTaskProfile({...base,model:"bolt"},auto.REQUIRED.map(k=>({id:auto.IDS[k]}))).model,"vl");
});
