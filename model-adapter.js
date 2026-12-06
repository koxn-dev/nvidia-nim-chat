(function (root) {
'use strict';
const FIELDS={temperature:['temperature'],top_p:['top_p'],max_tokens:['max_tokens','max_completion_tokens'],frequency_penalty:['frequency_penalty'],presence_penalty:['presence_penalty'],seed:['seed'],stop:['stop'],n:['n'],logprobs:['logprobs'],top_logprobs:['top_logprobs'],reasoning_effort:['reasoning_effort'],stream_options:['stream_options'],response_format:['response_format'],tools:['tools'],tool_choice:['tool_choice'],parallel_tool_calls:['parallel_tool_calls']};
function number(v){if(typeof v==='number'&&Number.isFinite(v))return v;if(typeof v==='string'&&v.trim()&&Number.isFinite(Number(v)))return Number(v);return null;}
function ensure(p){if(!p||typeof p!=='object')p={};if(!Array.isArray(p.unsupported))p.unsupported=[];if(!p.limits||typeof p.limits!=='object')p.limits={};if(p.tokenParam!=='max_completion_tokens')p.tokenParam='max_tokens';return p;}
function aliases(k){return FIELDS[k]||[k];}
function activeAlias(body,key,p){if(key==='max_tokens'&&p.tokenParam==='max_completion_tokens'&&Object.hasOwn(body,'max_completion_tokens'))return 'max_completion_tokens';return aliases(key).find(x=>Object.hasOwn(body,x))||null;}
function applyLearnedProfile(body,source){const p=ensure(source),changes=[];
p.unsupported.forEach(k=>aliases(k).forEach(a=>{if(Object.hasOwn(body,a)){delete body[a];changes.push(a+' はこのモデルでは送信しない');}}));
if(p.tokenParam==='max_completion_tokens'&&Object.hasOwn(body,'max_tokens')){body.max_completion_tokens=body.max_tokens;delete body.max_tokens;changes.push('max_tokens を max_completion_tokens に切り替え');}
Object.keys(p.limits).forEach(k=>{const a=activeAlias(body,k,p),lim=p.limits[k];if(!a||!lim||typeof lim!=='object')return;const cur=number(body[a]);if(cur===null)return;let v=cur;if(number(lim.min)!==null)v=Math.max(v,number(lim.min));if(number(lim.max)!==null)v=Math.min(v,number(lim.max));if(v!==cur){body[a]=v;changes.push(a+' を '+v+' に調整');}});
return changes;}
function bounds(raw,index){const c=raw.slice(Math.max(0,index-100),Math.min(raw.length,index+650)),r={};let m=c.match(/["'](?:ge|minimum|min_value)["']\s*:\s*(-?\d+(?:\.\d+)?)/i);if(m)r.min=Number(m[1]);m=c.match(/["'](?:le|maximum|max_value|max_length)["']\s*:\s*(-?\d+(?:\.\d+)?)/i);if(m)r.max=Number(m[1]);
if(r.min===undefined){m=c.match(/(?:greater than or equal to|greater than|at least|minimum(?: value)?(?: is| of)?|>=|≥)\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i);if(m)r.min=Number(m[1]);}
if(r.max===undefined){m=c.match(/(?:less than or equal to|less than|at most|no more than|maximum(?: value)?(?: is| of)?|<=|≤)\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i);if(m)r.max=Number(m[1]);}
m=c.match(/between\s+(-?\d+(?:\.\d+)?)\s+and\s+(-?\d+(?:\.\d+)?)/i);if(m){if(r.min===undefined)r.min=Number(m[1]);if(r.max===undefined)r.max=Number(m[2]);}
if(r.min!==undefined&&!Number.isFinite(r.min))delete r.min;if(r.max!==undefined&&!Number.isFinite(r.max))delete r.max;if(r.min!==undefined&&r.max!==undefined&&r.min>r.max)return {};return r;}
function find(raw,body){const s=raw.toLowerCase(),keys=Object.keys(FIELDS).sort((a,b)=>Math.max(...aliases(b).map(x=>x.length))-Math.max(...aliases(a).map(x=>x.length)));
for(const k of keys)for(const a of aliases(k).slice().sort((x,y)=>y.length-x.length)){const i=s.indexOf(a.toLowerCase());if(i>=0)return {key:k,alias:a,index:i};}
if(Object.hasOwn(body,'max_tokens')&&s.includes('max_completion_tokens')&&/(required|missing|must provide|instead|use )/i.test(raw))return {key:'max_tokens',alias:'max_completion_tokens',index:s.indexOf('max_completion_tokens'),switchAlias:true};
return null;}
function learnFromError(body,source,rawError){const p=ensure(source),raw=String(rawError||''),m=find(raw,body);if(!m)return {changed:false,reason:''};
const aliasSwitch=m.key==='max_tokens'&&m.alias==='max_completion_tokens'&&Object.hasOwn(body,'max_tokens')&&(m.switchAlias||/(max_tokens.{0,80}(?:unsupported|unknown|unrecognized|not supported)|max_completion_tokens.{0,80}(?:required|missing))/i.test(raw));
if(aliasSwitch){p.tokenParam='max_completion_tokens';body.max_completion_tokens=body.max_tokens;delete body.max_tokens;return {changed:true,reason:'max_tokens を max_completion_tokens に切り替えて再試行'};}
const actual=m.alias==='max_completion_tokens'?'max_completion_tokens':(Object.hasOwn(body,m.alias)?m.alias:activeAlias(body,m.key,p));if(!actual||!Object.hasOwn(body,actual))return {changed:false,reason:''};
const unsupported=/(unsupported|not supported|unknown (?:parameter|field|argument)|unrecognized|extra inputs? are not permitted|unexpected keyword|not allowed|not permitted|does not support|is not supported)/i.test(raw),lim=bounds(raw,m.index);
if(unsupported){if(!p.unsupported.includes(m.key))p.unsupported.push(m.key);aliases(m.key).forEach(a=>delete body[a]);return {changed:true,reason:m.key+' はこのモデルで非対応のため除外して再試行'};}
if(Object.keys(lim).length){p.limits[m.key]=Object.assign({},p.limits[m.key]||{},lim);const cur=number(body[actual]);if(cur!==null){let v=cur;if(lim.min!==undefined)v=Math.max(v,lim.min);if(lim.max!==undefined)v=Math.min(v,lim.max);if(v!==cur){body[actual]=v;return {changed:true,reason:m.key+' の許容範囲に合わせて '+v+' に調整して再試行'};}}}
return {changed:false,reason:''};}
function mergeModelMetadata(model,source){const p=ensure(source);if(!model||typeof model!=='object')return p;const cap=number(model.max_output_tokens??model.max_completion_tokens_limit??model.max_tokens_limit);if(cap!==null&&cap>0)p.limits.max_tokens=Object.assign({},p.limits.max_tokens||{},{max:cap});
[model.parameter_limits,model.parameterLimits,model.limits].forEach(c=>{if(!c||typeof c!=='object')return;Object.keys(FIELDS).forEach(k=>{const item=c[k]||aliases(k).map(a=>c[a]).find(Boolean);if(!item||typeof item!=='object')return;const next={},min=number(item.min??item.minimum),max=number(item.max??item.maximum);if(min!==null)next.min=min;if(max!==null)next.max=max;if(Object.keys(next).length)p.limits[k]=Object.assign({},p.limits[k]||{},next);});});return p;}
function describe(source){const p=ensure(source),out=[];Object.keys(p.limits).forEach(k=>{const x=p.limits[k]||{};if(x.min!==undefined||x.max!==undefined)out.push(k+' '+(x.min!==undefined?x.min:'…')+'–'+(x.max!==undefined?x.max:'…'));});if(p.unsupported.length)out.push('非対応: '+p.unsupported.join(', '));return out;}
root.NimModelAdapter={applyLearnedProfile,learnFromError,mergeModelMetadata,describe};
})(globalThis);
