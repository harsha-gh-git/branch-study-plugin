export const emptyState = () => ({version:1,active:null,nodes:[]});

export function pathFor(state, id) {
  const byId=new Map(state.nodes.map(n=>[n.id,n])), path=[], seen=new Set();
  while (id) {
    if (seen.has(id)) throw new Error("The branch contains a cycle.");
    seen.add(id);
    const node=byId.get(id);
    if (!node) throw new Error("A branch ancestor is missing.");
    path.unshift(node); id=node.parentId;
  }
  return path;
}
export function addQuestion(state, question, excerpt="", makeId=()=>crypto.randomUUID()) {
  question=question.trim();
  if (!question || question.length>12000 || state.nodes.length>=100) throw new Error("Enter a question within the study limit.");
  const parent=state.nodes.find(n=>n.id===state.active);
  if (parent && !parent.answer) throw new Error("Save or discard the pending answer first.");
  const node={id:makeId(),parentId:parent?.id || null,question,answer:"",excerpt:excerpt.slice(0,2000)};
  return {...state,active:node.id,nodes:[...state.nodes,node]};
}
export function recordAnswer(state, branchId, answer) {
  if (!answer.trim()) throw new Error("An answer is required.");
  pathFor(state,branchId);
  const node=state.nodes.find(n=>n.id===branchId);
  if (!node || node.answer) throw new Error("The pending branch was not found.");
  return {...state,active:branchId,nodes:state.nodes.map(n=>n.id===branchId ? {...n,answer:answer.trim()} : n)};
}
export function discardPending(state, branchId) {
  const node=state.nodes.find(n=>n.id===branchId);
  if (!node || node.answer || state.nodes.some(n=>n.parentId===branchId)) return state;
  return {...state,active:node.parentId,nodes:state.nodes.filter(n=>n.id!==branchId)};
}
export function makeRequest(state, automatic) {
  const path=pathFor(state,state.active);
  const current=path.at(-1);
  if (!current || current.answer) throw new Error("Select a pending question.");
  const context={branchId:current.id,ancestors:path.slice(0,-1).map(n=>({
    question:n.question,answer:n.answer,excerpt:n.excerpt
  })),question:current.question,excerpt:current.excerpt};
  if (automatic) context.snapshot=state;
  const serialized=JSON.stringify(context);
  if (serialized.length>60000) throw new Error("This context is too large for the prototype. Turn off experimental saving or start a shorter branch.");
  return {
    context:serialized,
    prompt:automatic
      ? "Branch Study question: "+current.question+"\nUse the selected branch ancestors. Then call save_study_answer with the supplied snapshot, branchId, and your complete answer. Show the answer in chat as well."
      : "Branch Study question: "+current.question+"\nUse the selected branch ancestors."
  };
}

export async function deliverRequest(host,state,automatic) {
  const request=makeRequest(state,automatic);
  const context=await host.updateModelContext({
    content:[{type:"text",text:"Branch Study context for the next question:\n"+request.context}]
  },{timeout:10000});
  if(context?.isError) throw new Error("The host declined the context.");
  const sent=await host.sendMessage({role:"user",content:[{type:"text",text:request.prompt}]},{timeout:15000});
  if(sent?.isError) throw new Error("The host declined the message.");
}
