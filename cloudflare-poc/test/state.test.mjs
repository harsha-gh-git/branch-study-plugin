import test from "node:test";
import assert from "node:assert/strict";
import {emptyState,addQuestion,recordAnswer,pathFor,makeRequest,deliverRequest,discardPending} from "../src/state.mjs";

function example(){
  let s=addQuestion(emptyState(),"What is a derivative?","",()=>"a");
  s=recordAnswer(s,"a","A rate of change.");
  s=addQuestion(s,"Give an example.","rate of change",()=>"b");
  s=recordAnswer(s,"b","The derivative of x² is 2x.");
  s={...s,active:"a"};
  return addQuestion(s,"How does this relate to slope?","",()=>"c");
}
test("requests include only the selected ancestry when automatic saving is off",()=>{
  const request=makeRequest(example(),false), context=JSON.parse(request.context);
  assert.deepEqual(context.ancestors.map(n=>n.question),["What is a derivative?"]);
  assert.equal(context.question,"How does this relate to slope?");
  assert.equal(context.snapshot,undefined);
});
test("experimental save preserves siblings and records the selected answer",()=>{
  const s=example(), request=makeRequest(s,true), context=JSON.parse(request.context);
  const saved=recordAnswer(context.snapshot,context.branchId,"Slope is the derivative.");
  assert.deepEqual(pathFor(saved,"c").map(n=>n.id),["a","c"]);
  assert.equal(saved.nodes.find(n=>n.id==="b").answer,"The derivative of x² is 2x.");
  assert.equal(s.nodes.find(n=>n.id==="c").answer,"");
});
test("host receives context before the user message",async()=>{
  const calls=[],host={
    updateModelContext:async p=>{calls.push(["context",p]);return {};},
    sendMessage:async p=>{calls.push(["message",p]);return {};}
  };
  await deliverRequest(host,example(),true);
  assert.deepEqual(calls.map(c=>c[0]),["context","message"]);
  assert.match(calls[1][1].content[0].text,/save_study_answer/);
});
test("declined context does not send a question",async()=>{
  let sent=false;
  await assert.rejects(deliverRequest({
    updateModelContext:async()=>({isError:true}),sendMessage:async()=>{sent=true;}
  },example(),true));
  assert.equal(sent,false);
});
test("pending questions can be discarded",()=>{
  const s=discardPending(example(),"c");
  assert.equal(s.active,"a");assert.equal(s.nodes.length,2);
});
