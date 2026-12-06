'use strict';
(function(root){
 const effort=(values)=>({mode:'effort',options:values.map((value)=>({value,label:({none:'思考なし',low:'少なめ',medium:'標準',high:'多め',xhigh:'かなり多め',max:'最大'})[value]||value})),hint:'モデル公式のReasoning Effort'});
 const budget=()=>({mode:'budget',options:[{value:'low',label:'少なめ',budget:4096},{value:'medium',label:'標準',budget:8192},{value:'high',label:'多め',budget:16384},{value:'max',label:'最大',budget:32768}],hint:'reasoning_budget（推論トークン上限）'});
 const profiles={
  'nvidia/nemotron-3-ultra-550b-a55b':effort(['none','medium','high']),
  'nvidia/nemotron-3.5-super-vl-120b-a12b':effort(['none','low','high']),
  'nvidia/nemotron-3.5-lightning-30b-a3b':budget(),
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning':budget(),
  'nvidia/nemotron-3.5-bolt-e4b':{mode:'toggle',options:[{value:'off',label:'思考なし',enabled:false},{value:'on',label:'思考あり',enabled:true}],hint:'enable_thinking（オン／オフ）'},
  'minimaxai/minimax-m3.1-flash':effort(['low','medium','high','xhigh','max']),
  'moonshotai/kimi-k3.1-pro':effort(['low','medium','high','max'])
 };
 const fallback={mode:'default',options:[],hint:'このモデルは思考量の個別指定に未対応。モデル既定で実行'};
 root.NimReasoning=Object.freeze({get(id){return profiles[String(id||'')]||fallback;}});
})(globalThis);
