import {App} from "@modelcontextprotocol/ext-apps";
import MarkdownIt from "markdown-it";
import {emptyState,pathFor,addQuestion,recordAnswer,discardPending,deliverRequest} from "../src/state.mjs";

const $=id=>document.getElementById(id);
const md=new MarkdownIt({html:false,linkify:true});
const app=new App({name:"Branch Study",version:"0.1.0"},{});
let state=emptyState(),ready=false,received=false,excerpt="",zoom=1,graphSize=[1,1],persistQueue=Promise.resolve();
function status(text){$("status").textContent=text;}
function persist(){
  if (!ready) return;
  const snapshot=structuredClone({version:1,state});
  if (app.getHostCapabilities()?.viewState && !app.getHostCapabilities().viewState.readOnly) {
    persistQueue=persistQueue.then(()=>app.setViewState(snapshot,{timeout:5000})).catch(()=>status("The host could not save this view state."));
  } else if (window.openai?.setWidgetState) {
    window.openai.setWidgetState(snapshot);
  }
}
function validState(s){
  try {
    if (s?.version!==1 || !Array.isArray(s.nodes) || s.nodes.length>100) return false;
    if (new Set(s.nodes.map(n=>n.id)).size!==s.nodes.length) return false;
    for (const n of s.nodes) {if(typeof n.question!=="string" || typeof n.answer!=="string") return false;pathFor(s,n.id);}
    if (s.active) pathFor(s,s.active);
    return true;
  } catch {return false;}
}
function acceptResult(result){
  const data=result?.structuredContent;
  if (!validState(data?.state)) return;
  state=data.state; received=true;
  if(data.topic) $("question").value=data.topic.slice(0,12000);
  excerpt=""; render();
  if (ready) {persist();status("Study graph loaded from the tool result.");}
}
app.ontoolresult=acceptResult;
function button(label,action){
  const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=action;return b;
}
function select(id){
  state={...state,active:id};excerpt="";persist();render();
}
function render(){
  const path=pathFor(state,state.active), current=path.at(-1);
  $("path").replaceChildren(button("Root",()=>select(null)));
  for (const n of path) $("path").append(button(n.question.slice(0,35),()=>select(n.id)));
  const messages=$("messages");messages.replaceChildren();
  if(!path.length) messages.textContent="Start a study question or choose a branch in the graph.";
  for(const n of path){
    const turn=document.createElement("article");turn.className="turn";
    const q=document.createElement("div");q.className="question";q.textContent=n.question;turn.append(q);
    if(n.excerpt){const quote=document.createElement("blockquote");quote.textContent=n.excerpt;turn.append(quote);}
    const a=document.createElement("div");a.className="answer";
    if(n.answer) a.innerHTML=md.render(n.answer); else a.textContent="Awaiting answer";
    turn.append(a);
    if(n.answer){
      const actions=document.createElement("div");actions.className="actions";
      actions.append(button("Branch here",()=>{
        const selection=window.getSelection(), selected=selection && a.contains(selection.anchorNode) && a.contains(selection.focusNode) ? selection.toString().trim() : "";
        select(n.id);excerpt=selected.slice(0,2000);render();$("question").focus();
      }));turn.append(actions);
    }
    messages.append(turn);
  }
  messages.scrollTop=messages.scrollHeight;
  $("manual").hidden=!(current && !current.answer);
  $("send").disabled=!ready || !!(current && !current.answer);
  $("excerpt").hidden=!excerpt;$("excerpt").textContent=excerpt;
}
async function sendPending(){
  const automatic=$("auto").checked;
  $("send").disabled=true;$("retry").disabled=true;
  try{
    await deliverRequest(app,state,automatic);
    status("Request handed to ChatGPT. Check the host chat. If no saved graph appears, paste the answer below.");
  }catch(e){
    status("The host could not confirm delivery. Check the chat before sending again. "+(e.message||""));
  }finally{$("retry").disabled=false;render();}
}
$("compose").onsubmit=async e=>{
  e.preventDefault();
  try{
    state=addQuestion(state,$("question").value,excerpt);$("question").value="";excerpt="";
    persist();render();await sendPending();
  }catch(err){status(err.message);}
};
$("newRoot").onclick=()=>{select(null);$("question").focus();};
$("save").onclick=()=>{
  try{state=recordAnswer(state,state.active,$("answer").value);$("answer").value="";persist();render();status("Answer saved to this graph.");}
  catch(e){status(e.message);}
};
$("discard").onclick=()=>{state=discardPending(state,state.active);$("answer").value="";persist();render();status("Pending question discarded.");};
$("retry").onclick=()=>sendPending();

const ns="http://www.w3.org/2000/svg";
function svg(tag,attrs={}){const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;}
function drawGraph(){
  const positions=new Map(),depthCounts=new Map();
  for(const n of state.nodes){
    const depth=pathFor(state,n.id).length-1, row=depthCounts.get(depth)||0;
    depthCounts.set(depth,row+1);positions.set(n.id,{x:12+depth*170,y:12+row*62});
  }
  const width=Math.max(200,...[...positions.values()].map(p=>p.x+160)),height=Math.max(100,...[...positions.values()].map(p=>p.y+55));
  graphSize=[width,height];
  const root=svg("svg",{viewBox:"0 0 "+width+" "+height,width:width*zoom,height:height*zoom});
  for(const n of state.nodes){
    const p=positions.get(n.id), parent=positions.get(n.parentId);
    if(parent) root.append(svg("path",{d:"M"+(parent.x+148)+" "+(parent.y+23)+" L"+p.x+" "+(p.y+23),stroke:"#999",fill:"none"}));
  }
  for(const n of state.nodes){
    const p=positions.get(n.id),g=svg("g",{transform:"translate("+p.x+" "+p.y+")",role:"button",tabindex:"0","aria-label":n.question});
    g.append(svg("rect",{width:148,height:46,rx:7,fill:n.id===state.active?"#222":"#fff",stroke:"#888"}));
    const t=svg("text",{x:7,y:27,fill:n.id===state.active?"#fff":"#222","font-size":11});
    t.textContent=n.question.length>23?n.question.slice(0,22)+"…":n.question;g.append(t);
    const choose=()=>{select(n.id);closeGraph();};
    g.onclick=choose;g.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose();}};
    root.append(g);
  }
  $("canvas").replaceChildren(root);
}
function closeGraph(){$("overlay").hidden=true;$("graph").focus();}
$("graph").onclick=()=>{$("overlay").hidden=false;zoom=1;drawGraph();$("close").focus();};
$("close").onclick=closeGraph;
$("minus").onclick=()=>{zoom=Math.max(.1,zoom/1.3);drawGraph();};
$("plus").onclick=()=>{zoom=Math.min(3,zoom*1.3);drawGraph();};
$("fit").onclick=()=>{zoom=Math.min(1,$("canvas").clientWidth/graphSize[0],$("canvas").clientHeight/graphSize[1]);drawGraph();};
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("overlay").hidden)closeGraph();});

render();
async function connect(){
try{
  await app.connect();
  ready=true;
  const saved=app.getHostContext()?.viewState || window.openai?.widgetState;
  if(saved?.version===1 && validState(saved.state)){state=saved.state;render();}
  else if(received) persist();
  status("Connected. Ask a question to test the branch workflow.");
}catch(e){status("Could not connect to the MCP Apps host. Open this widget from ChatGPT.");}
render();
}
connect();
