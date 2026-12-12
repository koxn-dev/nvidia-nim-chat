'use strict';
(function(root){
  const DEFAULT_MAX_CHARS=48000;
  const DEFAULT_MAX_TURNS=10;
  function valueSize(value){
    if(value===null||value===undefined)return 0;
    if(typeof value==='string')return value.length;
    try{return JSON.stringify(value).length;}
    catch(_){return String(value).length;}
  }
  function messageSize(message){
    if(!message||typeof message!=='object')return valueSize(message);
    return 64+valueSize(message.content)+valueSize(message.internalReasoning)
      +valueSize(message.reasoning_content)+valueSize(message.tool_calls)+valueSize(message.function_call);
  }
  function groupTurns(messages){
    const groups=[];
    let current=[];
    for(const message of Array.isArray(messages)?messages:[]){
      if(message&&message.role==='user'&&current.length){groups.push(current);current=[];}
      current.push(message);
    }
    if(current.length)groups.push(current);
    return groups;
  }
  function selectRecentMessages(messages,options={}){
    const groups=groupTurns(messages);
    if(!groups.length)return {messages:[],omittedTurns:0,omittedMessages:0,estimatedChars:0};
    const maxChars=Math.max(1024,Math.min(500000,Math.floor(Number(options.maxChars)||DEFAULT_MAX_CHARS)));
    const maxTurns=Math.max(1,Math.min(40,Math.floor(Number(options.maxTurns)||DEFAULT_MAX_TURNS)));
    let start=groups.length-1;
    let estimatedChars=groups[start].reduce((sum,message)=>sum+messageSize(message),0);
    while(start>0&&groups.length-start<maxTurns){
      const previousSize=groups[start-1].reduce((sum,message)=>sum+messageSize(message),0);
      if(estimatedChars+previousSize>maxChars)break;
      estimatedChars+=previousSize;
      start--;
    }
    const selected=groups.slice(start);
    return {messages:selected.flat(),omittedTurns:start,
      omittedMessages:groups.slice(0,start).reduce((sum,group)=>sum+group.length,0),estimatedChars};
  }
  root.NimChatContext=Object.freeze({DEFAULT_MAX_CHARS,DEFAULT_MAX_TURNS,messageSize,groupTurns,selectRecentMessages});
})(globalThis);
