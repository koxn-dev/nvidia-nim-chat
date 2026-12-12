import test from 'node:test';
import assert from 'node:assert/strict';
import '../chat-context.js';
const api=globalThis.NimChatContext;

test('retains complete recent turns including tool-call and tool-result pairs',()=>{
  const messages=[
    {role:'user',content:'old request'},
    {role:'assistant',content:null,tool_calls:[{id:'call-1'}]},
    {role:'tool',tool_call_id:'call-1',content:'old result'},
    {role:'assistant',content:'old answer'},
    {role:'user',content:'latest request'},
    {role:'assistant',content:'latest answer'}
  ];
  const result=api.selectRecentMessages(messages,{maxTurns:1,maxChars:10000});
  assert.deepEqual(result.messages,messages.slice(4));
  assert.equal(result.omittedTurns,1);
  assert.equal(result.omittedMessages,4);
});

test('limits prior context by size without truncating the latest turn',()=>{
  const messages=[
    {role:'user',content:'A'.repeat(2500)},
    {role:'assistant',content:'B'.repeat(2500)},
    {role:'user',content:'latest'},
    {role:'assistant',content:'answer'}
  ];
  const result=api.selectRecentMessages(messages,{maxChars:1024,maxTurns:10});
  assert.deepEqual(result.messages,messages.slice(2));
  assert.equal(result.omittedTurns,1);
});

test('keeps a latest turn intact even when that turn exceeds the budget',()=>{
  const messages=[
    {role:'user',content:'old'},
    {role:'assistant',content:'old answer'},
    {role:'user',content:'C'.repeat(4000)},
    {role:'assistant',content:'latest answer'}
  ];
  const result=api.selectRecentMessages(messages,{maxChars:1024,maxTurns:10});
  assert.equal(result.messages[0].content,'C'.repeat(4000));
  assert.equal(result.messages.length,2);
  assert.equal(result.omittedTurns,1);
});

test('respects the recent-turn count and keeps chronological order',()=>{
  const messages=[];
  for(let i=0;i<6;i++){messages.push({role:'user',content:'question '+i});messages.push({role:'assistant',content:'answer '+i});}
  const result=api.selectRecentMessages(messages,{maxTurns:3,maxChars:100000});
  assert.deepEqual(result.messages,messages.slice(-6));
  assert.equal(result.omittedTurns,3);
});
