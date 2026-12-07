'use strict';
(function(root){
 const effort=(values)=>({mode:'effort',options:values.map(value=>({value,label:({none:'思考なし',low:'少なめ',medium:'標準',high:'多め',xhigh:'かなり多め',max:'最大'})[value]||value})),hint:'モデル公式のReasoning Effort'});
 const lightning=()=>({mode:'lightning',options:[
  {value:'off',label:'思考なし',enabled:false},
  {value:'low',label:'少なめ',enabled:true,budget:1024},
  {value:'medium',label:'標準',enabled:true,budget:4096},
  {value:'high',label:'多め',enabled:true,budget:8192}
 ],hint:'enable_thinking + reasoning_budget'});
 const toggle=(hint)=>({mode:'toggle',options:[
  {value:'off',label:'思考なし',enabled:false},
  {value:'on',label:'思考あり',enabled:true}
 ],hint});
 const profiles={
  'nvidia/nemotron-3-ultra-550b-a55b':effort(['none','medium','high']),
  'nvidia/nemotron-3.5-super-vl-120b-a12b':effort(['none','low','high']),
  'nvidia/nemotron-3.5-lightning-30b-a3b':lightning(),
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning':toggle('enable_thinking（オン／オフ）'),
  'nvidia/nemotron-3.5-bolt-e4b':toggle('enable_thinking（オン／オフ）'),
  'minimaxai/minimax-m3.1-flash':effort(['low','medium','high','xhigh','max']),
  'moonshotai/kimi-k3.1-pro':effort(['low','medium','high','max'])
 };
 const fallback={mode:'default',options:[],hint:'このモデルは思考量の個別指定に未対応。モデル既定で実行'};
 function get(id){return profiles[String(id||'')]||fallback;}
 function apply(body,id,value){
  const profile=get(id),option=profile.options.find(item=>item.value===value);
  if(!option)return body;
  if(profile.mode==='effort')body.reasoning_effort=option.value;
  else if(profile.mode==='budget')body.reasoning_budget=option.budget;
  else if(profile.mode==='toggle')body.chat_template_kwargs=Object.assign({},body.chat_template_kwargs||{},{enable_thinking:option.enabled});
  else if(profile.mode==='lightning'){
   body.chat_template_kwargs=Object.assign({},body.chat_template_kwargs||{},{enable_thinking:option.enabled});
   if(option.budget){body.reasoning_budget=option.budget;body.max_tokens=Math.max(Number(body.max_tokens)||0,option.budget+512);}
   else delete body.reasoning_budget;
  }
  return body;
 }
 root.NimReasoning=Object.freeze({get,apply});
})(globalThis);
