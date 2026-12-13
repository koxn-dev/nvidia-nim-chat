import test from "node:test";
import assert from "node:assert/strict";
import "../nemotron-auto.js";
const auto=globalThis.NimNemotronAuto;
test("Auto starts with any text-capable model; Omni and Ultra are optional",()=>{
 const all=auto.ORDER.map(k=>({id:auto.IDS[k]}));
 assert.equal(auto.stackAvailability(all).available,true);
 const vlOnly=auto.stackAvailability([{id:auto.IDS.vl}]);
 assert.equal(vlOnly.available,true);
 assert.deepEqual(vlOnly.missing,[]);
 assert.equal(vlOnly.mediaAvailable,false);
 assert.equal(vlOnly.ultraAvailable,false);
 assert.equal(auto.stackAvailability([{id:auto.IDS.lightning}]).available,true);
 assert.equal(auto.stackAvailability([{id:auto.IDS.omni}]).available,false);
 assert.equal(auto.stackAvailability([]).available,false);
});
test("parses valid router JSON",()=>{const d=auto.parseDecision('{"thought":"解析します","next_action":"omni","effort":"low","instruction":"画像を解析","is_final":false}');assert.equal(d.next_action,"omni");});
test("rejects invalid action and invalid final tool route but accepts Lightning final",()=>{assert.throws(()=>auto.parseDecision('{"thought":"x","next_action":"eval","effort":"high","instruction":"","is_final":false}'));assert.throws(()=>auto.parseDecision('{"thought":"x","next_action":"tool:calc","effort":"low","instruction":"2+2","is_final":true}'));assert.equal(auto.parseDecision('{"thought":"即答","next_action":"lightning","effort":"off","instruction":"回答","is_final":true}').next_action,"lightning");});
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

test("image-specific step plan adds up to three steps before the normal five-step workflow",()=>{
 assert.deepEqual(auto.getStepPlan([]),{imageSteps:0,normalSteps:5,totalSteps:5,hasImage:false});
 assert.deepEqual(auto.getStepPlan(["image"]),{imageSteps:3,normalSteps:5,totalSteps:8,hasImage:true});
 assert.deepEqual(auto.getStepPlan(["audio"]),{imageSteps:0,normalSteps:5,totalSteps:5,hasImage:false});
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
test("Lightning is reserved for trivial arithmetic; mathematical reasoning uses VL or Ultra",()=>{
 const arithmetic=auto.classifyTask("17*23を計算して",[]);
 assert.equal(arithmetic.model,"lightning");
 assert.equal(arithmetic.effort,"off");
 const algebra=auto.classifyTask("二次方程式 x^2 - 5x + 6 = 0 を解いて",[]);
 assert.equal(algebra.model,"vl");
 assert.equal(algebra.effort,"medium");
 const functionProblem=auto.classifyTask("二次関数 y=x^2-4x+1 の最大値と最小値を求めて",[]);
 assert.equal(functionProblem.model,"vl");
 const hard=auto.classifyTask("数列 a_n の漸化式を解いて一般項を導出し、収束することを厳密に証明して",[]);
 assert.equal(hard.model,"ultra");
 assert.equal(hard.effort,"high");
 assert.ok(hard.complexityScore>=5);
 assert.ok(hard.classificationSignals.includes("math_proof"));
});
test("math formula planning prefers capable models and only falls back to Lightning when necessary",()=>{
 const all=auto.ORDER.map(key=>({id:auto.IDS[key]}));
 const ordinary=auto.classifyTask("二次方程式 x^2 - 5x + 6 = 0 を解いて",[]);
 const hard=auto.classifyTask("微分方程式の一般解を求めて証明して",[]);
 assert.equal(auto.choosePlannerModel(ordinary,all),"vl");
 assert.equal(auto.choosePlannerModel(hard,all),"vl");
 assert.equal(auto.choosePlannerModel(hard,all.filter(item=>item.id!==auto.IDS.ultra)),"vl");
 assert.equal(auto.choosePlannerModel(hard,[{id:auto.IDS.lightning}]),"lightning");
});
test("does not downgrade hard math to Lightning when a preferred model is available",()=>{
 const all=auto.ORDER.map(key=>({id:auto.IDS[key]}));
 const hard=auto.classifyTask("難しい数学の応用問題を場合分けして解き、解の個数を厳密に証明して",[]);
 assert.equal(hard.model,"ultra");
 assert.equal(auto.applyRoutingPolicy({thought:"route",next_action:"lightning",effort:"off",instruction:"",is_final:true},hard,[]).next_action,"ultra");
 assert.equal(auto.normalizeTaskProfile(hard,all.filter(item=>item.id!==auto.IDS.ultra)).model,"vl");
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

test("router guidance prefers Lightning for quick tasks and VL for medium tasks",()=>{
 assert.match(auto.routerSystemPrompt(),/軽い一問一答はlightning/);
 assert.match(auto.routerSystemPrompt(),/中程度.*vl/);
 assert.match(auto.routerSystemPrompt(),/複雑な推論.*ultra/);
});

test("ordinary chat skips router calls while deterministic tool intents use it",()=>{
 assert.equal(auto.shouldUseRouter("こんにちは"),false);
 assert.equal(auto.shouldUseRouter("光合成について説明して"),false);
 assert.equal(auto.shouldUseRouter("この文章を要約して"),false);
 assert.equal(auto.shouldUseRouter("17*23を計算して"),true);
 assert.equal(auto.shouldUseRouter("今何時？"),true);
 assert.equal(auto.shouldUseRouter("https://example.com を読んで要約して"),true);
 assert.equal(auto.shouldUseRouter("このコードを実行して"),true);
});
test("verbosity alone does not trigger Ultra, but rigorous proof does",()=>{
 assert.equal(auto.classifyTask("この設計について詳しく教えて。".repeat(80),[]).model,"vl");
 assert.equal(auto.classifyTask("数学的帰納法で一般項を厳密に証明して",[]).model,"ultra");
});

test("planner parses one structured route and calculation list",()=>{
 const plan=auto.parsePlan(JSON.stringify({route:"super_vl",reasoning_effort:"low",reason:"通常数学",calc_tasks:[{op:"integrate",expr:"log(1+x^2)",var:"x",min:0,max:1}]}),auto.classifyTask("積分して",[]));
 assert.equal(plan.route,"vl");assert.equal(plan.reasoning_effort,"low");assert.equal(plan.calc_tasks.length,1);assert.equal(plan.calc_tasks[0].min,0);
});
test("planner limits Ultra to hard tasks and reduces routine high effort",()=>{
 const routine=auto.parsePlan('{"route":"ultra","reasoning_effort":"high","calc_tasks":[]}',auto.classifyTask("普通の数学を説明して",[]));
 assert.equal(routine.route,"vl");assert.equal(routine.reasoning_effort,"medium");
 const hard=auto.parsePlan('{"route":"super_vl","reasoning_effort":"medium","calc_tasks":[]}',auto.classifyTask("数学的帰納法で一般項を厳密に証明して",[]));
 assert.equal(hard.route,"ultra");
});
test("planner rejects malformed calc tasks and more than eight tasks",()=>{
 assert.throws(()=>auto.parsePlan('{"route":"super_vl","reasoning_effort":"low","calc_tasks":[{"op":"evaluate","expr":"2+2","extra":"bad"}]}',auto.classifyTask("計算",[])));
 assert.throws(()=>auto.parsePlan(JSON.stringify({route:"super_vl",reasoning_effort:"low",calc_tasks:Array(9).fill({op:"evaluate",expr:"2+2"})}),auto.classifyTask("計算",[])));
});
test("planner prompt separates formulas from Japanese instructions and emits one JSON plan",()=>{
 assert.match(auto.plannerSystemPrompt(),/calc_tasks/);
 assert.match(auto.plannerSystemPrompt(),/日本語をexprへ絶対に混ぜず/);
 assert.match(auto.plannerSystemPrompt(),/1回の出力/);
});

test("normalizes task profiles and falls back when the preferred model is unavailable",()=>{
 const all=auto.ORDER.map(key=>({id:auto.IDS[key]}));
 assert.deepEqual(auto.normalizeTaskProfile({level:"medium",model:"vl",effort:"high",reason:"test"},all),{level:"medium",model:"vl",effort:"medium",reason:"test"});
 const withoutLightning=all.filter(item=>item.id!==auto.IDS.lightning);
 const quick=auto.normalizeTaskProfile(auto.classifyTask("こんにちは",[]),withoutLightning);
 assert.equal(quick.model,"vl");
 assert.equal(quick.effort,"low");
 const hard=auto.normalizeTaskProfile(auto.classifyTask("数学的帰納法で一般項を厳密に証明して",[]),all);
 assert.equal(hard.model,"ultra");
 assert.equal(hard.effort,"high");
});
test("normalizes malformed task profiles safely",()=>{
 assert.deepEqual(auto.normalizeTaskProfile(null,[]),{level:"medium",model:"vl",effort:"low",reason:"タスク内容に合わせて担当モデルを選択しました。"});
});

test("ordinary tasks route directly without requiring a planner",()=>{
 assert.equal(auto.classifyTask("こんにちは",[]).model,"lightning");
 assert.equal(auto.classifyTask("光合成について説明して",[]).model,"vl");
 assert.equal(auto.classifyTask("数学的帰納法で一般項を厳密に証明して",[]).model,"ultra");
 assert.equal(auto.shouldUseRouter("こんにちは"),false);
 assert.equal(auto.shouldUseRouter("17*23を計算して"),true);
});
test("media models are optional and only required for their media type",()=>{
 assert.equal(auto.stackAvailability([{id:auto.IDS.vl}]).mediaAvailable,false);
 assert.equal(auto.stackAvailability([{id:auto.IDS.omni},{id:auto.IDS.vl}]).available,true);
});

test('recovers deterministic calculation tasks when planner returns an empty list',()=>{
 assert.deepEqual(auto.fallbackCalcTasks('17*23を計算して'),[{op:'evaluate',expr:'17*23'}]);
 assert.deepEqual(auto.fallbackCalcTasks('2+3*4の値を求めて'),[{op:'evaluate',expr:'2+3*4'}]);
 assert.deepEqual(auto.fallbackCalcTasks('x^2を微分して'),[{op:'differentiate_symbolic',expr:'x^2',var:'x'}]);
 assert.deepEqual(auto.fallbackCalcTasks('x^3の積分を求めて'),[{op:'integrate_symbolic',expr:'x^3',var:'x'}]);
 assert.deepEqual(auto.fallbackCalcTasks('こんにちは'),[]);
});

test("planner accepts expanded math tasks including systems, limits, sums and numeric derivatives",()=>{
 const plan=auto.parsePlan(JSON.stringify({route:"super_vl",reasoning_effort:"medium",calc_tasks:[
  {op:"solve_system",equations:["x+y=5","x-y=1"],variables:["x","y"]},
  {op:"limit",expr:"sin(x)/x",var:"x",point:0},
  {op:"sum",expr:"1/n^2",var:"n",from:1,to:100},
  {op:"differentiate_numeric",expr:"exp(x)",var:"x",at:0}
 ]}),auto.classifyTask("連立方程式と極限と総和を計算して",[]));
 assert.deepEqual(plan.calc_tasks.map(task=>task.op),["solve_system","limit","sum","differentiate_numeric"]);
 assert.equal(plan.calc_tasks[0].equations.length,2);
});
test("planner rejects incomplete and incorrectly typed expanded math tasks",()=>{
 assert.throws(()=>auto.parsePlan(JSON.stringify({route:"super_vl",reasoning_effort:"low",calc_tasks:[{op:"solve_system",equations:["x+y=1"]}]}),auto.classifyTask("計算",[])));
 assert.throws(()=>auto.parsePlan(JSON.stringify({route:"super_vl",reasoning_effort:"low",calc_tasks:[{op:"differentiate_numeric",expr:"x^2"}]}),auto.classifyTask("計算",[])));
 assert.throws(()=>auto.parsePlan(JSON.stringify({route:"super_vl",reasoning_effort:"low",calc_tasks:[{op:"sum",expr:"1/n",var:"n",from:1}]}),auto.classifyTask("計算",[])));
});

test('local-first math parser recognizes common calculations without a planner',()=>{
 assert.deepEqual(auto.fallbackCalcTasks('17*23を計算して'),[{op:'evaluate',expr:'17*23'}]);
 assert.deepEqual(auto.fallbackCalcTasks('2+3*4'),[{op:'evaluate',expr:'2+3*4'}]);
 assert.deepEqual(auto.fallbackCalcTasks('x^2を微分して'),[{op:'differentiate_symbolic',expr:'x^2',var:'x'}]);
 assert.deepEqual(auto.fallbackCalcTasks('x^3の積分を求めて'),[{op:'integrate_symbolic',expr:'x^3',var:'x'}]);
 assert.deepEqual(auto.fallbackCalcTasks('x^2-1を因数分解して'),[{op:'factor',expr:'x^2-1',var:'x'}]);
 assert.deepEqual(auto.fallbackCalcTasks('(x+1)^3を展開して'),[{op:'expand',expr:'(x+1)^3',var:'x'}]);
 assert.deepEqual(auto.fallbackCalcTasks('3の平方根を求めて'),[{op:'evaluate',expr:'sqrt(3)'}]);
 assert.deepEqual(auto.fallbackCalcTasks('2*x+3=7を解いて'),[{op:'solve',expr:'2*x+3=7',var:'x'}]);
 assert.deepEqual(auto.fallbackCalcTasks('sin(x)/x の x→0 の極限を求めて'),[{op:'limit',expr:'sin(x)/x',var:'x',point:'0'}]);
 assert.deepEqual(auto.fallbackCalcTasks('1/n^2 の n=1から100までの総和'),[{op:'sum',expr:'1/n^2',var:'n',from:1,to:100}]);
 assert.equal(auto.isMathIntent('x^2を微分して'),true);
 assert.equal(auto.isMathIntent('こんにちは'),false);
});
test('extracts only explicit Python and py fenced code blocks',()=>{
 const fence=String.fromCharCode(96).repeat(3),nl=String.fromCharCode(10);
 assert.equal(auto.extractPythonCode('このコードを実行して'+nl+nl+fence+'python'+nl+'print(1 + 2)'+nl+fence),'print(1 + 2)');
 assert.equal(auto.extractPythonCode(fence+'javascript'+nl+'console.log(1)'+nl+fence),null);
 assert.equal(auto.extractPythonCode(fence+'py'+nl+'print("ok")'+nl+fence),'print("ok")');
});


test('formats local Math Worker outputs as first-class evidence with execution status and duration',()=>{
 const evidence=auto.formatCalculationEvidence([
  {task:{op:'evaluate',expr:'2+2'},result:'計算結果: 4\\n計算モード: decimal',error:''},
  {task:{op:'integrate',expr:'sin(x)'},result:'',error:'収束しませんでした'}
 ],17);
 assert.match(evidence,/ブラウザ内Math Worker/);
 assert.match(evidence,/17 ms/);
 assert.match(evidence,/実行状態: 成功/);
 assert.match(evidence,/計算結果: 4/);
 assert.match(evidence,/実行状態: 失敗/);
 assert.match(evidence,/収束しませんでした/);
});
test('retains AI tool arguments and actual returned values for the final NIM model',()=>{
 const evidence=auto.formatExecutionEvidence([
  {tool:'run_python',label:'Python',arguments:'{"code":"print(6*7)"}',ok:true,output:'{"stdout":"42\\n","stderr":"","result":null}'}
 ]);
 assert.match(evidence,/run_python/);
 assert.match(evidence,/print\(6\*7\)/);
 assert.match(evidence,/stdout/);
 assert.match(evidence,/42/);
});
test('labels tool failures and marks omitted older evidence instead of inventing results',()=>{
 const evidence=auto.formatExecutionEvidence([
  {tool:'fetch_url',arguments:'{"url":"https://example.invalid"}',ok:false,output:'network error'},
  {tool:'calculate',arguments:'{"expr":"2+2"}',ok:true,output:'4'}
 ],1100);
 assert.match(evidence,/実行失敗/);
 assert.match(evidence,/実際の返却内容/);
 assert.ok(evidence.length<=1200);
});


test('optimizer selects local execution paths and scoped tools by task type',()=>{
 const arithmetic=auto.classifyTask('17*23を計算して',[]);
 assert.equal(arithmetic.kind,'math');
 assert.equal(arithmetic.execution,'math-worker');
 assert.equal(arithmetic.requiresToolLoop,false);
 assert.equal(arithmetic.model,'lightning');
 const time=auto.classifyTask('今何時？',[]);
 assert.equal(time.kind,'time');
 assert.deepEqual(time.allowedTools,['get_current_time']);
 const web=auto.classifyTask('https://example.com を読んで要約して',[]);
 assert.equal(web.kind,'web');
 assert.deepEqual(web.allowedTools,['fetch_url']);
 const units=auto.classifyTask('10 kmをmに変換して',[]);
 assert.equal(units.kind,'unit');
 assert.deepEqual(units.allowedTools,['convert_units']);
});
test('optimizer routes Python data work and explicit code to the local Python Worker',()=>{
 const analysis=auto.classifyTask('PythonでCSVデータを分析して平均と標準偏差を出して',[]);
 assert.equal(analysis.kind,'python');
 assert.equal(analysis.execution,'python-worker-agent');
 assert.ok(analysis.allowedTools.includes('run_python'));
 const fence=String.fromCharCode(96).repeat(3),nl=String.fromCharCode(10);
 const direct=auto.classifyTask('このPythonコードを実行して'+nl+fence+'python'+nl+'print(1+2)'+nl+fence,[]);
 assert.equal(direct.execution,'python-worker-direct');
 assert.equal(direct.requiresToolLoop,false);
});
test('optimizer keeps ordinary conversation tool-free and adds document tools only for attachments',()=>{
 const greeting=auto.classifyTask('こんにちは',[]);
 assert.equal(greeting.kind,'conversation');
 assert.equal(greeting.requiresToolLoop,false);
 assert.deepEqual(greeting.allowedTools,[]);
 const document=auto.classifyTask('このファイルを要約して',[],{documentCount:1});
 assert.equal(document.kind,'document');
 assert.equal(document.requiresToolLoop,true);
 for(const name of auto.DOCUMENT_TOOL_NAMES)assert.ok(document.allowedTools.includes(name));
});
test('optimizer selects deterministic text and JSON tools only for relevant operations',()=>{
 const json=auto.classifyTask('このJSONを検証して',[]);
 assert.equal(json.kind,'json');
 assert.deepEqual(json.allowedTools,['inspect_json']);
 const text=auto.classifyTask('文章の文字数と段落数を調べて',[]);
 assert.equal(text.kind,'text-analysis');
 assert.deepEqual(text.allowedTools,['analyze_text']);
});
test('optimizer budgets remain bounded and model routing preserves difficult work',()=>{
 const hard=auto.classifyTask('数学的帰納法で一般項を厳密に証明して',[]);
 assert.equal(hard.model,'ultra');
 assert.equal(hard.effort,'high');
 const web=auto.classifyTask('https://example.com を調査して複数条件で比較し詳しく分析して',[]);
 assert.equal(web.model,'ultra');
 assert.equal(web.toolModel,'ultra');
 assert.ok(web.toolBudget.rounds<=12&&web.toolBudget.calls<=20);
});


test('Python-based statistics prefer the Python Worker, while plain statistics use the stats tool',()=>{
 const python=auto.classifyTask('PythonでCSVデータを分析して平均と標準偏差を出して',[]);
 assert.equal(python.kind,'python');
 assert.equal(python.execution,'python-worker-agent');
 assert.ok(python.allowedTools.includes('run_python'));
 const stats=auto.classifyTask('この数値データの平均値と標準偏差を計算して',[]);
 assert.equal(stats.kind,'statistics');
 assert.ok(stats.allowedTools.includes('calculate_statistics'));
});


test('search requests route to the correct specialized search tools',()=>{
 const general=auto.classifyTask('量子コンピュータの最新情報を検索して',[]);
 assert.equal(general.kind,'web-search');assert.ok(general.allowedTools.includes('search_web'));assert.ok(general.allowedTools.includes('fetch_url'));
 const papers=auto.classifyTask('学習時間と学力の関係について査読論文を探して',[]);
 assert.equal(papers.kind,'paper-search');assert.deepEqual(papers.allowedTools,['search_papers','fetch_url']);
 const wiki=auto.classifyTask('Wikipediaで飛騨市について調べて',[]);
 assert.equal(wiki.kind,'wiki-search');assert.deepEqual(wiki.allowedTools,['search_wikipedia']);
 const combined=auto.classifyTask('このテーマを一般検索・論文検索・Wikipediaで横断的に調査して',[]);
 assert.equal(combined.kind,'research');assert.deepEqual(combined.allowedTools,['search_web','search_papers','search_wikipedia','fetch_url']);
 for(const task of [general,papers,wiki,combined]){assert.equal(task.requiresToolLoop,true);assert.ok(task.toolBudget.calls>0);}
});


test('optimizer automatically searches time-sensitive and current information',()=>{
 const latest=auto.classifyTask('2026年の最新AIモデルを比較して',[]);
 assert.equal(latest.kind,'web-search');assert.ok(latest.allowedTools.includes('search_web'));
 const prices=auto.classifyTask('現在のGPU価格と在庫を確認して',[]);
 assert.equal(prices.kind,'web-search');assert.ok(prices.allowedTools.includes('search_web'));
 const literature=auto.classifyTask('学習効果に関する先行研究を幅広く調べて',[]);
 assert.equal(literature.kind,'research');assert.ok(literature.allowedTools.includes('search_papers'));
});

test('short follow-ups inherit the previous task but unrelated messages do not',()=>{
 const follow=auto.classifyTask('続けて',[],{previousUserPrompt:'2026年の最新AIモデルを比較して'});
 assert.equal(follow.kind,'web-search');
 assert.equal(follow.contextualPromptUsed,true);
 assert.ok(follow.classificationSignals.includes('follow_up_context'));
 const unrelated=auto.classifyTask('こんにちは',[],{previousUserPrompt:'2026年の最新AIモデルを比較して'});
 assert.equal(unrelated.kind,'conversation');
 assert.equal(unrelated.contextualPromptUsed,false);
});
test('complexity score distinguishes rigorous reasoning from verbosity alone',()=>{
 const verbose=auto.classifyTask('この設計について詳しく教えて。'.repeat(80),[]);
 assert.equal(verbose.model,'vl');
 assert.ok(verbose.complexityScore<5);
 const proof=auto.classifyTask('数学的帰納法で一般項を厳密に証明して',[]);
 assert.equal(proof.model,'ultra');
 assert.ok(proof.complexityScore>=5);
});
test('tool-call signatures ignore object key order and preserve nested structure',()=>{
 assert.equal(
  auto.toolCallSignature('search_web',{query:'GPU price',limit:5}),
  auto.toolCallSignature('search_web',{limit:5,query:'GPU price'})
 );
 assert.notEqual(
  auto.toolCallSignature('search_web',{query:'GPU price',options:{a:1,b:2}}),
  auto.toolCallSignature('search_web',{query:'GPU price',options:{a:2,b:1}})
 );
});

test("math intent and planner retain independently defined notation",()=>{
 assert.equal(auto.isMathIntent("独自記号 ⋄ を使った問題を計算して"),true);
 const profile=auto.classifyTask("関数 I(k)=k^2+1 と定義する。I(4)を求めて",[]);
 assert.equal(profile.kind,"math");
});
test("planner accepts validated custom function and operator definitions",()=>{
 const definitions=[
  {kind:"operator",symbol:"⋄",parameters:["a","b"],expression:"a^2+b^2"},
  {kind:"function",name:"I",parameters:["k"],expression:"k^2+1"}
 ];
 const plan=auto.parsePlan(JSON.stringify({route:"super_vl",reasoning_effort:"medium",calc_tasks:[{op:"evaluate",expr:"I(2) ⋄ 3",definitions}]}),auto.classifyTask("独自記号の問題を解いて",[]));
 assert.equal(plan.calc_tasks[0].definitions.length,2);
 assert.match(auto.plannerSystemPrompt(),/definitions/);
});

test("initial model router uses a compact schema and accepts only supported response models",()=>{
 const prompt=auto.modelRoutingSystemPrompt();
 assert.match(prompt,/初期モデルルーター/);
 assert.match(prompt,/内部推論や思考過程は出力せず/);
 assert.match(prompt,/"model":"lightning\|vl\|ultra"/);
 assert.deepEqual(auto.parseModelRouting('{"model":"vl","reason":"通常の複合タスク"}'),{model:"vl",reason:"通常の複合タスク"});
 assert.equal(auto.parseModelRouting('prefix {"model":"super_vl","reason":"画像を含む通常作業"} tail').model,"vl");
 assert.throws(()=>auto.parseModelRouting('{"model":"omni","reason":"bad"}'));
 assert.throws(()=>auto.parseModelRouting('{"model":"vl","reason":"ok","tool":"run_python"}'));
});
test("initial model routing respects availability and the hard-task safety floor",()=>{
 const all=auto.ORDER.map(key=>({id:auto.IDS[key]}));
 const base=auto.classifyTask("こんにちは",[]);
 assert.equal(auto.applyModelRouting(base,{model:"vl",reason:"通常処理"},all).model,"vl");
 assert.equal(auto.applyModelRouting(base,{model:"lightning",reason:"短い挨拶"},all).model,"lightning");
 const hard=auto.classifyTask("数学的帰納法で一般項を厳密に証明して",[]);
 assert.equal(auto.applyModelRouting(hard,{model:"lightning",reason:"誤判定"},all).model,"ultra");
 const vlOnly=[{id:auto.IDS.vl}];
 assert.equal(auto.applyModelRouting(hard,{model:"ultra",reason:"難問"},vlOnly).model,"vl");
 assert.equal(auto.applyModelRouting(base,{model:"ultra",reason:"未接続"},vlOnly).model,"vl");
});

test("hard math detection catches competition, integer and multi-condition problems",()=>{
 const cases=[
  "数学コンテストの整数問題を解いて",
  "正の整数a,b,cで a^2+b^2+c^2=abc を満たす組をすべて求めて",
  "すべての正の実数x,yについて成り立つ不等式を証明して",
  "場合分けが必要な難関図形問題を解き、最大値を求めて",
  "数学オリンピックの発展問題に別解も付けて答えて"
 ];
 for(const prompt of cases){
  const profile=auto.classifyTask(prompt,[]);
  assert.equal(profile.level,"hard",prompt+" should be hard");
  assert.equal(profile.model,"ultra",prompt+" should route to Ultra");
 }
});
test("routine school algebra remains on VL while proof-heavy multi-condition math rises to Ultra",()=>{
 const routine=auto.classifyTask("中学数学の一次方程式 3x+5=20 を解いて",[]);
 const hard=auto.classifyTask("整数x,y,zが複数の条件を満たすとき、全ての解を場合分けして必要十分性も証明して",[]);
 assert.equal(routine.model,"vl");
 assert.equal(hard.model,"ultra");
 assert.ok(hard.classificationSignals.length>0);
});
test("VL initial router decision cannot downgrade a deterministically hard math profile",()=>{
 const models=auto.ORDER.map(key=>({id:auto.IDS[key]}));
 const hard=auto.classifyTask("数学コンテストの難問を解いて",[]);
 const result=auto.applyModelRouting(hard,{model:"vl",reason:"120B judge chose VL"},models);
 assert.equal(result.model,"ultra");
});

test('paper and web searches use bounded per-tool execution budgets',()=>{
 const papers=auto.toolExecutionPolicy('paper-search');
 assert.deepEqual(papers,{rounds:3,calls:4,perTool:{search_papers:2,fetch_url:2}});
 assert.deepEqual(auto.toolExecutionPolicy('web'),{rounds:2,calls:2,perTool:{fetch_url:2}});
 assert.equal(auto.toolExecutionPolicy('conversation'),null);
});
test('only transient provider and network errors are retryable',()=>{
 assert.equal(auto.isRetryableToolFailure('HTTP 503'),true);
 assert.equal(auto.isRetryableToolFailure('検索がタイムアウトしました。'),true);
 assert.equal(auto.isRetryableToolFailure('ページ取得に失敗しました (HTTP 404)'),false);
 assert.equal(auto.isRetryableToolFailure('HTTP 403 forbidden'),false);
 assert.equal(auto.isRetryableToolFailure('ツール引数が正しいJSONではありません'),false);
});


test("greetings, thanks, reactions and explicit small talk are classified as conversation",()=>{
  for(const prompt of ["こんにちは","こんにちは！","やっほー","おはようございます","ありがとう！","ちょっと雑談しよう","暇だなー","元気？","最近どう？","ちょっと聞いて","了解","はい","いいえ","OK"]){
    const result=auto.classifyTask(prompt,[]);
    assert.equal(result.kind,"conversation",prompt);
    assert.equal(result.execution,"nim-direct",prompt);
    assert.equal(result.requiresToolLoop,false,prompt);
    assert.deepEqual([...result.allowedTools],[],prompt);
  }
});

test("greeting followed by an explicit task is not mistaken for small talk",()=>{
  const result=auto.classifyTask("こんにちは。最新のNVIDIAの発表を調べて",[]);
  assert.equal(result.kind,"web-search");
  assert.equal(result.requiresToolLoop,true);
});

test("router guidance treats casual chat as normal conversation",()=>{
  const prompt=auto.routerSystemPrompt();
  assert.match(prompt,/挨拶・お礼・雑談・相づち/);
  assert.match(prompt,/根拠データ、計算結果、ツール実行/);
});


test("URL reading and explicit Web search intents are routed separately", () => {
 const readOnly=auto.classifyTask("https://example.com/article を読んで要約して",[]);
 assert.equal(readOnly.kind,"web");
 assert.deepEqual(readOnly.allowedTools,["fetch_url"]);
 const combined=auto.classifyTask("このページも確認しながら、NVIDIAの2026年最新ニュースを検索して https://example.com/article",[]);
 assert.equal(combined.kind,"web-search");
 assert.ok(combined.allowedTools.includes("search_web"));
 assert.ok(combined.allowedTools.includes("fetch_url"));
 const paper=auto.classifyTask("このURLも参考に学習時間と学力の関係について査読論文を探して https://example.com/paper",[]);
 assert.equal(paper.kind,"paper-search");
 assert.ok(paper.allowedTools.includes("search_papers"));
 assert.ok(paper.allowedTools.includes("fetch_url"));
});

test("long fallback prompts become safe, bounded search queries", () => {
 const long=("学習時間と学力の関係について根拠を調査する。").repeat(60);
 const query=auto.buildSearchQuery("この内容を調査して https://example.com/page "+long);
 assert.ok(query.length<=400);
 assert.doesNotMatch(query,/https?:\/\//);
 assert.ok(query.length>=200);
});
