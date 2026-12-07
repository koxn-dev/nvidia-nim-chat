'use strict';
(function(root){
 const LIMIT={chars:1200,tokens:512,depth:64,evals:100000,terms:100000,value:1e150};
 const FUN={abs:[Math.abs,1,1],sqrt:[Math.sqrt,1,1],sin:[Math.sin,1,1],cos:[Math.cos,1,1],tan:[Math.tan,1,1],asin:[Math.asin,1,1],acos:[Math.acos,1,1],atan:[Math.atan,1,1],sinh:[Math.sinh,1,1],cosh:[Math.cosh,1,1],tanh:[Math.tanh,1,1],ln:[Math.log,1,1],log:[Math.log10,1,1],log10:[Math.log10,1,1],exp:[Math.exp,1,1],floor:[Math.floor,1,1],ceil:[Math.ceil,1,1],round:[Math.round,1,1],min:[Math.min,1,16],max:[Math.max,1,16],pow:[Math.pow,2,2]};
 const PREC={'+':10,'-':10,'*':20,'/':20,'%':20,'^':30};
 function finite(n){if(!Number.isFinite(n)||Math.abs(n)>LIMIT.value)throw Error('計算結果が数値の範囲を超えました');return n;}
 function fmt(n){return Math.abs(n)<1e-14?'0':Number.isInteger(n)?String(n):String(Number(n.toPrecision(12)));}
 function tokenize(input){
  const s=String(input||'').replace(/[−–—]/g,'-').replace(/[×·⋅]/g,'*').replace(/÷/g,'/').replace(/π/g,'pi').replace(/\*\*/g,'^').trim();
  if(!s)throw Error('数式が空です');if(s.length>LIMIT.chars)throw Error('数式が長すぎます');
  const out=[];let i=0;
  while(i<s.length){if(/\s/.test(s[i])){i++;continue;}const rest=s.slice(i),n=rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
   if(n){const v=Number(n[0]);if(!Number.isFinite(v))throw Error('数値が有限の範囲を超えています');out.push({t:'n',v});i+=n[0].length;}
   else{const id=rest.match(/^[A-Za-z_][A-Za-z0-9_]*/);if(id){out.push({t:'id',v:id[0].toLowerCase()});i+=id[0].length;}else{const c=s[i];if('+-*/%^(),'.includes(c)){out.push({t:c,v:c});i++;}else throw Error('使用できない文字があります: '+c);}}
   if(out.length>LIMIT.tokens)throw Error('数式の要素数が多すぎます');
  }out.push({t:'eof'});return out;
 }
 function parse(source,names){
  const ts=tokenize(source);let p=0;const vars=new Set((Array.isArray(names)?(names.length?names:['x']):[names||'x']).map(x=>String(x).toLowerCase()));
  const peek=()=>ts[p],take=()=>ts[p++],begins=t=>t.t==='n'||t.t==='id'||t.t==='(';
  function atom(d){
   if(d>LIMIT.depth)throw Error('数式が複雑すぎます');const t=take();
   if(t.t==='n')return {k:'n',v:t.v};
   if(t.t==='+'||t.t==='-')return {k:'u',op:t.t,a:expr(25,d+1)};
   if(t.t==='('){const x=expr(0,d+1);if(take().t!==')')throw Error('閉じ括弧 ) が不足しています');return x;}
   if(t.t==='id'){
    if(t.v==='pi')return {k:'n',v:Math.PI};if(t.v==='e')return {k:'n',v:Math.E};
    if(FUN[t.v]&&peek().t==='('){take();const a=[];if(peek().t!==')'){do{a.push(expr(0,d+1));if(peek().t!==',')break;take();}while(true);}if(take().t!==')')throw Error('関数の閉じ括弧 ) が不足しています');if(a.length<FUN[t.v][1]||a.length>FUN[t.v][2])throw Error(t.v+'() の引数の数が不正です');return {k:'f',name:t.v,args:a};}
    if(peek().t==='('&&!vars.has(t.v))throw Error('未対応の関数です: '+t.v);
    if(vars.has(t.v))return {k:'v',name:t.v};throw Error('未定義の変数または関数です: '+t.v);
   }throw Error('数式の途中に予期しない記号があります');
  }
  function expr(min,d){let l=atom(d);while(true){const n=peek();let op=n.t,pr=PREC[op],implicit=false;if(pr===undefined&&begins(n)){op='*';pr=20;implicit=true;}if(pr===undefined||pr<min)break;if(!implicit)take();l={k:'b',op,l,r:expr(pr+(op==='^'?0:1),d+1)};}return l;}
  const tree=expr(0,0);if(peek().t!=='eof')throw Error('数式の末尾に余分な記号があります');return tree;
 }
 function calc(n,vars,d=0){
  if(d>LIMIT.depth)throw Error('数式の計算が複雑すぎます');
  if(n.k==='n')return n.v;if(n.k==='v'){if(!Object.prototype.hasOwnProperty.call(vars,n.name))throw Error('変数 '+n.name+' の値が指定されていません');return finite(Number(vars[n.name]));}
  if(n.k==='u'){const x=calc(n.a,vars,d+1);return finite(n.op==='-'?-x:x);}
  if(n.k==='f')return finite(FUN[n.name][0](...n.args.map(x=>calc(x,vars,d+1))));
  const a=calc(n.l,vars,d+1),b=calc(n.r,vars,d+1);
  if(n.op==='+')return finite(a+b);if(n.op==='-')return finite(a-b);if(n.op==='*')return finite(a*b);
  if(n.op==='/'){if(!b)throw Error('0では割れません');return finite(a/b);}
  if(n.op==='%'){if(!b)throw Error('0で割った余りは計算できません');return finite(a%b);}
  if(n.op==='^'){if(Math.abs(b)>1000)throw Error('指数が大きすぎます');return finite(Math.pow(a,b));}
  throw Error('未対応の演算子です');
 }
 function num(x,label){const n=Number(x);if(!Number.isFinite(n))throw Error(label+'には有限の数値を指定してください');return n;}
 function integrate(source,v,lo,hi,tol=1e-9){
  const a0=num(lo,'下限'),b0=num(hi,'上限'),eps=num(tol,'許容誤差');if(!(eps>0&&eps<.01))throw Error('許容誤差は0より大きく0.01未満にしてください');if(a0===b0)return {value:0,error:0,evaluations:0};
  const sign=b0>=a0?1:-1,a=Math.min(a0,b0),b=Math.max(a0,b0),ast=parse(source,v);let count=0;
  const f=x=>{if(++count>LIMIT.evals)throw Error('積分の計算量上限に達しました');return calc(ast,{[v]:x});};
  const sim=(l,r,x,y,z)=>(r-l)*(x+4*y+z)/6,m=(a+b)/2,fa=f(a),fm=f(m),fb=f(b),whole=sim(a,b,fa,fm,fb);
  function rec(l,r,fl,fc,fr,old,e,depth){
   if(!depth)throw Error('数値積分が収束しません。区間を分割するか許容誤差を緩めてください');
   const c=(l+r)/2,lm=(l+c)/2,rm=(c+r)/2,flm=f(lm),frm=f(rm),left=sim(l,c,fl,flm,fc),right=sim(c,r,fc,frm,fr),delta=left+right-old;
   if(Math.abs(delta)<=15*e)return {value:left+right+delta/15,error:Math.abs(delta)/15};
   const x=rec(l,c,fl,flm,fc,left,e/2,depth-1),y=rec(c,r,fc,frm,fr,right,e/2,depth-1);return {value:x.value+y.value,error:x.error+y.error};
  }
  const z=rec(a,b,fa,fm,fb,whole,eps,24);return {value:finite(sign*z.value),error:z.error,evaluations:count};
 }
 function polynomial(ast,v,d=0){
  if(d>LIMIT.depth)throw Error('多項式が複雑すぎます');const o=new Map(),add=(p,c)=>{if(Math.abs(c)>1e-14)o.set(p,(o.get(p)||0)+c);if(Math.abs(o.get(p)||0)<=1e-14)o.delete(p);};
  if(ast.k==='n'){add(0,ast.v);return o;}if(ast.k==='v'&&ast.name===v){add(1,1);return o;}
  if(ast.k==='u'){for(const [p,c] of polynomial(ast.a,v,d+1))add(p,ast.op==='-'?-c:c);return o;}
  if(ast.k!=='b')throw Error('この式は多項式の記号計算に対応していません');
  const a=polynomial(ast.l,v,d+1),b=polynomial(ast.r,v,d+1);
  if(ast.op==='+'||ast.op==='-'){for(const [p,c] of a)add(p,c);for(const [p,c] of b)add(p,ast.op==='+'?c:-c);return o;}
  if(ast.op==='*'){for(const [i,x] of a)for(const [j,y] of b){if(i+j>32)throw Error('多項式の次数上限(32)を超えています');add(i+j,x*y);}return o;}
  if(ast.op==='/'){if(b.size!==1||!b.has(0)||!b.get(0))throw Error('記号計算では0以外の定数による割り算だけ対応しています');for(const [p,c] of a)add(p,c/b.get(0));return o;}
  if(ast.op==='^'){
   if(b.size!==1||!b.has(0)||!Number.isInteger(b.get(0))||b.get(0)<0||b.get(0)>32)throw Error('多項式の指数は0〜32の整数にしてください');
   let result=new Map([[0,1]]);for(let k=0;k<b.get(0);k++){const n=new Map();for(const [i,x] of result)for(const [j,y] of a){if(i+j>32)throw Error('多項式の次数上限(32)を超えています');n.set(i+j,(n.get(i+j)||0)+x*y);}result=n;}return result;
  }throw Error('記号計算では加減乗除と整数乗だけ対応しています');
 }
 function ptext(m,v){const a=[...m].filter(([,c])=>Math.abs(c)>1e-14).sort((x,y)=>y[0]-x[0]);if(!a.length)return '0';let s='';a.forEach(([p,c],i)=>{const n=c<0,abs=Math.abs(c),t=p===0?fmt(abs):(Math.abs(abs-1)<1e-14?'':fmt(abs)+'*')+(p===1?v:v+'^'+p);s+=i===0?(n?'-':'')+t:(n?' - ':' + ')+t;});return s;}
 function symbolic(expr,v,mode){const source=polynomial(parse(expr,v),v),out=new Map();for(const [p,c] of source){if(mode==='int')out.set(p+1,c/(p+1));else if(p)out.set(p-1,c*p);}return {text:ptext(out,v),coefficients:[...out]};}
 function sum(source,v,from,to,step=1){
  const a=num(from,'開始値'),b=num(to,'終了値'),d=num(step,'刻み幅');if(!Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(d)||!d)throw Error('総和の開始値・終了値・刻み幅は整数で指定してください');if((b-a)*d<0)throw Error('刻み幅の向きが範囲と一致していません');
  const count=Math.floor((b-a)/d)+1;if(count<1||count>LIMIT.terms)throw Error('総和の項数は1〜100,000にしてください');const ast=parse(source,v);let total=0,comp=0;
  for(let i=0,x=a;i<count;i++,x+=d){const y=calc(ast,{[v]:x})-comp,t=total+y;comp=(t-total)-y;total=finite(t);}return {value:total,terms:count};
 }
 function derivative(source,v,at,step=1e-6){
  const x=num(at,'微分する点'),h0=num(step,'刻み幅');if(!(h0>0&&h0<.1))throw Error('微分の刻み幅は0より大きく0.1未満にしてください');const ast=parse(source,v),f=z=>calc(ast,{[v]:z}),h=h0*Math.max(1,Math.abs(x)),coarse=(f(x+h)-f(x-h))/(2*h),half=h/2,fine=(f(x+half)-f(x-half))/(2*half);return {value:finite((4*fine-coarse)/3),error:Math.abs(fine-coarse)/3,step:half};
 }
 function execute(text){
  let r;try{r=JSON.parse(String(text||''));}catch(_){throw Error('tool:calcにはJSON形式の計算指示が必要です。例: {"op":"integrate","expr":"x^2","variable":"x","lower":0,"upper":1}');}
  if(!r||typeof r!=='object'||Array.isArray(r))throw Error('計算指示はJSONオブジェクトで指定してください');
  const schemas={evaluate:['op','expr','variable','variables'],integrate:['op','expr','variable','lower','upper','tolerance'],integrate_symbolic:['op','expr','variable','lower','upper'],differentiate:['op','expr','variable','at','step'],differentiate_symbolic:['op','expr','variable'],sum:['op','expr','variable','from','to','step']};
  if(typeof r.op!=='string'||!schemas[r.op])throw Error('未対応の計算操作です: '+String(r.op||'(未指定)'));
  for(const k of Object.keys(r))if(!schemas[r.op].includes(k))throw Error(r.op+'では'+k+'を指定できません');if(typeof r.expr!=='string'||!r.expr.trim())throw Error('計算指示にexprが必要です');
  const v=String(r.variable||'x').toLowerCase();if(!/^[a-z][a-z0-9_]{0,15}$/.test(v)||['pi','e'].includes(v)||FUN[v])throw Error('変数名が不正です');
  if(r.op==='integrate'&&(!('lower'in r)||!('upper'in r)))throw Error('定積分にはlowerとupperの両方が必要です');if(r.op==='differentiate'&&!('at'in r))throw Error('数値微分にはat（微分する点）が必要です');if(r.op==='sum'&&(!('from'in r)||!('to'in r)))throw Error('総和にはfromとtoが必要です');
  if(r.op==='evaluate'){
   const src=r.variables===undefined?{}:r.variables;if(!src||typeof src!=='object'||Array.isArray(src))throw Error('variablesは変数と数値のJSONオブジェクトで指定してください');const vars={};for(const k of Object.keys(src)){if(!/^[a-z][a-z0-9_]{0,15}$/i.test(k)||!Number.isFinite(Number(src[k])))throw Error('variablesの指定が不正です: '+k);vars[k.toLowerCase()]=Number(src[k]);}
   const value=calc(parse(r.expr,Object.keys(vars)),vars);return {op:r.op,value,display:fmt(value)};
  }
  if(r.op==='integrate'){const z=integrate(r.expr,v,r.lower,r.upper,r.tolerance);return {op:r.op,...z,display:fmt(z.value)};}
  if(r.op==='integrate_symbolic'||r.op==='differentiate_symbolic'){
   const z=symbolic(r.expr,v,r.op==='integrate_symbolic'?'int':'diff');if(r.lower!==undefined||r.upper!==undefined){if(r.lower===undefined||r.upper===undefined)throw Error('定積分にはlowerとupperの両方が必要です');if(r.op!=='integrate_symbolic')throw Error('微分ではlower/upperを指定できません');const a=num(r.lower,'下限'),b=num(r.upper,'上限'),value=finite(z.coefficients.reduce((s,[p,c])=>s+c*(Math.pow(b,p)-Math.pow(a,p)),0));return {op:r.op,text:z.text,value,display:fmt(value),exactForPolynomial:true};}
   return {op:r.op,text:z.text,display:z.text+(r.op==='integrate_symbolic'?' + C':'')};
  }
  if(r.op==='differentiate'){const z=derivative(r.expr,v,r.at,r.step);return {op:r.op,...z,display:fmt(z.value)};}
  if(r.op==='sum'){const z=sum(r.expr,v,r.from,r.to,r.step);return {op:r.op,...z,display:fmt(z.value)};}
  throw Error('未対応の計算操作です');
 }
 function executeText(text){
  const r=execute(text),labels={evaluate:'計算結果',integrate:'定積分の数値近似',integrate_symbolic:'多項式の不定積分',differentiate:'導関数の数値近似',differentiate_symbolic:'多項式の微分',sum:'有限和'};let s=labels[r.op]+': '+r.display;
  if(r.op==='integrate')s+='\n推定誤差: '+r.error+'\n評価回数: '+r.evaluations+'\n計算法: 適応型Simpson法';
  if(r.op==='differentiate')s+='\n推定誤差: '+r.error+'\n刻み幅: '+r.step+'\n計算法: Richardson外挿付き中心差分';
  if(r.op==='sum')s+='\n項数: '+r.terms;if(r.exactForPolynomial)s+='\n多項式の原始関数を用いた厳密な定積分値';return s;
 }
 function evaluateExpression(source){return calc(parse(source,'x'),{});}
 root.NimMathEngine=Object.freeze({tokenize,parseExpression:parse,evaluateExpression,integrate,execute,executeText});
})(globalThis);
