import { all, create } from 'mathjs';
import nerdamer from 'nerdamer';

const LIMIT = Object.freeze({
  expressionLength: 6000,
  casLength: 3500,
  astNodes: 900,
  astDepth: 90,
  outputCells: 4096,
  integrationEvaluations: 120000,
  integrationIntervals: 4096,
  sumTerms: 100000
});
const engineCache = new Map();
function getEngine(mode = 'decimal') {
  const selected = ['decimal', 'exact', 'high_precision'].includes(mode) ? mode : 'decimal';
  if (!engineCache.has(selected)) {
    const config = selected === 'exact'
      ? { number: 'Fraction' }
      : selected === 'high_precision'
        ? { number: 'BigNumber', precision: 64 }
        : { number: 'number' };
    engineCache.set(selected, create(all, config));
  }
  return engineCache.get(selected);
}
const dangerousFunctions = new Set([
  'import','createUnit','reviver','evaluate','parse','simplify','derivative','resolve',
  'config','parser','help','typed','chain','random','randomInt','pickRandom',
  'zeros','ones','identity','range','linspace','combinations','permutations',
  'subsets','combinationsWithRep','permutationsWithRep','sparse','resize',
  'subset','print','format','create','factory','unit'
]);
const dangerousNames = new Set([
  '__proto__','prototype','constructor','globalThis','window','document','process',
  'require','module','exports','Function','eval','arguments','this','self','global'
]);
const allowedNodes = new Set([
  'ConstantNode','SymbolNode','ParenthesisNode','OperatorNode','FunctionNode',
  'ArrayNode','UnitNode','RelationalNode','ConditionalNode'
]);
const X = [
  0.9914553711208126,0.9491079123427585,0.8648644233597691,0.7415311855993945,
  0.5860872354676911,0.4058451513773972,0.2077849550078985,0
];
const WK = [
  0.02293532201052922,0.06309209262997855,0.1047900103222502,0.1406532597155259,
  0.1690047266392679,0.1903505780647854,0.2044329400752989,0.2094821410847278
];
const WG = [0.1294849661688697,0.2797053914892766,0.3818300505051189,0.4179591836734694];

function error(message) { throw new Error(message); }
function normalizeText(input) {
  return String(input ?? '').replace(/^\uFEFF/,'').replace(/[−–—]/g,'-')
    .replace(/[×·⋅]/g,'*').replace(/÷/g,'/').replace(/π/g,'pi').replace(/τ/g,'tau')
    .replace(/∞/g,'Infinity').replace(/\*\*/g,'^').replace(/\s+/g,' ').trim();
}
function balancedGroup(source, index) {
  if (source[index] !== '{') return null;
  let depth = 0;
  for (let i=index;i<source.length;i+=1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return { value:source.slice(index+1,i), end:i+1 };
    }
  }
  return null;
}
function translateLatex(input) {
  let source=String(input ?? '').trim();
  if (!source.includes('\\')) return normalizeText(source);
  source=source.replace(/\\(?:left|right|displaystyle|textstyle)\b/g,'')
    .replace(/\\(?:,|;|:|!|quad|qquad)\s*/g,' ')
    .replace(/\\(?:cdot|times)\b/g,'*').replace(/\\div\b/g,'/')
    .replace(/\\int\b/g,'int').replace(/\\pi\b/g,'pi').replace(/\\tau\b/g,'tau')
    .replace(/\\infty\b/g,'Infinity')
    .replace(/\\(sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp|sqrt)\b/g,'$1')
    .replace(/\\(?:mathrm|operatorname)\s*\{([^{}]+)\}/g,'$1')
    .replace(/\\[()\[\]]/g,'');
  for(let pass=0;pass<8;pass+=1){
    let changed=false;
    for(const command of ['frac','dfrac','tfrac']){
      const pattern=new RegExp('\\\\'+command+'\\s*\\{','g');
      const match=pattern.exec(source);
      if(!match)continue;
      const numerator=balancedGroup(source,pattern.lastIndex-1);
      if(!numerator)error('LaTeXの分数の分子が閉じていません');
      let next=numerator.end;while(/\s/.test(source[next]||''))next+=1;
      const denominator=balancedGroup(source,next);
      if(!denominator)error('LaTeXの分数の分母が閉じていません');
      source=source.slice(0,match.index)+'(('+numerator.value+')/('+denominator.value+'))'+source.slice(denominator.end);
      changed=true;break;
    }
    if(changed)continue;
    const sqrtPattern=/\\sqrt\s*\{/g,match=sqrtPattern.exec(source);
    if(match){
      const group=balancedGroup(source,sqrtPattern.lastIndex-1);
      if(!group)error('LaTeXの平方根の括弧が閉じていません');
      source=source.slice(0,match.index)+'sqrt('+group.value+')'+source.slice(group.end);
      continue;
    }
    break;
  }
  source=source.replace(/\^\s*\{([^{}]+)\}/g,'^($1)').replace(/[{}]/g,(ch)=>ch==='{'?'(':')');
  return normalizeText(source);
}
function validateExpression(input,max=LIMIT.expressionLength) {
  const source=normalizeText(input);
  if(!source)error('数式が空です');
  if(source.length>max)error('数式が長すぎます（最大 '+max+' 文字）');
  if(/[\u3040-\u30ff\u3400-\u9fff]/.test(source))error('数式に日本語の指示が混ざっています。計算する式だけを入力してください。');
  if(/[;]|=>|:=/.test(source) || source.includes(String.fromCharCode(96))) {
    error('複数文・代入・スクリプト構文は利用できません。数式だけを入力してください。');
  }
  return source;
}
function inspectAst(node) {
  let count=0;
  function visit(current,depth){
    count+=1;
    if(count>LIMIT.astNodes)error('数式の構造が複雑すぎます');
    if(depth>LIMIT.astDepth)error('数式の入れ子が深すぎます');
    if(!current||!allowedNodes.has(current.type))error('この数式構文には対応していません: '+String(current?.type||'unknown'));
    if(current.type==='SymbolNode'&&dangerousNames.has(current.name))error('安全上使用できない名前が含まれています: '+current.name);
    if(current.type==='FunctionNode'){
      if(!current.fn||current.fn.type!=='SymbolNode')error('標準の数学関数名を指定してください');
      const name=String(current.fn.name||'');
      if(dangerousFunctions.has(name))error('安全上使用できない関数です: '+name);
    }
    if(current.type==='ArrayNode'&&current.items.length>256)error('配列・行列の要素数が多すぎます');
    current.forEach(child=>visit(child,depth+1));
  }
  visit(node,0);
  return count;
}
function compileExpression(expression,mode='decimal') {
  const source=validateExpression(translateLatex(expression)),instance=getEngine(mode);
  let node;
  try{node=instance.parse(source);}catch(e){error('数式を解析できません: '+String(e?.message||e));}
  const nodes=inspectAst(node);
  let compiled;
  try{compiled=node.compile();}catch(e){error('数式を計算用に準備できません: '+String(e?.message||e));}
  return {source,node,compiled,nodes,mode,instance};
}
function buildScope(values,mode='decimal') {
  const scope=new Map();
  if(values==null)return scope;
  if(typeof values!=='object'||Array.isArray(values))error('variablesは変数名と数値のオブジェクトで指定してください');
  const entries=values instanceof Map?[...values.entries()]:Object.entries(values);
  if(entries.length>32)error('変数の指定は32個以下にしてください');
  for(const [raw,value] of entries){
    const name=String(raw).toLowerCase();
    if(!/^[a-z][a-z0-9_]{0,31}$/.test(name)||dangerousNames.has(name))error('変数名が不正です: '+raw);
    if(typeof value!=='number'&&typeof value!=='string')error('変数 '+name+' は数値で指定してください');
    if(typeof value==='string'&&value.length>80)error('変数 '+name+' の値が長すぎます');
    const n=Number(value);if(!Number.isFinite(n))error('変数 '+name+' は有限の数値で指定してください');
    const m=getEngine(mode);
    scope.set(name,mode==='exact'?m.fraction(String(value)):mode==='high_precision'?m.bignumber(String(value)):n);
  }
  return scope;
}
function checkSize(value,depth=0,count={n:0}) {
  if(depth>32)error('計算結果の入れ子が深すぎます');
  if(Array.isArray(value)){count.n+=value.length;if(count.n>LIMIT.outputCells)error('配列・行列の計算結果が大きすぎます');value.forEach(v=>checkSize(v,depth+1,count));}
  else if(value&&value.isMatrix&&typeof value.toArray==='function')checkSize(value.toArray(),depth+1,count);
}
function textValue(value,depth=0) {
  if(depth>32)return '[nested result omitted]';
  if(value===null)return 'null';if(value===undefined)return 'undefined';
  if(typeof value==='number'){if(!Number.isFinite(value))return String(value);return Object.is(value,-0)?'0':Number(value.toPrecision(15)).toString();}
  if(typeof value==='string'||typeof value==='boolean')return String(value);
  if(Array.isArray(value))return '['+value.map(v=>textValue(v,depth+1)).join(', ')+']';
  if(value&&value.isMatrix&&typeof value.toArray==='function')return textValue(value.toArray(),depth+1);
  if(value&&value.isBigNumber)return value.toString();
  if(value&&value.isFraction)return value.toFraction();
  if(value&&value.isComplex)return value.toString();
  if(value&&value.isUnit)return value.toString();
  if(value&&typeof value.toString==='function')return value.toString();
  return String(value);
}
function evaluateCompiled(compiled,scope=new Map()) {
  let value;try{value=compiled.compiled.evaluate(scope);}catch(e){error('式を評価できません: '+String(e?.message||e));}
  checkSize(value);return value;
}
function asReal(value,label='数値計算') {
  if(typeof value==='number'&&Number.isFinite(value))return value;
  if(value&&value.isBigNumber){const n=value.toNumber();if(Number.isFinite(n))return n;}
  if(value&&value.isFraction){const n=Number(value.valueOf());if(Number.isFinite(n))return n;}
  if(value&&value.isComplex&&Math.abs(value.im)<=1e-12)return asReal(value.re,label);
  error(label+'には実数値が必要です（複素数または有限でない値が発生しました）');
}
function finiteNumber(value,label){
  const direct=Number(value);
  if(Number.isFinite(direct))return direct;
  if(typeof value==='string'&&value.trim()){
    try{
      const parsed=compileExpression(value.trim());
      return asReal(evaluateCompiled(parsed,new Map()),label);
    }catch(_){}
  }
  error(label+'には有限の数値、またはpiなどの定数式を指定してください');
}

function gk15(fn,a,b,counter){
  const center=(a+b)/2,half=(b-a)/2,fc=fn(center);counter.count+=1;
  let kronrod=WK[7]*fc,gauss=WG[3]*fc;
  for(let i=0;i<7;i+=1){
    const offset=half*X[i],pair=fn(center-offset)+fn(center+offset);counter.count+=2;
    kronrod+=WK[i]*pair;
    if(i===1)gauss+=WG[0]*pair;
    else if(i===3)gauss+=WG[1]*pair;
    else if(i===5)gauss+=WG[2]*pair;
  }
  return {a,b,value:kronrod*half,error:Math.abs((kronrod-gauss)*half),depth:0};
}
function integrateNumeric(expression,variable,lower,upper,options={}) {
  const a0=finiteNumber(lower,'積分の下限'),b0=finiteNumber(upper,'積分の上限');
  const absTol=options.absoluteTolerance??options.tolerance??1e-10,relTol=options.relativeTolerance??1e-10;
  if(!(absTol>0&&absTol<0.01)||!(relTol>0&&relTol<0.01))error('積分許容誤差は0より大きく0.01未満にしてください');
  if(a0===b0)return {value:0,estimatedError:0,evaluations:0,intervals:0,method:'adaptive Gauss-Kronrod 7/15'};
  const sign=b0>a0?1:-1,a=Math.min(a0,b0),b=Math.max(a0,b0),v=validateVariable(variable||'x');
  const compiled=compileExpression(expression),counter={count:0};
  const fn=x=>{
    if(counter.count>=LIMIT.integrationEvaluations)error('数値積分の評価回数上限に達しました');
    return asReal(evaluateCompiled(compiled,new Map([[v,x]])),'被積分関数');
  };
  const first=gk15(fn,a,b,counter),intervals=[first];let total=first.value,totalError=first.error;
  while(totalError>Math.max(absTol,relTol*Math.abs(total))){
    if(intervals.length>=LIMIT.integrationIntervals)error('数値積分が収束しませんでした（区間分割の上限）');
    let index=0;for(let i=1;i<intervals.length;i+=1)if(intervals[i].error>intervals[index].error)index=i;
    const worst=intervals[index];if(worst.depth>=30)error('数値積分が収束しませんでした（深さの上限）');
    const mid=(worst.a+worst.b)/2,left=gk15(fn,worst.a,mid,counter),right=gk15(fn,mid,worst.b,counter);
    left.depth=worst.depth+1;right.depth=worst.depth+1;
    total+=(left.value+right.value)-worst.value;totalError=Math.max(0,totalError+(left.error+right.error)-worst.error);
    intervals.splice(index,1,left,right);
  }
  return {value:sign*total,estimatedError:totalError,evaluations:counter.count,intervals:intervals.length,method:'adaptive Gauss-Kronrod 7/15'};
}
function validateVariable(variable) {
  const v=String(variable||'x').toLowerCase();
  if(!/^[a-z][a-z0-9_]{0,31}$/.test(v)||dangerousNames.has(v))error('変数名が不正です: '+variable);
  return v;
}
function validateCasText(input) {
  const text=String(input??'').trim();
  if(!text)error('記号計算の式が空です');
  if(text.length>LIMIT.casLength)error('記号計算の式が長すぎます');
  if(text.includes(String.fromCharCode(96))||/[;:{}]|=>|:=|\\|\n|\r/.test(text))error('記号計算では代入・複数文・スクリプト構文は使えません');
  if(/\b(?:block|if|for|while|let|var|function|evaluate|assign|unassign)\s*\(/i.test(text))error('Nerdamerのスクリプト機能は計算入力から利用できません');
  return text;
}
function callCas(source,operation) {
  let result;try{result=nerdamer(validateCasText(source));}catch(e){error(operation+'を実行できません: '+String(e?.message||e));}
  const out=result.text();
  if(!out||out.length>12000)error('記号計算の出力が空か、長すぎます');
  if(/^(?:integrate|diff|limit|solve)\(/i.test(out))error('この式は記号計算で解けませんでした。式を分割するか数値計算を使ってください');
  return out;
}
function casOperation(op,expression,variable,options={}) {
  const expr=validateCasText(expression),v=validateVariable(variable);
  let command;
  if(['simplify','factor','expand'].includes(op))command=op+'('+expr+')';
  else if(op==='differentiate_symbolic'){
    const order=Number(options.order??1);if(!Number.isInteger(order)||order<1||order>12)error('微分階数は1〜12にしてください');
    command='diff('+expr+','+v+','+order+')';
  }else if(op==='integrate_symbolic')command='integrate('+expr+','+v+')';
  else if(op==='limit'){
    const point=String(options.point??'').trim();if(!point||point.length>80)error('極限の点 point を指定してください');
    command='limit('+expr+','+v+','+validateCasText(point)+')';
  }else if(op==='solve')command='solve('+expr+','+v+')';
  else error('未対応の記号計算です: '+op);
  return callCas(command,op);
}
function solveEquation(expression,variable){
  const expr=validateCasText(expression),v=validateVariable(variable);
  try{
    const solution=nerdamer.solve(expr,v);
    const rawRoots=typeof solution?.elements==='function'?solution.elements():(Array.isArray(solution?.elements)?solution.elements:[]);
    const roots=rawRoots.map(x=>typeof x?.text==='function'?x.text():String(x));
    return {result:typeof solution?.text==='function'?solution.text():String(solution),solutions:roots};
  }catch(e){error('方程式を解けませんでした: '+String(e?.message||e));}
}
function solveSystem(equations,variables){
  if(!Array.isArray(equations)||equations.length<1||equations.length>12)error('連立方程式は1〜12本で指定してください');
  if(!Array.isArray(variables)||variables.length<1||variables.length>12)error('未知数は1〜12個で指定してください');
  const eqs=equations.map(validateCasText),vars=variables.map(validateVariable);
  try{
    const result=nerdamer.solveSystem(eqs,vars);
    return typeof result?.text==='function'?result.text():String(result);
  }catch(e){error('連立方程式を解けませんでした: '+String(e?.message||e));}
}
function differentiateNumeric(expression,variable,at,step) {
  const v=validateVariable(variable),x=finiteNumber(at,'微分する点'),h0=step===undefined?1e-5:finiteNumber(step,'微分刻み');
  if(!(h0>0&&h0<0.1))error('微分刻みは0より大きく0.1未満にしてください');
  const compiled=compileExpression(expression),fn=t=>asReal(evaluateCompiled(compiled,new Map([[v,t]])),'数値微分');
  const diff=h=>(fn(x-2*h)-8*fn(x-h)+8*fn(x+h)-fn(x+2*h))/(12*h),h=h0*Math.max(1,Math.abs(x));
  const coarse=diff(h),fine=diff(h/2);
  return {value:(16*fine-coarse)/15,estimatedError:Math.abs(fine-coarse)/15,step:h/2,method:'five-point central difference with Richardson extrapolation'};
}
function sumExpression(expression,variable,from,to,step=1) {
  const a=finiteNumber(from,'総和開始'),b=finiteNumber(to,'総和終了'),d=finiteNumber(step,'総和刻み');
  if(![a,b,d].every(Number.isInteger)||d===0)error('総和の開始値・終了値・刻み幅は整数にしてください');
  if((b-a)*d<0)error('総和の刻み幅の向きが範囲と一致していません');
  const terms=Math.floor((b-a)/d)+1;if(terms<1||terms>LIMIT.sumTerms)error('総和の項数は1〜100,000にしてください');
  const compiled=compileExpression(expression),v=validateVariable(variable||'n');let sum=0,correction=0;
  for(let i=0,x=a;i<terms;i+=1,x+=d){
    const term=asReal(evaluateCompiled(compiled,new Map([[v,x]])),'総和')-correction;
    const next=sum+term;correction=(next-sum)-term;sum=next;
    if(!Number.isFinite(sum))error('総和の結果が数値範囲を超えました');
  }
  return {value:sum,terms};
}
export function extractMathExpression(input) {
  let source=String(input??'').trim();
  if(!/[\u3040-\u30ff\u3400-\u9fff]/.test(source))return source;
  source=source.replace(/^(?:この|次の|以下の)?(?:方程式|数式|計算式|式)(?:について|は|を)?\s*/,'');
  source=source.replace(/^(?:では|これを)?(?:計算|評価|求め|解き|微分|積分|因数分解|展開|簡単化|整理)(?:して|してください|せよ|する)?[：:,、\s]*/,'');
  source=source.replace(/(?:の解)?(?:を)?(?:計算|評価|求め|解い|微分|積分|因数分解|展開|簡単化|整理)(?:して|してください|せよ|する)?[。！!？?]*$/,'');
  source=source.replace(/(?:の値|の答え|の結果|を求める|を計算する)[。！!？?]*$/,'').trim();
  if(/[\u3040-\u30ff\u3400-\u9fff]/.test(source)){
    const candidates=source.match(/[0-9A-Za-zπτ∞√∫∑+\-*\/^().,%!<>=\[\],\s\\{}]+/g)||[];
    const usable=candidates.map(value=>value.trim()).filter(value=>value.length>0&&(/[0-9]/.test(value)||/[+\-*/^=()]/.test(value)||/^(?:pi|tau|e|sin|cos|tan|sqrt)\b/i.test(value)));
    if(usable.length)source=usable.sort((a,b)=>b.length-a.length)[0];
  }
  if(/[\u3040-\u30ff\u3400-\u9fff]/.test(source)||!source.trim())error('日本語の指示と数式を分離できませんでした。数式だけを入力するか、式を明示してください。');
  return source.trim();
}

function splitArgs(source) {
  const parts=[];let depth=0,start=0;
  for(let i=0;i<source.length;i+=1){
    const c=source[i];if(c==='('||c==='['||c==='{')depth+=1;
    else if(c===')'||c===']'||c==='}')depth-=1;
    else if(c===','&&depth===0){parts.push(source.slice(start,i).trim());start=i+1;}
  }
  parts.push(source.slice(start).trim());return parts;
}
function freeFormRequest(input) {
  const original=String(input??'').trim();
  const operation=/微分|導関数/.test(original)?'differentiate_symbolic':
    (/積分|原始関数/.test(original)?'integrate_symbolic':
    (/因数分解/.test(original)?'factor':
    (/展開/.test(original)?'expand':
    (/簡単化|整理/.test(original)?'simplify':
    (/(?:方程式|連立).*(?:解いて|解を求め)|(?:解いて|解を求めて)/.test(original)?'solve':null)))));
  const candidate=extractMathExpression(original);
  const latexDerivative=candidate.match(/^\\frac\s*\{\s*d\s*\}\s*\{\s*d([a-z][a-z0-9_]*)\s*\}\s*(.+)$/i);
  if(latexDerivative)return {op:'differentiate_symbolic',expr:translateLatex(latexDerivative[2]),variable:latexDerivative[1]};
  const latexIntegral=candidate.replace(/\\,/g,' ').match(/^\\int\s*_?\{?([+-]?(?:\d+(?:\.\d*)?|\.\d+))\}?\s*\^?\{?([+-]?(?:\d+(?:\.\d*)?|\.\d+))\}?\s*(.+?)\s*d([a-z][a-z0-9_]*)$/i);
  if(latexIntegral)return {op:'integrate_numeric',expr:translateLatex(latexIntegral[3]),variable:latexIntegral[4],lower:Number(latexIntegral[1]),upper:Number(latexIntegral[2])};
  const source=translateLatex(candidate);
  if(operation==='differentiate_symbolic'||operation==='integrate_symbolic')return {op:operation,expr:source,variable:'x'};
  if(operation)return {op:operation,expr:source,variable:'x'};
  const definite=source.match(/^(?:int|integrate|∫)_?([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*\^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s+(.+?)\s*d([a-z][a-z0-9_]*)$/i);
  if(definite)return {op:'integrate_numeric',expr:definite[3],variable:definite[4],lower:Number(definite[1]),upper:Number(definite[2])};
  const d=source.match(/^d(?:\^(\d+))?\/d([a-z][a-z0-9_]*)\^?(\d+)?\s*(?:\((.*)\)|(.*))$/i);
  if(d)return {op:'differentiate_symbolic',expr:(d[4]||d[5]||'').trim(),variable:d[2],order:Number(d[1]||d[3]||1)};
  const call=source.match(/^(integrate|integral|diff|differentiate|factor|expand|simplify|limit|solve)\s*\(([\s\S]+)\)$/i);
  if(call){
    const name=call[1].toLowerCase(),parts=splitArgs(call[2]);
    if(name==='integrate'||name==='integral')return {op:'integrate_symbolic',expr:parts[0],variable:parts[1]||'x'};
    if(name==='diff'||name==='differentiate')return {op:'differentiate_symbolic',expr:parts[0],variable:parts[1]||'x',order:Number(parts[2]||1)};
    if(name==='solve')return {op:'solve',expr:parts[0],variable:parts[1]||'x'};
    if(name==='limit')return {op:'limit',expr:parts[0],variable:parts[1]||'x',point:parts[2]};
    return {op:name,expr:parts[0]};
  }
  return {op:'evaluate',expr:source};
}

export function validateCalcTask(task) {
  if(!task||typeof task!=='object'||Array.isArray(task))error('計算タスクはJSONオブジェクトで指定してください');
  const op=String(task.op||'').toLowerCase();
  const allowed=['op','expr','var'];
  if(['integrate','integrate_numeric'].includes(op))allowed.push('min','max');
  if(op==='evaluate')allowed.push('mode','variables');
  if(op==='differentiate_symbolic')allowed.push('order');
  if(Object.keys(task).some(key=>!allowed.includes(key)))error('計算タスクに未対応フィールドがあります');
  const map={integrate:'integrate_numeric',integrate_numeric:'integrate_numeric',evaluate:'evaluate',simplify:'simplify',factor:'factor',expand:'expand',differentiate_symbolic:'differentiate_symbolic',integrate_symbolic:'integrate_symbolic',solve:'solve'};
  if(!map[op])error('計算タスクの操作が未対応です: '+op);
  if(typeof task.expr!=='string')error('計算タスクのexprは文字列で指定してください');
  const raw=task.expr.trim();
  if(/[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(raw))error('数式に日本語・全角文字が混ざっています。数式だけを指定してください');
  const commands=raw.match(/\\[A-Za-z]+/g)||[];
  const allowedLatex=/^\\(?:left|right|displaystyle|textstyle|cdot|times|div|int|pi|tau|infty|sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp|sqrt|mathrm|operatorname|frac|dfrac|tfrac|quad|qquad)$/;
  for(const command of commands)if(!allowedLatex.test(command))error('未対応のLaTeX記号です: '+command);
  if(/^[A-Za-z][A-Za-z0-9_]*\s*\([^()]*\)\s*=/.test(raw))error('関数定義形式の式は計算ツールで扱えません。推論モデルへ引き継いでください');
  if(op!=='solve'&&/(^|[^<>=])=([^=]|$)/.test(raw))error('等式を含む式はsolve以外では扱えません');
  const expr=validateExpression(raw,1200),variable=String(task.var||'x');
  if(!/^[a-z][a-z0-9_]{0,15}$/i.test(variable))error('変数名が不正です');
  if(['integrate','integrate_numeric'].includes(op)){
    if(task.min===undefined||task.max===undefined)error('定積分にはminとmaxが必要です');
    return {op:'integrate_numeric',expr,variable,lower:task.min,upper:task.max};
  }
  const request={op:map[op],expr};
  if(op!=='evaluate')request.variable=variable;
  if(op==='evaluate'&&task.mode!==undefined)request.mode=task.mode;
  if(op==='evaluate'&&task.variables!==undefined)request.variables=task.variables;
  if(op==='differentiate_symbolic'&&task.order!==undefined)request.order=task.order;
  return request;
}

function parseRequest(input) {
  if(typeof input!=='string')return input;
  const text=input.trim();
  try{
    const parsed=JSON.parse(text);
    if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))return parsed;
  }catch(_){}
  return freeFormRequest(text);
}
export function executeMathRequest(input) {
  const request=parseRequest(input);
  if(!request||typeof request!=='object'||Array.isArray(request))error('計算指示はJSONオブジェクトまたは数式文字列で指定してください');
  const op=String(request.op||'evaluate').toLowerCase();
  const schemas={
    evaluate:['op','expr','expression','mode','variables'],
    eval:['op','expr','expression','mode','variables'],
    simplify:['op','expr','expression','variable'],
    factor:['op','expr','expression','variable'],
    expand:['op','expr','expression','variable'],
    differentiate:['op','expr','expression','variable','order','at','step'],
    differentiate_symbolic:['op','expr','expression','variable','order'],
    diff:['op','expr','expression','variable','order','at','step'],
    integrate:['op','expr','expression','variable','lower','upper','tolerance','absoluteTolerance','relativeTolerance'],
    integrate_numeric:['op','expr','expression','variable','lower','upper','tolerance','absoluteTolerance','relativeTolerance'],
    definite_integral:['op','expr','expression','variable','lower','upper','tolerance','absoluteTolerance','relativeTolerance'],
    integrate_symbolic:['op','expr','expression','variable'],
    antiderivative:['op','expr','expression','variable'],
    solve:['op','expr','expression','variable'],
    solve_equation:['op','expr','expression','variable'],
    solve_system:['op','equations','variables'],
    solve_equations:['op','equations','variables'],
    limit:['op','expr','expression','variable','point'],
    sum:['op','expr','expression','variable','from','to','step'],
    summation:['op','expr','expression','variable','from','to','step'],
    matrix:['op','expr','expression','variables','mode'],
    statistics:['op','expr','expression','variables','mode']
  };
  const allowed=schemas[op];
  if(!allowed)error('未対応の計算操作です: '+op);
  for(const key of Object.keys(request)){
    if(!allowed.includes(key))error(op+'では'+key+'を指定できません');
  }
  const rawExpr=request.expr??request.expression;
  const expr=typeof rawExpr==='string'?extractMathExpression(rawExpr):rawExpr;
  if(op==='evaluate'||op==='eval'){
    if(typeof expr!=='string')error('evaluateにはexprが必要です');
    const mode=['decimal','exact','high_precision'].includes(request.mode)?request.mode:'decimal';
    const compiled=compileExpression(expr,mode),scope=buildScope(request.variables,mode),value=evaluateCompiled(compiled,scope);
    return {op:'evaluate',value:textValue(value),mode,nodes:compiled.nodes,expression:compiled.source};
  }
  if(['simplify','factor','expand'].includes(op)){
    if(typeof expr!=='string')error(op+'にはexprが必要です');
    return {op,result:casOperation(op,expr,request.variable||'x')};
  }
  if(['differentiate_symbolic','differentiate','diff'].includes(op)){
    if(typeof expr!=='string')error('微分にはexprが必要です');
    if(request.at!==undefined)return {op:'differentiate_numeric',...differentiateNumeric(expr,request.variable||'x',request.at,request.step)};
    return {op:'differentiate_symbolic',result:casOperation('differentiate_symbolic',expr,request.variable||'x',{order:request.order})};
  }
  if(['integrate_symbolic','antiderivative'].includes(op))return {op:'integrate_symbolic',result:casOperation('integrate_symbolic',expr,request.variable||'x')};
  if(['integrate','integrate_numeric','definite_integral'].includes(op)){
    if(typeof expr!=='string')error('積分にはexprが必要です');
    if(request.lower===undefined||request.upper===undefined)return {op:'integrate_symbolic',result:casOperation('integrate_symbolic',expr,request.variable||'x')};
    return {op:'integrate_numeric',...integrateNumeric(expr,request.variable||'x',request.lower,request.upper,{absoluteTolerance:request.absoluteTolerance??request.tolerance,relativeTolerance:request.relativeTolerance})};
  }
  if(op==='solve'||op==='solve_equation'){if(typeof expr!=='string')error('solveにはexprが必要です');return {op:'solve',...solveEquation(expr,request.variable||'x')};}
  if(op==='solve_system'||op==='solve_equations')return {op:'solve_system',result:solveSystem(request.equations,request.variables)};
  if(op==='limit'){if(typeof expr!=='string')error('limitにはexprが必要です');return {op:'limit',result:casOperation('limit',expr,request.variable||'x',{point:request.point})};}
  if(op==='sum'||op==='summation'){if(typeof expr!=='string')error('sumにはexprが必要です');return {op:'sum',...sumExpression(expr,request.variable||'n',request.from,request.to,request.step)};}
  if(op==='matrix'||op==='statistics'){
    if(typeof expr!=='string')error(op+'にはexprが必要です');
    const compiled=compileExpression(expr),value=evaluateCompiled(compiled,buildScope(request.variables));
    return {op,value:textValue(value),nodes:compiled.nodes};
  }
  error('未対応の計算操作です: '+op);
}
export function executeMathText(input) {
  const r=executeMathRequest(input);
  if(r.op==='evaluate')return '計算結果: '+r.value+'\n計算モード: '+r.mode+'\n数式ノード数: '+r.nodes;
  if(r.op==='integrate_numeric')return '定積分の数値近似: '+r.value+'\n推定絶対誤差: '+r.estimatedError+'\n評価回数: '+r.evaluations+'\n分割区間数: '+r.intervals+'\n計算法: '+r.method;
  if(r.op==='differentiate_numeric')return '数値微分: '+r.value+'\n推定誤差: '+r.estimatedError+'\n刻み幅: '+r.step+'\n計算法: '+r.method;
  if(r.op==='integrate_symbolic')return '記号積分: '+r.result+' + C';
  if(r.op==='differentiate_symbolic')return '記号微分: '+r.result;
  if(r.op==='solve')return '方程式の解: '+r.result+'\n解の一覧: '+(r.solutions||[]).join(', ');
  if(r.op==='solve_system')return '連立方程式の解:\n'+r.result;
  if(r.op==='sum')return '有限和: '+r.value+'\n項数: '+r.terms;
  return '計算結果: '+(r.result??r.value??'');
}
export function evaluateExpression(expression,options={}) {
  const mode=['decimal','exact','high_precision'].includes(options.mode)?options.mode:'decimal';
  const compiled=compileExpression(expression,mode),value=evaluateCompiled(compiled,buildScope(options.variables,mode));
  return textValue(value);
}
export const NimMathEngineAPI=Object.freeze({
  executeMathRequest,executeText:executeMathText,evaluateExpression,extractMathExpression,validateCalcTask,
  compileExpression,integrateNumeric,solveExpression:solveEquation
});
if(typeof globalThis!=='undefined')globalThis.NimMathEngine=NimMathEngineAPI;
