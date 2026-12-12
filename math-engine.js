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
const GREEK_SYMBOLS=Object.freeze({
 'α':'alpha','β':'beta','γ':'gamma','δ':'delta','ε':'epsilon','ζ':'zeta','η':'eta','θ':'theta','ι':'iota','κ':'kappa','λ':'lambda','μ':'mu','ν':'nu','ξ':'xi','ο':'omicron','ρ':'rho','σ':'sigma','ς':'sigma','τ':'tau','υ':'upsilon','φ':'phi','χ':'chi','ψ':'psi','ω':'omega',
 'Α':'Alpha','Β':'Beta','Γ':'Gamma','Δ':'Delta','Ε':'Epsilon','Ζ':'Zeta','Η':'Eta','Θ':'Theta','Ι':'Iota','Κ':'Kappa','Λ':'Lambda','Μ':'Mu','Ν':'Nu','Ξ':'Xi','Ο':'Omicron','Π':'Pi','Ρ':'Rho','Σ':'Sigma','Τ':'Tau','Υ':'Upsilon','Φ':'Phi','Χ':'Chi','Ψ':'Psi','Ω':'Omega'
});
const SUPERSCRIPT_DIGITS=Object.freeze({'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁺':'+','⁻':'-','⁼':'='});
const SUBSCRIPT_DIGITS=Object.freeze({'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9','₊':'+','₋':'-','₌':'='});
function normalizeUnicodeMath(input) {
  let source=String(input??'').replace(/^\uFEFF/,'');
  source=source.replace(/([A-Za-zΑ-Ωα-ω][A-Za-z0-9_Α-Ωα-ω]*|\([^()]+\)|\d+(?:\.\d+)?)([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g,
    (_,base,power)=>base+'^('+Array.from(power).map(ch=>SUPERSCRIPT_DIGITS[ch]||ch).join('')+')');
  source=source.replace(/([A-Za-zΑ-Ωα-ω][A-Za-z0-9_Α-Ωα-ω]*)([₀-₉₊₋₌]+)/g,
    (_,base,index)=>base+'_'+Array.from(index).map(ch=>SUBSCRIPT_DIGITS[ch]||ch).join(''));
  source=source.replace(/[Α-Ωα-ω]/g,ch=>GREEK_SYMBOLS[ch]||ch)
    .replace(/[−–—﹣－]/g,'-').replace(/[×✕✖·⋅∙∗]/g,'*').replace(/[÷∕]/g,'/')
    .replace(/[≤≦]/g,'<=').replace(/[≥≧]/g,'>=').replace(/[≠≢]/g,'!=').replace(/[＝]/g,'=')
    .replace(/π/g,'pi').replace(/τ/g,'tau').replace(/∞/g,'Infinity')
    .replace(/∧/g,' and ').replace(/∨/g,' or ').replace(/¬/g,'not ')
    .replace(/⌊([^⌋]+)⌋/g,'floor($1)').replace(/⌈([^⌉]+)⌉/g,'ceil($1)');
  source=source.replace(/√\s*([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?)/g,'sqrt($1)')
    .replace(/∛\s*([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?)/g,'cbrt($1)')
    .replace(/∜\s*([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?)/g,'($1^(1/4))');
  return source;
}
function normalizeText(input) {
  return normalizeUnicodeMath(input).replace(/\*\*/g,'^').replace(/\s+/g,' ').trim();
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
  // Handle indexed radicals before the generic command pass removes the backslash.
  source=source.replace(/\\sqrt\s*\[(\d+)\]\s*\{([^{}]+)\}/g,'($2^(1/$1))');
  source=source.replace(/\\(?:left|right|displaystyle|textstyle|limits|nolimits)\b/g,'')
    .replace(/\\(?:,|;|:|!|quad|qquad|enspace|thinspace)\s*/g,' ')
    .replace(/\\(?:cdot|times|ast|star)\b/g,'*').replace(/\\div\b/g,'/')
    .replace(/\\(?:leq|le)\b/g,'<=').replace(/\\(?:geq|ge)\b/g,'>=')
    .replace(/\\(?:neq|ne)\b/g,'!=').replace(/\\(?:equiv|cong|sim)\b/g,'==')
    .replace(/\\(?:land|wedge)\b/g,' and ').replace(/\\(?:lor|vee)\b/g,' or ')
    .replace(/\\neg\b/g,'not ').replace(/\\pm\b/g,'±').replace(/\\mp\b/g,'∓')
    .replace(/\\int\b/g,'int').replace(/\\sum\b/g,'sum').replace(/\\prod\b/g,'prod')
    .replace(/\\pi\b/g,'pi').replace(/\\tau\b/g,'tau').replace(/\\infty\b/g,'Infinity')
    .replace(/\\alpha\b/g,'alpha').replace(/\\beta\b/g,'beta').replace(/\\gamma\b/g,'gamma')
    .replace(/\\delta\b/g,'delta').replace(/\\epsilon\b/g,'epsilon').replace(/\\theta\b/g,'theta')
    .replace(/\\lambda\b/g,'lambda').replace(/\\mu\b/g,'mu').replace(/\\sigma\b/g,'sigma')
    .replace(/\\omega\b/g,'omega').replace(/\\Delta\b/g,'Delta').replace(/\\Omega\b/g,'Omega')
    .replace(/\\diamond\b/g,'⋄').replace(/\\lozenge\b/g,'◇').replace(/\\oplus\b/g,'⊕')
    .replace(/\\otimes\b/g,'⊗').replace(/\\odot\b/g,'⊙').replace(/\\circ\b/g,'∘')
    .replace(/\\(sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp|sqrt|cbrt|floor|ceil|abs)\b/g,'$1')
    .replace(/\\(?:mathrm|operatorname|mathbf|mathit|mathnormal)\s*\{([^{}]+)\}/g,'$1')
    .replace(/\\(?:vec|hat|bar|overline|underline)\s*\{([^{}]+)\}/g,'$1')
    .replace(/\\(?:lvert|rvert|vert)\b/g,'|')
    .replace(/\\[()\[\]]/g,'');
  for(let pass=0;pass<12;pass+=1){
    let changed=false;
    for(const command of ['frac','dfrac','tfrac','binom']){
      const pattern=new RegExp('\\\\'+command+'\\s*\\{','g');
      const match=pattern.exec(source);
      if(!match)continue;
      const numerator=balancedGroup(source,pattern.lastIndex-1);
      if(!numerator)error('LaTeXの分数の分子が閉じていません');
      let next=numerator.end;while(/\s/.test(source[next]||''))next+=1;
      const denominator=balancedGroup(source,next);
      if(!denominator)error('LaTeXの分数の分母が閉じていません');
      const replacement=command==='binom'
        ? '(factorial('+numerator.value+')/(factorial('+denominator.value+')*factorial(('+numerator.value+')-('+denominator.value+'))))'
        : '(('+numerator.value+')/('+denominator.value+'))';
      source=source.slice(0,match.index)+replacement+source.slice(denominator.end);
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
  source=source.replace(/\\sqrt\s*\[(\d+)\]\s*\{([^{}]+)\}/g,'($2^(1/$1))')
    .replace(/\\(?:abs|lvert)\s*\{([^{}]+)\}/g,'abs($1)')
    .replace(/\^\s*\{([^{}]+)\}/g,'^($1)')
    .replace(/_\s*\{([^{}]+)\}/g,'_($1)')
    .replace(/[{}]/g,(ch)=>ch==='{'?'(':')');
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
function ensureFiniteResult(value,label='計算結果',depth=0){
  if(depth>32)error(label+'の構造が深すぎます');
  if(typeof value==='number'&&!Number.isFinite(value))error(label+'が有限値ではありません（ゼロ除算・オーバーフロー・定義域を確認してください）');
  if(value&&value.isBigNumber&&typeof value.isFinite==='function'&&!value.isFinite())error(label+'が有限値ではありません');
  if(value&&value.isComplex&&(!Number.isFinite(value.re)||!Number.isFinite(value.im)))error(label+'が有限値ではありません');
  if(Array.isArray(value))value.forEach(item=>ensureFiniteResult(item,label,depth+1));
  else if(value&&value.isMatrix&&typeof value.toArray==='function')ensureFiniteResult(value.toArray(),label,depth+1);
  else if(value&&value.isUnit&&typeof value.value==='number'&&!Number.isFinite(value.value))error(label+'が有限値ではありません');
  return value;
}
function asReal(value,label='数値計算') {
  if(typeof value==='number'&&Number.isFinite(value))return value;
  if(value&&value.isBigNumber){const n=value.toNumber();if(Number.isFinite(n))return n;}
  if(value&&value.isFraction){const n=Number(value.valueOf());if(Number.isFinite(n))return n;}
  if(value&&value.isComplex&&Math.abs(value.im)<=1e-12)return asReal(value.re,label);
  error(label+'には実数値が必要です（複素数または有限でない値が発生しました）');
}
function finiteNumber(value,label){
  if(typeof value==='number'&&Number.isFinite(value))return value;
  if(typeof value!=='string'||!value.trim())error(label+'には空でない有限数値、またはpiなどの定数式を指定してください');
  try{
    const parsed=compileExpression(value.trim());
    return asReal(evaluateCompiled(parsed,new Map()),label);
  }catch(cause){
    error(label+'には有限の数値、またはpiなどの定数式を指定してください: '+String(cause?.message||cause));
  }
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
  const absTol=finiteNumber(options.absoluteTolerance??options.tolerance??1e-10,'積分の絶対許容誤差'),relTol=finiteNumber(options.relativeTolerance??1e-10,'積分の相対許容誤差');
  if(!(absTol>0&&absTol<0.01)||!(relTol>0&&relTol<0.01))error('積分許容誤差は0より大きく0.01未満にしてください');
  const v=validateVariable(variable||'x'),compiled=compileExpression(expression);
  if(a0===b0){
    asReal(evaluateCompiled(compiled,new Map([[v,a0]])),'被積分関数');
    return {value:0,estimatedError:0,evaluations:1,intervals:0,method:'adaptive Gauss-Kronrod 7/15'};
  }
  const sign=b0>a0?1:-1,a=Math.min(a0,b0),b=Math.max(a0,b0),counter={count:0};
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
const CUSTOM_OPERATOR_SYMBOLS=new Set(['⋄','◇','◆','☆','★','⊙','⊗','⊕','⊖','⊘','⊞','⊠','∘','⋆','△','▽']);
function splitTopLevelArguments(source) {
  const parts=[];let depth=0,start=0;
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(ch==='('||ch==='['||ch==='{')depth++;
    else if(ch===')'||ch===']'||ch==='}')depth--;
    else if(ch===','&&depth===0){parts.push(source.slice(start,i).trim());start=i+1;}
  }
  parts.push(source.slice(start).trim());return parts;
}
function matchingGroupEnd(source,index) {
  const pairs={'(':')','[':']','{':'}'},stack=[];
  if(!pairs[source[index]])return -1;
  for(let i=index;i<source.length;i++){
    if(pairs[source[i]])stack.push(pairs[source[i]]);
    else if(source[i]===stack[stack.length-1]){stack.pop();if(!stack.length)return i;}
  }
  return -1;
}
function normalizeCustomDefinitions(input) {
  if(input===undefined||input===null)return [];
  if(!Array.isArray(input)||input.length>12)error('独自記号の定義は配列で最大12件まで指定してください');
  const definitions=[],names=new Set(),symbols=new Set();
  for(const item of input){
    if(!item||typeof item!=='object'||Array.isArray(item))error('独自記号の定義形式が不正です');
    if(Object.keys(item).some(key=>!['kind','name','symbol','parameters','expression','precedence'].includes(key)))error('独自定義に未対応フィールドがあります');
    const kind=String(item.kind||((item.symbol)?'operator':'function'));
    if(!['function','operator'].includes(kind))error('独自定義はfunctionまたはoperatorを指定してください');
    if(!Array.isArray(item.parameters)||item.parameters.length<1||item.parameters.length>(kind==='operator'?2:4))error('独自定義の引数は1〜4個、演算子は2個必要です');
    const parameters=item.parameters.map(value=>String(value||'').trim());
    if(parameters.some(value=>!/^[A-Za-z][A-Za-z0-9_]{0,15}$/.test(value))||new Set(parameters).size!==parameters.length)error('独自定義の引数名が不正または重複しています');
    const expression=translateLatex(String(item.expression||'').trim());
    if(!expression||expression.length>1200||expression.includes(String.fromCharCode(96))||/[;]|=>|:=/.test(expression)||/[\u3040-\u30ff\u3400-\u9fff]/.test(expression))error('独自定義の式が空、不正、または長すぎます');
    if(expression.includes('='))error('独自定義の右辺には等号を含めないでください');
    if(kind==='function'){
      const name=String(item.name||'').trim();
      if(!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(name)||dangerousNames.has(name)||dangerousFunctions.has(name))error('独自関数名が不正です');
      if(names.has(name))error('独自関数名が重複しています: '+name);
      names.add(name);definitions.push({kind,name,parameters,expression});
    }else{
      const symbol=String(item.symbol||'').trim();
      if(!CUSTOM_OPERATOR_SYMBOLS.has(symbol)||symbols.has(symbol))error('未対応または重複した独自演算子です: '+symbol);
      if(parameters.length!==2)error('独自演算子は2個の引数が必要です');
      symbols.add(symbol);definitions.push({kind,symbol,parameters,expression,precedence:Number.isInteger(item.precedence)?Math.max(1,Math.min(9,item.precedence)):1});
    }
  }
  return definitions;
}
function substituteDefinition(definition,args) {
  let result=definition.expression;
  definition.parameters.forEach((parameter,index)=>{
    result=result.replace(new RegExp('(^|[^A-Za-z0-9_])'+parameter+'(?=$|[^A-Za-z0-9_])','g'),(_,prefix)=>prefix+'('+args[index]+')');
  });
  return result;
}
function stripOuterParentheses(source) {
  let value=source.trim(),changed=true;
  while(changed&&value[0]==='('&&matchingGroupEnd(value,0)===value.length-1){value=value.slice(1,-1).trim();changed=true;}
  return value;
}
function findCustomOperator(source,definitions) {
  let depth=0,candidates=[];
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(ch==='('||ch==='['||ch==='{'){depth++;continue;}
    if(ch===')'||ch===']'||ch==='}'){depth--;continue;}
    if(depth!==0)continue;
    for(const definition of definitions){
      if(definition.kind==='operator'&&source.startsWith(definition.symbol,i)){
        candidates.push({index:i,definition});i+=definition.symbol.length-1;break;
      }
    }
  }
  if(!candidates.length)return null;
  const lowest=Math.min(...candidates.map(item=>item.definition.precedence));
  const selected=candidates.filter(item=>item.definition.precedence===lowest).at(-1);
  return {index:selected.index,definition:selected.definition};
}
function expandCustomExpression(input,definitions,depth=0,active=[]) {
  if(depth>24)error('独自記号の展開が再帰上限を超えました。定義の循環を確認してください');
  let source=translateLatex(String(input||'').trim());
  source=stripOuterParentheses(source);
  const operator=findCustomOperator(source,definitions);
  if(operator){
    const left=source.slice(0,operator.index).trim(),right=source.slice(operator.index+operator.definition.symbol.length).trim();
    if(!left||!right)error('独自演算子の左右に式が必要です: '+operator.definition.symbol);
    const signature='operator:'+operator.definition.symbol;
    if(active.includes(signature))error('独自演算子の循環定義を検出しました: '+operator.definition.symbol);
    const expandedLeft=expandCustomExpression(left,definitions,depth+1,active);
    const expandedRight=expandCustomExpression(right,definitions,depth+1,active);
    return expandCustomExpression(substituteDefinition(operator.definition,[expandedLeft,expandedRight]),definitions,depth+1,[...active,signature]);
  }
  for(let index=0;index<source.length;){
    const matcher=/[A-Za-z][A-Za-z0-9_]*/g;matcher.lastIndex=index;
    const found=matcher.exec(source);if(!found)break;
    const definition=definitions.find(item=>item.kind==='function'&&item.name===found[0]);
    const afterName=found.index+found[0].length;
    let open=afterName;while(/\s/.test(source[open]||''))open++;
    if(definition&&source[open]==='('){
      if(active.includes(definition.name))error('独自関数の循環定義を検出しました: '+definition.name);
      const end=matchingGroupEnd(source,open);if(end<0)error('独自関数の引数の括弧が閉じていません: '+definition.name);
      const args=splitTopLevelArguments(source.slice(open+1,end));
      if(args.length!==definition.parameters.length)error(definition.name+'の引数の個数が定義と一致しません');
      const expandedArgs=args.map(value=>expandCustomExpression(value,definitions,depth+1,active));
      const replacement=expandCustomExpression(substituteDefinition(definition,expandedArgs),definitions,depth+1,[...active,definition.name]);
      source=source.slice(0,found.index)+'('+replacement+')'+source.slice(end+1);
      index=0;continue;
    }
    index=afterName;
  }
  let result='',cursor=0;
  while(cursor<source.length){
    const offset=source.slice(cursor).search(/[([{]/);
    if(offset<0){result+=source.slice(cursor);break;}
    const start=cursor+offset,open=source[start],end=matchingGroupEnd(source,start);
    if(end<0)error('数式の括弧が閉じていません');
    const close={'(':')','[':']','{':'}'}[open];
    result+=source.slice(cursor,start+1)+expandCustomExpression(source.slice(start+1,end),definitions,depth+1,active)+close;
    cursor=end+1;
  }
  return normalizeText(result);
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
function magnitude(value){
  if(typeof value==='number')return Math.abs(value);
  if(value&&value.isComplex)return Math.hypot(value.re,value.im);
  if(value&&value.isBigNumber)return Math.abs(value.toNumber());
  if(value&&value.isFraction)return Math.abs(Number(value.valueOf()));
  return Math.abs(Number(value));
}
function equationResidualExpression(expression){
  const text=String(expression||'');
  let depth=0,index=-1;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='('||ch==='[')depth++;
    else if(ch===')'||ch===']')depth--;
    else if(ch==='='&&depth===0&&text[i-1]!=='<'&&text[i-1]!=='>'&&text[i-1]!=='!'&&text[i+1]!=='='){
      if(index>=0)error('一つの方程式に複数の等号は指定できません');
      index=i;
    }
  }
  return index<0?text:'('+text.slice(0,index)+')-('+text.slice(index+1)+')';
}
function verifyEquationRoot(expression,variable,rootText){
  try{
    const root=evaluateCompiled(compileExpression(rootText),new Map());
    const residualValue=evaluateCompiled(compileExpression(equationResidualExpression(expression)),new Map([[variable,root]]));
    const residual=magnitude(residualValue);
    return {root:rootText,residual,verified:Number.isFinite(residual)&&residual<=1e-8,method:'数値代入による残差確認（許容残差 1e-8）'};
  }catch(cause){
    return {root:rootText,residual:null,verified:false,method:'数値代入による残差確認',note:String(cause?.message||cause).slice(0,300)};
  }
}
function verifySymbolicBySamples(sourceExpression,symbolicExpression,variable){
  let compiled;
  try{compiled=compileExpression(symbolicExpression);}catch(cause){return {verified:false,checks:[],note:'検証式を評価できません: '+String(cause?.message||cause).slice(0,240)};}
  const checks=[];
  for(const point of [0.371,1.137,2.317]){
    try{
      const expected=asReal(evaluateCompiled(compiled,new Map([[variable,point]])),'記号式の検証');
      const numerical=differentiateNumeric(sourceExpression,variable,point,1e-5);
      const residual=Math.abs(expected-numerical.value),tolerance=Math.max(1e-7,Math.abs(numerical.value)*1e-6,numerical.estimatedError*30);
      checks.push({point,expected,numerical:numerical.value,residual,tolerance,verified:residual<=tolerance});
    }catch(cause){checks.push({point,verified:false,note:String(cause?.message||cause).slice(0,180)});}
  }
  const usable=checks.filter(item=>item.expected!==undefined);
  return {verified:usable.length>=2&&usable.every(item=>item.verified),method:'3点候補での数値差分照合',checks};
}
function solveEquation(expression,variable){
  const expr=validateCasText(expression),v=validateVariable(variable);
  try{
    const solution=nerdamer.solve(expr,v);
    const rawRoots=typeof solution?.elements==='function'?solution.elements():(Array.isArray(solution?.elements)?solution.elements:[]);
    const roots=rawRoots.map(x=>typeof x?.text==='function'?x.text():String(x));
    const verification=roots.map(root=>verifyEquationRoot(expr,v,root));
    return {result:typeof solution?.text==='function'?solution.text():String(solution),solutions:roots,verification,allVerified:verification.length>0&&verification.every(item=>item.verified)};
  }catch(e){error('方程式を解けませんでした: '+String(e?.message||e));}
}
function solveSystem(equations,variables){
  if(!Array.isArray(equations)||equations.length<1||equations.length>12)error('連立方程式は1〜12本で指定してください');
  if(!Array.isArray(variables)||variables.length<1||variables.length>12)error('未知数は1〜12個で指定してください');
  const eqs=equations.map(validateCasText),vars=variables.map(validateVariable);
  try{
    const result=nerdamer.solveSystem(eqs,vars);
    const dictionaries=typeof result?.elements==='function'?result.elements():Array.isArray(result?.elements)?result.elements:[];
    const assignments=dictionaries.map(dictionary=>{
      if(!dictionary||typeof dictionary.entries!=='function')return {};
      return Object.fromEntries(dictionary.entries().map(([key,value])=>[String(key),typeof value?.text==='function'?value.text():String(value)]));
    });
    const verification=assignments.map(assignment=>{
      const scope=new Map();
      try{
        for(const [name,value] of Object.entries(assignment))scope.set(name,evaluateCompiled(compileExpression(value),new Map()));
        const checks=eqs.map(equation=>{
          const residual=magnitude(evaluateCompiled(compileExpression(equationResidualExpression(equation)),scope));
          return {equation,residual,verified:Number.isFinite(residual)&&residual<=1e-8};
        });
        return {assignment,checks,verified:checks.length===eqs.length&&checks.every(item=>item.verified)};
      }catch(cause){return {assignment,checks:[],verified:false,note:String(cause?.message||cause).slice(0,300)};}
    });
    return {result:typeof result?.text==='function'?result.text():String(result),assignments,verification,allVerified:assignments.length>0&&verification.length===assignments.length&&verification.every(item=>item.verified)};
  }catch(e){error('連立方程式を解けませんでした: '+String(e?.message||e));}
}
function differentiateNumeric(expression,variable,at,step) {
  const v=validateVariable(variable),x=finiteNumber(at,'微分する点'),h0=step===undefined?1e-5:finiteNumber(step,'微分刻み');
  if(!(h0>0&&h0<0.1))error('微分刻みは0より大きく0.1未満にしてください');
  const compiled=compileExpression(expression),fn=t=>asReal(evaluateCompiled(compiled,new Map([[v,t]])),'数値微分');
  const h=h0*Math.max(1,Math.abs(x));
  if(!Number.isFinite(h)||h<=0||x-2*h===x||x+2*h===x)error('数値微分の刻み幅が数値精度の限界に達しました。点または刻み幅を調整してください');
  const diff=stepSize=>(fn(x-2*stepSize)-8*fn(x-stepSize)+8*fn(x+stepSize)-fn(x+2*stepSize))/(12*stepSize);
  const coarse=diff(h),fine=diff(h/2),value=(16*fine-coarse)/15,estimatedError=Math.abs(fine-coarse)/15;
  if(!Number.isFinite(value)||!Number.isFinite(estimatedError))error('数値微分の結果が有限値になりませんでした');
  return {value,estimatedError,relativeEstimatedError:estimatedError/Math.max(1,Math.abs(value)),step:h/2,method:'five-point central difference with Richardson extrapolation'};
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
  const map={
    integrate:'integrate_numeric',integrate_numeric:'integrate_numeric',evaluate:'evaluate',simplify:'simplify',
    factor:'factor',expand:'expand',differentiate:'differentiate',differentiate_numeric:'differentiate',
    differentiate_symbolic:'differentiate_symbolic',diff:'differentiate',integrate_symbolic:'integrate_symbolic',
    solve:'solve',solve_system:'solve_system',solve_equations:'solve_system',limit:'limit',sum:'sum',summation:'sum'
  };
  if(!map[op])error('計算タスクの操作が未対応です: '+op);
  const target=map[op],allowed=['op','definitions'];
  const definitions=normalizeCustomDefinitions(task.definitions);
  if(target==='solve_system')allowed.push('equations','variables');
  else {
    allowed.push('expr','var');
    if(target==='evaluate')allowed.push('mode','variables');
    if(target==='integrate_numeric')allowed.push('min','max','absoluteTolerance','relativeTolerance','tolerance');
    if(target==='differentiate')allowed.push('order','at','step');
    if(target==='differentiate_symbolic')allowed.push('order');
    if(target==='limit')allowed.push('point');
    if(target==='sum')allowed.push('from','to','step');
  }
  if(Object.keys(task).some(key=>!allowed.includes(key)))error('計算タスクに未対応フィールドがあります');
  if(target==='solve_system'){
    if(!Array.isArray(task.equations)||task.equations.length<1||task.equations.length>12)error('連立方程式は1〜12本で指定してください');
    if(!Array.isArray(task.variables)||task.variables.length<1||task.variables.length>12)error('連立方程式の未知数は1〜12個で指定してください');
    const equations=task.equations.map(value=>{
      if(typeof value!=='string')error('連立方程式は文字列配列で指定してください');
      return validateCasText(value);
    });
    const variables=task.variables.map(validateVariable);
    if(new Set(variables).size!==variables.length)error('連立方程式の未知数が重複しています');
    return {op:'solve_system',equations,variables,...(definitions.length?{definitions}:{})};
  }
  if(typeof task.expr!=='string'||!task.expr.trim())error('計算タスクのexprは空でない文字列で指定してください');
  const raw=task.expr.trim();
  if(raw.length>1200)error('計算タスクの数式が長すぎます');
  if(/[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(raw))error('数式に日本語・全角文字が混ざっています。数式だけを指定してください');
  const commands=raw.match(/\\[A-Za-z]+/g)||[];
  const allowedLatex=/^\\(?:left|right|displaystyle|textstyle|limits|nolimits|cdot|times|ast|star|div|leq|le|geq|ge|neq|ne|equiv|cong|sim|land|wedge|lor|vee|neg|pm|mp|int|sum|prod|pi|tau|infty|alpha|beta|gamma|delta|epsilon|theta|lambda|mu|sigma|omega|Delta|Omega|diamond|lozenge|oplus|otimes|odot|circ|sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp|sqrt|cbrt|floor|ceil|abs|mathrm|operatorname|mathbf|mathit|mathnormal|vec|hat|bar|overline|underline|lvert|rvert|vert|frac|dfrac|tfrac|binom|quad|qquad|enspace|thinspace)$/;
  for(const command of commands)if(!allowedLatex.test(command))error('未対応のLaTeX記号です: '+command);
  const compact=raw.replace(/\s+/g,'');
  const usesCustomSymbol=/[⋄◇◆☆★⊙⊗⊕⊖⊘⊞⊠∘⋆△▽]/.test(raw)
    ||/\\(?:diamond|lozenge|oplus|otimes|odot|circ)\b/.test(raw);
  if(usesCustomSymbol&&!definitions.length)error('独自記号の計算にはdefinitionsで演算規則を定義してください');
  const functionDefinition=/^[A-Za-z][A-Za-z0-9_]*\([^()]*\)=/.test(compact);
  if(functionDefinition&&!definitions.length)error('関数定義はdefinitionsに分けて指定してください');
  const expr=validateExpression(raw,1200),variable=validateVariable(task.var||'x');
  if(target!=='solve'&&/(^|[^<>=])=([^=]|$)/.test(raw))error('等式を含む式はsolve以外では扱えません');
  if(target==='integrate_numeric'){
    if(task.min===undefined||task.max===undefined)error('定積分にはminとmaxが必要です');
    const request={op:'integrate_numeric',expr,variable,lower:task.min,upper:task.max};
    if(task.absoluteTolerance!==undefined)request.absoluteTolerance=task.absoluteTolerance;
    if(task.relativeTolerance!==undefined)request.relativeTolerance=task.relativeTolerance;
    if(task.tolerance!==undefined)request.tolerance=task.tolerance;
    return request;
  }
  if(target==='sum'){
    if(task.from===undefined||task.to===undefined)error('有限和にはfromとtoが必要です');
    return {op:'sum',expr,variable,from:task.from,to:task.to,step:task.step===undefined?1:task.step};
  }
  if(target==='limit'){
    if(task.point===undefined)error('極限にはpointが必要です');
    return {op:'limit',expr,variable,point:task.point};
  }
  if(target==='differentiate'&&task.at!==undefined){
    if(task.order!==undefined)error('数値微分と微分階数orderは同時に指定できません');
    return {op:'differentiate',expr,variable,at:task.at,step:task.step};
  }
  if(target==='differentiate'&&op==='differentiate_numeric')error('数値微分にはatが必要です');
  if(target==='differentiate'&&task.order!==undefined)return {op:'differentiate',expr,variable,order:task.order};
  if(target==='differentiate_symbolic'&&task.order!==undefined)return {op:target,expr,variable,order:task.order};
  const definitionField=definitions.length?{definitions}:{};
  if(target==='evaluate'){
    const request={op:'evaluate',expr,...definitionField};
    if(task.mode!==undefined)request.mode=task.mode;
    if(task.variables!==undefined)request.variables=task.variables;
    return request;
  }
  return {op:target,expr,variable,...definitionField};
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
    evaluate:['op','expr','expression','mode','variables','definitions'],
    eval:['op','expr','expression','mode','variables','definitions'],
    simplify:['op','expr','expression','variable','definitions'],
    factor:['op','expr','expression','variable','definitions'],
    expand:['op','expr','expression','variable','definitions'],
    differentiate:['op','expr','expression','variable','order','at','step','definitions'],
    differentiate_symbolic:['op','expr','expression','variable','order','definitions'],
    diff:['op','expr','expression','variable','order','at','step','definitions'],
    integrate:['op','expr','expression','variable','lower','upper','tolerance','absoluteTolerance','relativeTolerance','definitions'],
    integrate_numeric:['op','expr','expression','variable','lower','upper','tolerance','absoluteTolerance','relativeTolerance','definitions'],
    definite_integral:['op','expr','expression','variable','lower','upper','tolerance','absoluteTolerance','relativeTolerance','definitions'],
    integrate_symbolic:['op','expr','expression','variable','definitions'],
    antiderivative:['op','expr','expression','variable','definitions'],
    solve:['op','expr','expression','variable','definitions'],
    solve_equation:['op','expr','expression','variable','definitions'],
    solve_system:['op','equations','variables','definitions'],
    solve_equations:['op','equations','variables','definitions'],
    limit:['op','expr','expression','variable','point','definitions'],
    sum:['op','expr','expression','variable','from','to','step','definitions'],
    summation:['op','expr','expression','variable','from','to','step','definitions'],
    matrix:['op','expr','expression','variables','mode','definitions'],
    statistics:['op','expr','expression','variables','mode','definitions']
  };
  const allowed=schemas[op];
  if(!allowed)error('未対応の計算操作です: '+op);
  for(const key of Object.keys(request)){
    if(!allowed.includes(key))error(op+'では'+key+'を指定できません');
  }
  const definitions=normalizeCustomDefinitions(request.definitions);
  const rawExpr=request.expr??request.expression;
  const expr=typeof rawExpr==='string'
    ?(definitions.length?expandCustomExpression(extractMathExpression(rawExpr),definitions):extractMathExpression(rawExpr))
    :rawExpr;
  if(op==='evaluate'||op==='eval'){
    if(typeof expr!=='string')error('evaluateにはexprが必要です');
    const mode=['decimal','exact','high_precision'].includes(request.mode)?request.mode:'decimal';
    const compiled=compileExpression(expr,mode),scope=buildScope(request.variables,mode),value=ensureFiniteResult(evaluateCompiled(compiled,scope));
    return {op:'evaluate',value:textValue(value),mode,nodes:compiled.nodes,expression:compiled.source,
      customDefinitions:definitions.map(item=>item.kind==='function'?item.name+'('+item.parameters.join(',')+') = '+item.expression:item.parameters.join(' '+item.symbol+' ')+' = '+item.expression)};
  }
  if(['simplify','factor','expand'].includes(op)){
    if(typeof expr!=='string')error(op+'にはexprが必要です');
    return {op,result:casOperation(op,expr,request.variable||'x')};
  }
  if(['differentiate_symbolic','differentiate','diff'].includes(op)){
    if(typeof expr!=='string')error('微分にはexprが必要です');
    if(request.at!==undefined)return {op:'differentiate_numeric',...differentiateNumeric(expr,request.variable||'x',request.at,request.step)};
    const variable=request.variable||'x',result=casOperation('differentiate_symbolic',expr,variable,{order:request.order});
    return {op:'differentiate_symbolic',result,verification:verifySymbolicBySamples(expr,result,variable)};
  }
  if(['integrate_symbolic','antiderivative'].includes(op)){
    if(typeof expr!=='string')error('積分にはexprが必要です');
    const variable=request.variable||'x',result=casOperation('integrate_symbolic',expr,variable);
    return {op:'integrate_symbolic',result,verification:verifySymbolicBySamples(result,expr,variable)};
  }
  if(['integrate','integrate_numeric','definite_integral'].includes(op)){
    if(typeof expr!=='string')error('積分にはexprが必要です');
    if(request.lower===undefined||request.upper===undefined)return {op:'integrate_symbolic',result:casOperation('integrate_symbolic',expr,request.variable||'x')};
    return {op:'integrate_numeric',...integrateNumeric(expr,request.variable||'x',request.lower,request.upper,{absoluteTolerance:request.absoluteTolerance??request.tolerance,relativeTolerance:request.relativeTolerance})};
  }
  if(op==='solve'||op==='solve_equation'){if(typeof expr!=='string')error('solveにはexprが必要です');return {op:'solve',...solveEquation(expr,request.variable||'x')};}
  if(op==='solve_system'||op==='solve_equations'){
    const equations=(request.equations||[]).map(value=>definitions.length?expandCustomExpression(value,definitions):extractMathExpression(value));
    return {op:'solve_system',...solveSystem(equations,request.variables)};
  }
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
  if(r.op==='evaluate')return '計算結果: '+r.value+'\n計算モード: '+r.mode+'\n数式ノード数: '+r.nodes+(r.customDefinitions?.length?'\n適用した独自定義: '+r.customDefinitions.join(' / '):'');
  if(r.op==='integrate_numeric')return '定積分の数値近似: '+r.value+'\n推定絶対誤差: '+r.estimatedError+'\n評価回数: '+r.evaluations+'\n分割区間数: '+r.intervals+'\n計算法: '+r.method;
  if(r.op==='differentiate_numeric')return '数値微分: '+r.value+'\n推定誤差: '+r.estimatedError+'\n相対推定誤差: '+r.relativeEstimatedError+'\n刻み幅: '+r.step+'\n計算法: '+r.method;
  if(r.op==='integrate_symbolic')return '記号積分: '+r.result+' + C\\n微分による数値サンプル検証: '+(r.verification?.verified?'一致':'未確認')+' ('+(r.verification?.checks?.filter(item=>item.expected!==undefined).length||0)+'点を評価)';
  if(r.op==='differentiate_symbolic')return '記号微分: '+r.result+'\\n数値サンプル検証: '+(r.verification?.verified?'一致':'未確認')+' ('+(r.verification?.checks?.filter(item=>item.expected!==undefined).length||0)+'点を評価)';
  if(r.op==='solve')return '方程式の解: '+r.result+'\n解の一覧: '+(r.solutions||[]).join(', ')+'\n代入検証: '+((r.verification||[]).map(item=>item.root+' → 残差 '+(item.residual===null?'未評価':item.residual)+' ('+(item.verified?'確認済み':'未確認')+')').join(' / ')||'検証可能な解がありません');
  if(r.op==='solve_system')return '連立方程式の解:\n'+r.result+'\n代入検証: '+((r.verification||[]).map((item,index)=>'解 '+(index+1)+': '+(item.verified?'全式で確認済み':'未確認')+(item.checks.length?' / '+item.checks.map(check=>check.equation+' の残差 '+check.residual).join(', '):' / '+(item.note||'検証不可'))).join(' ; ')||'検証可能な解がありません');
  if(r.op==='sum')return '有限和: '+r.value+'\n項数: '+r.terms;
  return '計算結果: '+(r.result??r.value??'');
}
export function evaluateExpression(expression,options={}) {
  const mode=['decimal','exact','high_precision'].includes(options.mode)?options.mode:'decimal';
  const compiled=compileExpression(expression,mode),value=ensureFiniteResult(evaluateCompiled(compiled,buildScope(options.variables,mode)));
  return textValue(value);
}
export const NimMathEngineAPI=Object.freeze({
  executeMathRequest,executeText:executeMathText,evaluateExpression,extractMathExpression,validateCalcTask,normalizeUnicodeMath,normalizeCustomDefinitions,expandCustomExpression,
  compileExpression,integrateNumeric,solveExpression:solveEquation
});
if(typeof globalThis!=='undefined')globalThis.NimMathEngine=NimMathEngineAPI;
