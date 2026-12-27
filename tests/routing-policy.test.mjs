import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source=readFileSync(new URL("../routing-policy.js",import.meta.url),"utf8");
const context={module:{exports:{}}};
vm.runInNewContext(source,context,{filename:"routing-policy.js"});
const policy=context.module.exports;
const available=["lightning","vl","ultra"];
const profile=(overrides={})=>Object.assign({
  kind:"general",level:"easy",complexityScore:2,model:"vl",effort:"low",
  allowedTools:[],toolBudget:{rounds:2,calls:3}
},overrides);

test("balanced keeps the current Orbit route and does not mutate inputs",()=>{
  const original=profile();
  const result=policy.apply("balanced",original,{availableModelKeys:available});
  assert.equal(result.applied,false);
  assert.equal(result.profile.model,"vl");
  assert.equal(original.model,"vl");
});

test("fast sends only simple text requests directly to Lightning",()=>{
  const result=policy.apply("fast",profile(),{availableModelKeys:available});
  assert.equal(result.applied,true);
  assert.equal(result.profile.model,"lightning");
  assert.equal(result.profile.effort,"off");
});

test("fast does not override specialist, complex, media, or document tasks",()=>{
  for(const [item,options] of [
    [profile({kind:"math"}),{}],
    [profile({kotohaProfile:"axiom"}),{}],
    [profile({kotohaProfile:"forge"}),{}],
    [profile({requiresToolLoop:true}),{}],
    [profile({allowedTools:["search_web"]}),{}],
    [profile({execution:"server-web-search"}),{}],
    [profile({contextualPromptUsed:true}),{}],
    [profile({complexityScore:null}),{}],
    [profile({level:"hard",complexityScore:9}),{}],
    [profile({complexityScore:undefined}),{}],
    [profile(),{hasMedia:true}],
    [profile(),{hasDocuments:true}]
  ]){
    const result=policy.apply("fast",item,{availableModelKeys:available,...options});
    assert.equal(result.applied,false);
  }
});

test("fast safely falls back when Lightning is unavailable",()=>{
  const result=policy.apply("fast",profile(),{availableModelKeys:["vl"]});
  assert.equal(result.applied,false);
  assert.equal(result.profile.model,"vl");
});

test("precise uses Ultra for hard tasks and Super VL for regular tasks",()=>{
  const hard=policy.apply("precise",profile({kind:"math",level:"hard",complexityScore:9}),{availableModelKeys:available});
  assert.equal(hard.profile.model,"ultra");
  assert.equal(hard.profile.effort,"high");
  const regular=policy.apply("precise",profile(),{availableModelKeys:available});
  assert.equal(regular.profile.model,"vl");
  assert.equal(regular.profile.effort,"medium");
});

test("unknown modes normalize to balanced",()=>{
  assert.equal(policy.normalizeMode("turbo"),"balanced");
});
