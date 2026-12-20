import test from "node:test";
import assert from "node:assert/strict";
import {makeBranch, branchHistory, lineage, sampleState, conversationContainers} from "./core.mjs";

test("a nested branch includes ancestors only through its source message", () => {
  const root = makeBranch("Root");
  root.messages = [
    {id:"u1",role:"user",content:"First question"},
    {id:"a1",role:"assistant",content:"First answer"},
    {id:"u2",role:"user",content:"Later question"}
  ];
  const child = makeBranch("Child", root.id, "a1", "First answer");
  child.messages = [
    {id:"u3",role:"user",content:"Explain this"},
    {id:"a2",role:"assistant",content:"Explanation"},
    {id:"u4",role:"user",content:"Later child question"}
  ];
  const sibling = makeBranch("Sibling", root.id, "u2", "Later question");
  const grandchild = makeBranch("Grandchild", child.id, "a2", "Explanation");
  grandchild.messages = [{id:"u5",role:"user",content:"Why?"}];
  const all = [root, child, sibling, grandchild];
  assert.deepEqual(lineage(all, grandchild.id).map(b=>b.title), ["Root","Child","Grandchild"]);
  const history = branchHistory(all, grandchild.id);
  assert.equal(history.length, 5);
  assert.equal(history[1].content, "First answer");
  assert.match(history[2].content, /Explain this/);
  assert.match(history[4].content, /Explanation/);
  assert.ok(!JSON.stringify(history).includes("Later"));
});

test("example branch has a valid source", () => {
  const state = sampleState();
  const child = state.branches[1];
  assert.equal(child.parent, state.active);
  assert.ok(state.branches[0].messages.some(m => m.id === child.anchor));
  assert.equal(branchHistory(state.branches, child.id).length, 4);
});

import {layoutGraph} from "./graph.mjs";
test("graph groups turns and connects branches to their source container", () => {
  const state = sampleState();
  const child = state.branches[1];
  child.messages.push({id:"follow-up",role:"user",content:"What happens next?"});
  child.messages.push({id:"reply",role:"assistant",content:"More detail."});
  const graph = layoutGraph(state.branches, child.id);
  assert.equal(graph.nodes.length, 3);
  assert.equal(graph.edges.length, 2);
  assert.ok(graph.edges.some(e => e.from.id === state.branches[0].messages[0].id && e.to.id === child.messages[0].id));
  assert.ok(graph.nodes.some(n => n.id === "follow-up" && n.answer === "More detail."));
  assert.equal(graph.nodes.filter(n => n.branchId === child.id).length, 2);
});
test("attachments follow the branch history", () => {
  const root = makeBranch("Files");
  root.messages = [{id:"a",role:"user",content:"Read this",files:[{name:"notes.txt",mime:"text/plain",data:"YQ=="}]}];
  const child = makeBranch("Follow-up",root.id,"a","Read this");
  child.messages = [{id:"b",role:"user",content:"How does this compare to the earlier example?"}];
  assert.equal(branchHistory([root,child],child.id)[0].files[0].name,"notes.txt");
});

test("branching from a question includes its answer and excludes later turns", () => {
  const root = makeBranch("Root");
  root.messages = [
    {id:"q1",role:"user",content:"First question"},
    {id:"a1",role:"assistant",content:"First answer"},
    {id:"q2",role:"user",content:"Later question"},
    {id:"a2",role:"assistant",content:"Later answer"}
  ];
  const child = makeBranch("Follow-up",root.id,"q1","First question");
  child.messages = [{id:"q3",role:"user",content:"How does this compare to the earlier example?"}];
  assert.equal(conversationContainers(root.messages).length,2);
  const history = branchHistory([root,child],child.id);
  assert.equal(history.length,3);
  assert.equal(history[1].content,"First answer");
  assert.ok(!JSON.stringify(history).includes("Later"));
  child.anchor = "a1";
  assert.deepEqual(branchHistory([root,child],child.id),history);
});

test("a custom question retains the selected excerpt and card context", () => {
  const state = sampleState();
  const root = state.branches[0];
  const child = makeBranch("Custom",root.id,root.messages[0].id,"light energy");
  child.messages = [{id:"custom",role:"user",content:"Can this happen without sunlight?"}];
  const history = branchHistory([...state.branches,child],child.id);
  assert.equal(history[1].role,"assistant");
  assert.match(history.at(-1).content,/light energy/);
  assert.match(history.at(-1).content,/Can this happen without sunlight\?/);
});

import {studyRoots, rememberBranch, resumeBranch} from "./core.mjs";
test("chat history resumes the last branch of each study", () => {
  const state = sampleState();
  const root = state.branches[0], child = state.branches[1];
  const other = makeBranch("Another chat");
  state.branches.push(other);
  rememberBranch(state.branches,child.id,true);
  rememberBranch(state.branches,other.id,true);
  assert.equal(studyRoots(state.branches).length,2);
  assert.equal(resumeBranch(state.branches,root),child.id);
  assert.equal(resumeBranch(state.branches,other),other.id);
});

test("editing forks before a question and preserves original history and files", async () => {
  const {editedBranch} = await import("./core.mjs");
  const root=makeBranch("Root");
  root.messages=[
    {id:"q1",role:"user",content:"First"},
    {id:"a1",role:"assistant",content:"Answer one"},
    {id:"q2",role:"user",content:"Second",files:[{name:"notes"}]},
    {id:"a2",role:"assistant",content:"Answer two"},
    {id:"q3",role:"user",content:"Later"}
  ];
  const edit=editedBranch(root,"q2","Revised","Revised");
  assert.equal(edit.forkBefore,true);
  assert.deepEqual(branchHistory([root,edit],edit.id).map(m=>m.content),["First","Answer one","Revised"]);
  assert.equal(edit.messages[0].files[0].name,"notes");
  assert.equal(root.messages[2].content,"Second");
});
test("search finds owned messages and bookmarks toggle independently", async () => {
  const {searchMessages,toggleBookmark}=await import("./core.mjs");
  const root=makeBranch("Root"); root.messages=[{id:"q",role:"user",content:"Calculus basics"}];
  const results=searchMessages([root],"CALCULUS");
  assert.equal(results.length,1); assert.equal(results[0].containerId,"q");
  const marks=[], entry={branchId:root.id,messageId:"q",excerpt:""};
  assert.equal(toggleBookmark(marks,entry),true);
  assert.equal(toggleBookmark(marks,{...entry,excerpt:"Calculus"}),true);
  assert.equal(toggleBookmark(marks,entry),false); assert.equal(marks.length,1);
});
test("graph can collapse a source subtree", async () => {
  const {layoutGraph}=await import("./graph.mjs");
  const root=makeBranch("Root"); root.messages=[{id:"q",role:"user",content:"Question"}];
  const child=makeBranch("Child",root.id,"q"); child.messages=[{id:"cq",role:"user",content:"Child"}];
  const full=layoutGraph([root,child],root.id);
  assert.equal(full.nodes.length,2); assert.equal(full.nodes[0].childCount,1);
  const collapsed=layoutGraph([root,child],root.id,{collapsed:new Set(["q"])});
  assert.equal(collapsed.nodes.length,1); assert.equal(collapsed.nodes[0].childCount,1);
});
