import {actionButton, setActionIcon, copyWithFeedback} from "./icons.mjs";
import {formattedMessage, copyCode} from "./rich-text.mjs";
import {App} from "@modelcontextprotocol/ext-apps";
import {id, makeBranch, lineage, branchHistory, sampleState, conversationContainers, findContainer,
  studyRoots, rememberBranch, resumeBranch, editedBranch, searchMessages, toggleBookmark} from "./core.mjs";
import {layoutGraph, svgEl, edgePath, NODE_W, NODE_H} from "./graph.mjs";

const $ = key => document.getElementById(key);
const hosted = window.parent !== window && location.protocol !== "file:";
const filePreview = location.protocol === "file:";
if (hosted) document.body.classList.add("embedded");
const pending = new Set(), drafts = new Map(), streams = new Map();
let state, app, ready = false, selectionInfo, graphLayout, graphLayer;
let utilityMode = null, continueFrom = null;
const collapsedNodes = new Set();
let zoom = 1, pan = {x:0,y:0}, drag = null, recording = null, recognition = null;
const storageKey = "branch-study-v2";
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function current() { return state.branches.find(b => b.id === state.active); }
function getDraft(branchId = state.active) {
  if (!drafts.has(branchId)) drafts.set(branchId, {text:"", files:[]});
  return drafts.get(branchId);
}
function save() {
  try {
    if (hosted) window.openai?.setWidgetState?.(state);
    else localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {}
}
function error(message = "") {
  $("error").textContent = message;
  $("error").hidden = !message;
}
function resizeInput() {
  const input = $("input");
  input.style.height = "auto";
  input.style.height = Math.min(180, Math.max(30, input.scrollHeight)) + "px";
}
window.addEventListener("resize", resizeInput);
function titleFrom(text) {
  const s = text.trim().replace(/\s+/g," ");
  return s.length > 40 ? s.slice(0,39) + "…" : s || "New branch";
}
function hideSelection() { $("selectionTools").hidden = true; selectionInfo = null; }
function switchBranch(branchId) {
  continueFrom = null; closeUtility();
  state.active = branchId;
  rememberBranch(state.branches, branchId);
  $("input").value = getDraft().text;
  error(); hideSelection(); save(); render(true);
}
let narrowScreen = $("app").clientWidth <= 680;
let lastLayoutWidth = $("app").clientWidth;
function updateLayout() {
  const width = $("app").clientWidth;
  if (!width || width === lastLayoutWidth) return;
  lastLayoutWidth = width;
  const narrow = width <= 680;
  if (narrow !== narrowScreen) {
    narrowScreen = narrow;
    setSidebar(!narrow);
  }
  requestAnimationFrame(resizeInput);
}
function setSidebar(open) {
  $("app").classList.toggle("sidebar-collapsed", !open);
  $("sidebarToggle").setAttribute("aria-expanded",String(open));
  $("sidebarToggle").setAttribute("aria-label",open ? "Collapse sidebar" : "Expand sidebar");
  requestAnimationFrame(resizeInput);
}
function renderHistory() {
  const list = $("historyList");
  list.replaceChildren();
  const activeRoot = lineage(state.branches,state.active)[0]?.id;
  studyRoots(state.branches).forEach(root => {
    const item = el("button","history-item",root.title || "New chat");
    item.type = "button";
    item.title = root.title || "New chat";
    item.setAttribute("aria-current",String(root.id === activeRoot));
    item.onclick = () => {
      switchBranch(resumeBranch(state.branches,root));
      if (narrowScreen) setSidebar(false);
      $("input").focus();
    };
    list.append(item);
  });
}
$("sidebarToggle").onclick = () => setSidebar($("app").classList.contains("sidebar-collapsed"));
$("history").onclick = () => setSidebar(true);
$("newChat").onclick = () => {
  const active = current();
  if (active.parent || active.messages.length) {
    const branch = makeBranch("New chat");
    branch.updatedAt = Date.now();
    state.branches.push(branch);
    switchBranch(branch.id);
  }
  if (narrowScreen) setSidebar(false);
  $("input").focus();
};
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && narrowScreen) setSidebar(false);
});
if (typeof ResizeObserver !== "undefined") {
  new ResizeObserver(updateLayout).observe($("app"));
} else {
  window.addEventListener("resize", updateLayout);
}
setSidebar(!narrowScreen);
function formatted(text) { return formattedMessage(text); }
document.addEventListener("click", event => {
  const button = event.target.closest?.(".copy-code");
  if (button) copyCode(button);
  const link = event.target.closest?.(".markdown-body a[href]");
  if (link && hosted && window.openai?.openExternal && /^https?:/.test(link.href)) {
    event.preventDefault();
    window.openai.openExternal({href:link.href});
  }
});
function createBranch(parentId, anchor, excerpt) {
  const parent = state.branches.find(b => b.id === parentId);
  const container = parent && findContainer(parent.messages, anchor);
  if (!container) return;
  const branch = makeBranch(titleFrom(excerpt), parentId, container.id, excerpt.slice(0,2000));
  state.branches.push(branch);
  switchBranch(branch.id);
  // Keep the selection attached while the user writes their own question.
  save();
  $("input").focus();
}
function jumpTo(branchId, containerId) {
  if (!state.branches.some(b => b.id === branchId)) return;
  switchBranch(branchId);
  const card = [...$("chat").querySelectorAll(".turn-container")].find(n => n.dataset.containerId === containerId);
  card?.scrollIntoView({block:"nearest"});
}
function renderBreadcrumbs() {
  const nav = $("breadcrumbs"); nav.replaceChildren();
  const path = lineage(state.branches,state.active);
  path.forEach((branch,i) => {
    if (i) nav.append(el("span","", "›"));
    const button = el("button","",branch.title || (i ? "Branch" : "Main"));
    button.type = "button"; button.title = branch.title || "Main";
    if (i === path.length-1) button.setAttribute("aria-current","page");
    button.onclick = () => switchBranch(branch.id);
    nav.append(button);
  });
  nav.scrollLeft = nav.scrollWidth;
}
function bookmarks() { return state.bookmarks ??= []; }
function bookmarkEntry(branchId,containerId,messageId,excerpt = "") {
  const branch = state.branches.find(b => b.id === branchId);
  const message = branch?.messages.find(m => m.id === messageId);
  return {branchId,containerId,messageId,excerpt,title:branch?.title || "Chat",preview:excerpt || message?.content.slice(0,160) || ""};
}
function isBookmarked(entry) {
  return bookmarks().some(b => b.branchId===entry.branchId && b.messageId===entry.messageId && (b.excerpt||"")===(entry.excerpt||""));
}
function changeBookmark(entry) {
  const added = toggleBookmark(bookmarks(),entry); save();
  if (utilityMode === "bookmarks") renderUtility();
  return added;
}
function editQuestion(branch, message, card) {
  if (pending.has(branch.id) || card.querySelector(".edit-question")) return;
  const form = el("form","edit-question"), field = el("textarea");
  field.value = message.content; field.setAttribute("aria-label","Edit question");
  const actions = el("div","edit-actions"), cancel = el("button","","Cancel"), submit = el("button","","Save & regenerate");
  cancel.type="button"; submit.type="submit"; actions.append(cancel,submit); form.append(field,actions);
  const body = card.querySelector(".body"), tools = card.querySelector(".message-actions");
  body.hidden=true; if (tools) tools.hidden=true; card.append(form);
  cancel.onclick = () => {form.remove();body.hidden=false;if(tools) tools.hidden=false;};
  form.onsubmit = e => {
    e.preventDefault();
    const next = editedBranch(branch,message.id,field.value,titleFrom(field.value));
    if (!next) return;
    state.branches.push(next); rememberBranch(state.branches,next.id,true);
    switchBranch(next.id); runAnswer(next,next.messages[0]);
  };
  field.focus(); field.setSelectionRange(field.value.length,field.value.length);
}
function closeUtility() {
  utilityMode = null; $("utilityPanel").hidden = true;
  for (const key of ["searchTool","bookmarkTool","readingTool"]) $(key).setAttribute("aria-expanded","false");
}
function applyReading() {
  const r = state.reading || {}, size = Math.max(11,Math.min(18,Number(r.size) || 13));
  const root = $("app");
  root.style.setProperty("--reading-size",size+"px");
  root.style.setProperty("--reading-code",Math.max(10,size-1)+"px");
  root.style.setProperty("--reading-leading",r.comfortable ? "1.65" : "1.48");
  root.classList.toggle("comfortable",!!r.comfortable);
  root.classList.toggle("wrap-code",!!r.wrap);
}
function openUtility(mode) {
  if (utilityMode === mode) {closeUtility();return;}
  closeUtility(); utilityMode=mode; $("utilityPanel").hidden=false;
  const key = {search:"searchTool",bookmarks:"bookmarkTool",reading:"readingTool"}[mode];
  $(key).setAttribute("aria-expanded","true");
  renderUtility();
}
function renderUtility() {
  if (!utilityMode) return;
  const box = $("utilityContent"); box.replaceChildren();
  $("utilityTitle").textContent = {search:"Search chats",bookmarks:"Bookmarks",reading:"Reading controls"}[utilityMode];
  if (utilityMode === "search") {
    const input = el("input"), results = el("div");
    input.type="search"; input.placeholder="Search questions and answers…"; input.setAttribute("aria-label","Search chats");
    input.value = searchTerm;
    function update() {
      searchTerm=input.value; results.replaceChildren();
      if (!searchTerm.trim()) {results.append(el("p","subtitle","Search across all saved chats."));return;}
      const matches=searchMessages(state.branches,searchTerm);
      if (!matches.length) results.append(el("p","subtitle","No matches found."));
      matches.forEach(match => {
        const button=el("button","utility-result"); button.type="button";
        button.append(el("strong","",match.title),el("span","",match.snippet));
        button.onclick=()=>{jumpTo(match.branchId,match.containerId); if(narrowScreen) setSidebar(false);};
        results.append(button);
      });
      if (matches.length===100) results.append(el("p","subtitle","Showing the first 100 matches."));
    }
    input.oninput=update; box.append(input,results); update(); input.focus();
  } else if (utilityMode === "bookmarks") {
    if (!bookmarks().length) box.append(el("p","subtitle","Bookmark a message or selected passage to find it here."));
    bookmarks().forEach(entry => {
      const row=el("div","bookmark-row"), button=el("button","utility-result"); button.type="button";
      button.append(el("strong","",entry.title),el("span","",entry.preview));
      button.onclick=()=>{jumpTo(entry.branchId,entry.containerId);if(narrowScreen) setSidebar(false);};
      const remove=el("button","small","Remove"); remove.type="button";
      remove.onclick=()=>{changeBookmark(entry);}; row.append(button,remove);box.append(row);
    });
  } else {
    const r=state.reading ??= {};
    const sizeRow=el("label","reading-row"), label=el("span","","Text size "+(r.size || 13)+"px");
    const range=el("input"); range.type="range";range.min="11";range.max="18";range.step="1";range.value=r.size || 13;
    range.oninput=()=>{r.size=Number(range.value);label.textContent="Text size "+r.size+"px";applyReading();save();};
    sizeRow.append(label,range); box.append(sizeRow);
    for (const [key,labelText] of [["comfortable","Comfortable spacing"],["wrap","Wrap code lines"]]) {
      const row=el("label","reading-row"), check=el("input"); check.type="checkbox";check.checked=!!r[key];
      check.onchange=()=>{r[key]=check.checked;applyReading();save();}; row.append(el("span","",labelText),check);box.append(row);
    }
    const reset=el("button","small","Reset defaults"); reset.type="button";
    reset.onclick=()=>{state.reading={};applyReading();save();renderUtility();};box.append(reset);
  }
}
let searchTerm = "";
$("searchTool").onclick=()=>openUtility("search");
$("bookmarkTool").onclick=()=>openUtility("bookmarks");
$("readingTool").onclick=()=>openUtility("reading");
$("closeUtility").onclick=closeUtility;
document.addEventListener("keydown",e=>{if(e.key==="Escape" && utilityMode) closeUtility();});
function renderChat(scroll) {
  const chat = $("chat"), branch = current();
  chat.replaceChildren();
  conversationContainers(branch.messages).forEach(container => {
    const group = el("section","turn-container");
    group.setAttribute("aria-label","Question and answer");
    group.dataset.containerId = container.id;
    container.messages.forEach(m => {
    const card = el("article","message " + m.role);
    card.setAttribute("aria-label", m.role === "user" ? "Your message" : "GPT response");
    const body = m.role === "assistant" ? formatted(m.content) : el("div","body",m.content);
    body.dataset.containerId = container.id; body.dataset.branchId = branch.id; body.dataset.messageId = m.id;
    if (m === branch.messages[0] && branch.parent && branch.excerpt)
      card.append(el("div","quote",branch.excerpt));
    card.append(body);
    if (m.files?.length) {
      const files = el("div","files");
      m.files.forEach(f => files.append(el("span","file",f.name)));
      card.append(files);
    }
    if (m.failed) {
      const notice = el("div","error",m.failed);
      if (m === branch.messages.at(-1) && !pending.has(branch.id)) {
        const retry = el("button","small","Retry");
        retry.type = "button"; retry.onclick = () => runAnswer(branch,m);
        notice.append(document.createTextNode(" "),retry);
      }
      card.append(notice);
    }
    const tools = el("div","message-actions");
    const entry = bookmarkEntry(branch.id,container.id,m.id);
    const mark = actionButton("bookmark",isBookmarked(entry) ? "Remove bookmark" : "Bookmark");
    mark.setAttribute("aria-pressed",String(isBookmarked(entry)));
    mark.onclick = () => {
      const added = changeBookmark(entry);
      mark.setAttribute("aria-pressed",String(added));
      setActionIcon(mark,"bookmark",added ? "Remove bookmark" : "Bookmark");
    };
    if (m.role === "user") {
      const edit = actionButton("edit","Edit question"); edit.disabled=pending.has(branch.id);
      edit.onclick = () => editQuestion(branch,m,card); tools.append(edit);
    } else {
      const question = container.messages.find(x => x.role === "user");
      if (question) {
        const regenerate = actionButton("regenerate","Regenerate answer"); regenerate.disabled=pending.has(branch.id);
        regenerate.onclick = () => {
          const next = editedBranch(branch,question.id,question.content,titleFrom(question.content));
          if (!next) return;
          state.branches.push(next); rememberBranch(state.branches,next.id,true);
          switchBranch(next.id); runAnswer(next,next.messages[0]);
        };
        tools.append(regenerate);
      }
    }
    const copy = actionButton("copy","Copy message");
    copy.onclick = () => copyWithFeedback(copy,m.content,"Copy message");
    tools.append(copy,mark); card.append(tools);
    group.append(card);
    });
    chat.append(group);
  });
  if (!branch.messages.length && !branch.excerpt)
    chat.append(el("p","subtitle","Ask a question or attach a file to start studying."));
  if (pending.has(branch.id)) {
    const output = el("div","stream-output");
    output.id = "streamOutput";
    const text = streams.get(branch.id) || "";
    output.append(text ? formatted(text) : el("span","subtitle","Thinking…"));
    (chat.lastElementChild?.classList.contains("turn-container") ? chat.lastElementChild : chat).append(output);
  }
  if (scroll) chat.scrollTop = chat.scrollHeight;
}
function renderFiles() {
  const box = $("files"); box.replaceChildren();
  getDraft().files.forEach((file,i) => {
    const chip = el("button","file",file.name + " ×"); chip.type = "button";
    chip.title = "Remove attachment";
    chip.onclick = () => { getDraft().files.splice(i,1); renderFiles(); };
    box.append(chip);
  });
}
function render(scroll = false) {
  renderChat(scroll); renderFiles(); renderMini(); renderHistory(); renderBreadcrumbs(); resizeInput();
  $("send").disabled = pending.has(state.active);
  const branch = current();
  $("input").placeholder = branch.parent && !branch.messages.length ? "Ask your question about this passage…" : "Ask a question…";
  $("excerpt").hidden = !(continueFrom || (branch.excerpt && !branch.messages.length));
  $("excerpt").replaceChildren();
  if (continueFrom) {
    $("excerpt").append(document.createTextNode("Continuing from the selected card. "));
    const cancel = el("button","small","Cancel"); cancel.type="button";
    cancel.onclick = () => {continueFrom=null; render(false);}; $("excerpt").append(cancel);
  } else $("excerpt").textContent = branch.excerpt;
}
function renderMini() {
  graphLayout = layoutGraph(state.branches,state.active);
  const mini = $("mini"); mini.replaceChildren();
  const {nodes,edges,width,height} = graphLayout;
  const scale = Math.min(112/width,36/height);
  const g = svgEl("g",{transform:"translate(" + ((126-width*scale)/2) + " " + ((44-height*scale)/2) + ") scale(" + scale + ")"});
  edges.forEach(e => g.append(svgEl("path",{d:"M "+(e.from.x+NODE_W/2)+" "+(e.from.y+NODE_H/2)+" L "+(e.to.x+NODE_W/2)+" "+(e.to.y+NODE_H/2),fill:"none",stroke:"#999","stroke-width":8})));
  nodes.forEach(n => g.append(svgEl("circle",{cx:n.x+NODE_W/2,cy:n.y+NODE_H/2,r:22,fill:n.branchId===state.active?"#171717":"#fff",stroke:"#555","stroke-width":8})));
  mini.append(g);
}
function drawGraph() {
  graphLayout = layoutGraph(state.branches,state.active,{collapsed:collapsedNodes});
  const graph = $("graph"); graph.replaceChildren();
  graphLayer = svgEl("g"); graph.append(graphLayer);
  graphLayout.edges.forEach(e => graphLayer.append(svgEl("path",{d:edgePath(e.from,e.to),fill:"none",stroke:"#888","stroke-width":2})));
  const activeId=graphLayout.nodes.filter(n=>n.branchId===state.active).at(-1)?.id;
  graphLayout.nodes.forEach(n => {
    const active = n.id === activeId;
    const g = svgEl("g",{class:"node",transform:"translate("+n.x+" "+n.y+")",tabindex:0,role:"button","aria-label":"Open conversation: "+n.title});
    g.append(svgEl("rect",{width:NODE_W,height:NODE_H,rx:8,fill:"#fff",stroke:active?"#171717":"#aaa","stroke-width":active?3:1.5}));
    g.append(svgEl("rect",{x:4,y:4,width:NODE_W-8,height:22,rx:5,fill:"#171717"}));
    function short(text) {
      const clean = text.replace(/\s+/g," ").trim();
      return clean.length > 22 ? clean.slice(0,21)+"…" : clean;
    }
    const question = svgEl("text",{x:10,y:19,fill:"#fff","font-size":11});
    question.textContent = short(n.title);
    const answer = svgEl("text",{x:10,y:42,fill:"#444","font-size":11});
    answer.textContent = short(n.answer || "Awaiting answer");
    g.append(question,answer);
    const choose = () => {
      closeGraph(); jumpTo(n.branchId,n.id);
      const branch=state.branches.find(b=>b.id===n.branchId);
      const containers=conversationContainers(branch.messages);
      if (containers.length && containers.at(-1).id !== n.id) {
        continueFrom={branchId:n.branchId,containerId:n.id}; render(false);
        const card=[...$("chat").querySelectorAll(".turn-container")].find(c=>c.dataset.containerId===n.id);
        card?.scrollIntoView({block:"nearest"});
      }
      $("input").focus({preventScroll:true});
    };
    g.onpointerdown = e => e.stopPropagation();
    g.onclick = choose;
    g.onkeydown = e => {if(e.key==="Enter" || e.key===" ") {e.preventDefault();choose();}};
    if (n.childCount) {
      const toggle=svgEl("g",{class:"node-toggle",transform:"translate("+(NODE_W-19)+" 28)",role:"button",tabindex:0,"aria-label":(collapsedNodes.has(n.id)?"Expand":"Collapse")+" subtree"});
      toggle.append(svgEl("rect",{width:15,height:18,rx:4,fill:"#eee"}));
      const label=svgEl("text",{x:7.5,y:13,"text-anchor":"middle","font-size":12,fill:"#222"});
      label.textContent=collapsedNodes.has(n.id)?"+":"−"; toggle.append(label);
      const flip=e=>{e.stopPropagation(); if(collapsedNodes.has(n.id)) collapsedNodes.delete(n.id); else collapsedNodes.add(n.id); drawGraph();fitGraph();};
      toggle.onpointerdown=e=>e.stopPropagation(); toggle.onclick=flip;
      toggle.onkeydown=e=>{if(e.key==="Enter" || e.key===" "){e.preventDefault();flip(e);}};
      g.append(toggle);
    }
    graphLayer.append(g);
  });
  applyTransform();
}
function applyTransform() {
  graphLayer?.setAttribute("transform","translate("+pan.x+" "+pan.y+") scale("+zoom+")");
  $("zoomLabel").textContent = zoom < .01 ? "<1%" : Math.round(zoom*100)+"%";
}
function fitGraph() {
  const w = $("canvas").clientWidth, h = $("canvas").clientHeight;
  zoom = Math.max(.001, Math.min(.9,(w-40)/graphLayout.width,(h-40)/graphLayout.height));
  pan = {x:(w-graphLayout.width*zoom)/2,y:(h-graphLayout.height*zoom)/2};
  applyTransform();
}
function changeZoom(factor,x,y) {
  const old = zoom; zoom = Math.max(.001,Math.min(4,zoom*factor));
  pan.x = x-(x-pan.x)*zoom/old; pan.y = y-(y-pan.y)*zoom/old;
  applyTransform();
}
function centerZoom(factor) { changeZoom(factor,$("canvas").clientWidth/2,$("canvas").clientHeight/2); }
function closeGraph() { $("overlay").hidden = true; $("openGraph").focus(); }
$("openGraph").onclick = () => {
  closeUtility(); $("overlay").hidden = false;
  for (const branch of lineage(state.branches,state.active).slice(1)) {
    const parent=state.branches.find(b=>b.id===branch.parent);
    const container=parent && findContainer(parent.messages,branch.anchor);
    if(container) collapsedNodes.delete(container.id);
  }
  drawGraph(); fitGraph(); $("closeGraph").focus();
};
$("closeGraph").onclick = closeGraph;
$("plus").onclick = () => centerZoom(1.25);
$("minus").onclick = () => centerZoom(.8);
$("fit").onclick = fitGraph;
$("activeNode").onclick = () => {
  const node=graphLayout.nodes.filter(n=>n.branchId===state.active).at(-1);
  if (!node) return;
  zoom=Math.min(1.5,Math.max(.5,zoom));
  pan={x:$("canvas").clientWidth/2-(node.x+NODE_W/2)*zoom,y:$("canvas").clientHeight/2-(node.y+NODE_H/2)*zoom};
  applyTransform();
};
$("recentNode").onclick = () => {
  const root=lineage(state.branches,state.active)[0];
  const candidates=state.branches.filter(b=>lineage(state.branches,b.id)[0]?.id===root?.id);
  const recent=candidates.reduce((best,b)=>
    (b.lastActivityAt || b.updatedAt || 0) >= (best?.lastActivityAt || best?.updatedAt || 0) ? b : best,null);
  if (!recent) return;
  collapsedNodes.clear(); drawGraph();
  const node=graphLayout.nodes.filter(n=>n.branchId===recent.id).at(-1);
  if (!node) return;
  zoom=Math.min(1.5,Math.max(.5,zoom));
  pan={x:$("canvas").clientWidth/2-(node.x+NODE_W/2)*zoom,y:$("canvas").clientHeight/2-(node.y+NODE_H/2)*zoom};
  applyTransform();
};
$("overlay").onclick = e => { if(e.target === $("overlay")) closeGraph(); };
$("graph").addEventListener("wheel", e => {
  e.preventDefault(); const r = $("graph").getBoundingClientRect();
  changeZoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top);
},{passive:false});
$("graph").onpointerdown = e => {
  drag = {x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};
  $("graph").setPointerCapture(e.pointerId);
};
$("graph").onpointermove = e => {
  if (!drag) return;
  pan = {x:drag.px+e.clientX-drag.x,y:drag.py+e.clientY-drag.y}; applyTransform();
};
$("graph").onpointerup = $("graph").onpointercancel = () => {drag=null;};
document.addEventListener("keydown",e => {if(e.key==="Escape" && !$("overlay").hidden) closeGraph();});

document.addEventListener("selectionchange",() => {
  const selection = window.getSelection();
  const body = selection?.anchorNode?.parentElement?.closest(".body");
  if (!selection || selection.isCollapsed || !body || !body.contains(selection.focusNode)) {hideSelection();return;}
  const text = selection.toString().trim().slice(0,2000);
  if (!text) {hideSelection();return;}
  const branch = state?.branches.find(b => b.id === body.dataset.branchId);
  const container = branch && findContainer(branch.messages, body.dataset.containerId);
  if (!container || (pending.has(branch.id) && container.messages.includes(branch.messages.at(-1)))) {
    hideSelection(); return;
  }
  selectionInfo = {parent:branch.id,anchor:container.id,text};
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  const button = $("selectionTools"); button.hidden = false;
  button.style.left = Math.max(4,Math.min(rect.left,window.innerWidth-180))+"px";
  button.style.top = Math.max(4,rect.top-36)+"px";
});
$("selectionTools").onmousedown = e => e.preventDefault();
$("selection").onclick = () => {
  const info = selectionInfo;
  if(info) createBranch(info.parent,info.anchor,info.text);
  window.getSelection()?.removeAllRanges(); hideSelection();
};

setActionIcon($("selectionBookmark"),"bookmark","Bookmark selected text");
$("selectionBookmark").onclick = () => {
  const info=selectionInfo;
  if (info) {
    const branch=state.branches.find(b=>b.id===info.parent);
    const container=findContainer(branch.messages,info.anchor);
    const body=window.getSelection()?.anchorNode?.parentElement?.closest(".body");
    const messageId=body?.dataset.messageId || container?.messages[0]?.id;
    if (messageId) changeBookmark(bookmarkEntry(info.parent,info.anchor,messageId,info.text));
  }
  window.getSelection()?.removeAllRanges(); hideSelection();
};

async function callTool(name,args) {
  if (!app || !ready) throw new Error("ChatGPT connection is not ready.");
  const result = await app.callServerTool({name,arguments:args});
  if (result.isError) throw new Error(result.content?.find(c=>c.type==="text")?.text || "Request failed.");
  if (!result.structuredContent) throw new Error("The server returned no data.");
  return result.structuredContent;
}
async function localRequest(path,body) {
  const response = await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}
function limitFiles(history) {
  let budget = 2*1024*1024;
  return history.slice(-120).reverse().map(m => {
    const copy = {...m};
    if (copy.files?.length) {
      const kept = [];
      for (const f of copy.files) {
        if (f.data.length <= budget) {kept.push(f);budget-=f.data.length;}
        else copy.content += "\n[Earlier attachment unavailable: " + f.name + "]";
      }
      if (kept.length) copy.files = kept; else delete copy.files;
    }
    return copy;
  }).reverse();
}
let streamFrame = 0;
function updateStream(branchId, text) {
  streams.set(branchId,text);
  if (state.active !== branchId) return;
  if (streamFrame) return;
  streamFrame = requestAnimationFrame(() => {
    streamFrame = 0;
    const output = $("streamOutput"), chat = $("chat");
    const current = streams.get(state.active);
    if (!output || current === undefined) return;
    const nearBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
    output.replaceChildren(current ? formatted(current) : el("span","subtitle","Thinking…"));
    if (nearBottom) chat.scrollTop = chat.scrollHeight;
  });
}
async function localStream(messages, onText) {
  const response = await fetch("/api/answer/stream", {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({messages})
  });
  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error || "Could not start the response.");
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = "", text = "", done = false;
  while (true) {
    const chunk = await reader.read();
    buffer += decoder.decode(chunk.value || new Uint8Array(), {stream:!chunk.done});
    const lines = buffer.split("\n"); buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line);
      if (event.error) throw new Error(event.error);
      if (event.delta) { text += event.delta; onText(text); }
      if (event.done) done = true;
    }
    if (chunk.done) break;
  }
  if (!done || !text) throw new Error("The response was interrupted. Please retry.");
  return text;
}
async function hostedStream(messages, onText) {
  const started = await callTool("start_answer_stream", {messages});
  let result = started;
  while (result.status === "running") {
    await new Promise(resolve => setTimeout(resolve,400));
    result = await callTool("poll_answer_stream", {job_id:started.job_id});
    onText(result.text || "");
  }
  if (result.status === "error") throw new Error(result.error || "The response failed.");
  if (!result.text) throw new Error("The model returned no text.");
  return result.text;
}
async function runAnswer(branch,message) {
  if (pending.has(branch.id)) return;
  delete message.failed;
  pending.add(branch.id); streams.set(branch.id,""); error(); render(state.active===branch.id);
  try {
    let answer;
    if (filePreview) {
      answer = "This is the offline interface preview. Start the server and open http://127.0.0.1:3000 to generate AI answers.";
    } else {
      const messages = limitFiles(branchHistory(state.branches,branch.id));
      const onText = text => updateStream(branch.id,text);
      answer = hosted ? await hostedStream(messages,onText) : await localStream(messages,onText);
    }
    branch.messages.push({id:id(),role:"assistant",content:answer});
  } catch (exc) {
    message.failed = exc.message || "Could not get an answer.";
  } finally {
    pending.delete(branch.id); streams.delete(branch.id); save(); render(state.active===branch.id);
  }
}
$("form").onsubmit = e => {
  e.preventDefault();
  let branch = current(); const d = getDraft(), text = $("input").value.trim();
  if ((!text && !d.files.length) || pending.has(branch.id)) return;
  if (continueFrom && continueFrom.branchId === branch.id) {
    drafts.set(branch.id,{text:"",files:[]});
    const next=makeBranch(titleFrom(text || "New question"),branch.id,continueFrom.containerId);
    state.branches.push(next); state.active=next.id; branch=next; continueFrom=null;
  }
  const message = {id:id(),role:"user",content:text || "Please explain the attached files.",files:[...d.files]};
  branch.messages.push(message);
  if (!branch.parent && branch.messages.length===1) branch.title = titleFrom(message.content);
  rememberBranch(state.branches, branch.id, true);
  save();
  drafts.set(branch.id,{text:"",files:[]});
  $("input").value = ""; hideSelection();
  runAnswer(branch,message);
};
$("input").oninput = () => {getDraft().text = $("input").value; resizeInput();};
$("input").onkeydown = e => {
  if(e.key==="Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault(); $("form").requestSubmit();
  }
};
const mimeByExt = {pdf:"application/pdf",txt:"text/plain",md:"text/markdown",csv:"text/csv",
  json:"application/json",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",
  png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp"};
function asDataURL(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject; reader.readAsDataURL(blob);
  });
}
$("attach").onclick = () => $("fileInput").click();
$("fileInput").onchange = async e => {
  const branchId = state.active, draft = getDraft(branchId);
  const selected = [...e.target.files]; e.target.value = "";
  error();
  for (const file of selected) {
    const mime = mimeByExt[file.name.split(".").at(-1).toLowerCase()];
    if (!mime) {error("This file type is not supported."); continue;}
    if (draft.files.length >= 4 || file.size + draft.files.reduce((s,f)=>s+Math.floor(f.data.length*3/4),0) > 1400000) {
      error("Attach up to four files, totaling 1.4 MB per message."); continue;
    }
    try {
      draft.files.push({name:file.name.slice(0,200),mime,data:await asDataURL(file)});
    } catch {error("Could not read the file.");}
  }
  if (state.active===branchId) renderFiles();
};
function setMic(active) {
  $("mic").setAttribute("aria-pressed",String(active));
  $("mic").title = active ? "Stop dictation" : "Dictate a question";
  $("mic").style.background = active ? "#171717" : "#fff";
  $("mic").style.color = active ? "#fff" : "#171717";
}
function addTranscript(branchId,text) {
  const d = getDraft(branchId);
  d.text = (d.text + " " + text).trim();
  if (state.active===branchId) { $("input").value=d.text; resizeInput(); $("input").focus(); }
}
$("mic").onclick = async () => {
  if (recognition) {recognition.stop(); return;}
  if (recording) {recording.stop(); return;}
  const branchId = state.active;
  error();
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (Speech) {
    try {
      const rec = new Speech(); recognition = rec;
      rec.lang = document.documentElement.lang || "en"; rec.interimResults = false;
      rec.onresult = e => {
        let text = "";
        for(let i=e.resultIndex;i<e.results.length;i++) if(e.results[i].isFinal) text += e.results[i][0].transcript + " ";
        if(text.trim()) addTranscript(branchId,text);
      };
      rec.onerror = e => error("Microphone dictation failed (" + e.error + "). Check microphone availability.");
      rec.onend = () => {recognition=null;setMic(false);};
      rec.start(); setMic(true); return;
    } catch {recognition=null;}
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    error("Microphone input is unavailable in this browser or embedded view."); return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    const mime = ["audio/webm","audio/mp4","audio/ogg"].find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) {stream.getTracks().forEach(t=>t.stop());error("No supported recording format.");return;}
    const recorder = new MediaRecorder(stream,{mimeType:mime}), chunks = [];
    recording = recorder;
    recorder.ondataavailable = e => {if(e.data.size) chunks.push(e.data);};
    recorder.onstop = async () => {
      stream.getTracks().forEach(t=>t.stop()); recording=null; setMic(false);
      try {
        const blob = new Blob(chunks,{type:mime});
        if (blob.size > 2000000) throw new Error("Recording too long. Try a shorter one.");
        const data = await asDataURL(blob);
        const result = hosted ? await callTool("transcribe_audio",{data,mime}) :
          await localRequest("/api/transcribe",{data,mime});
        addTranscript(branchId,result.text);
      } catch(exc) {error(exc.message || "Transcription failed.");}
    };
    recorder.start(); setMic(true);
  } catch {error("Microphone access is unavailable. Check browser permissions.");}
};
function initialize(payload = {}) {
  if (state) return;
  let saved;
  try {saved = hosted ? window.openai?.widgetState : JSON.parse(localStorage.getItem(storageKey)||"null");} catch {}
  if (saved?.version===1 && Array.isArray(saved.branches) && saved.branches.some(b=>b.id===saved.active)) state=saved;
  else if (payload.topic || payload.context?.length) {
    const branch = makeBranch(titleFrom(payload.topic || "Study"));
    branch.messages = (payload.context || []).filter(m=>["user","assistant"].includes(m.role) && typeof m.content==="string")
      .map(m=>({id:id(),role:m.role,content:m.content,files:m.files || []}));
    state={version:1,branches:[branch],active:branch.id};
    if(branch.messages.at(-1)?.role==="user") getDraft(branch.id).text=branch.messages.pop().content;
    else if(payload.topic) getDraft(branch.id).text=payload.topic;
  } else state=sampleState();
  state.branches.forEach(branch => {
    const last = branch.messages.at(-1);
    if (last?.role === "user" && !last.failed) last.failed = "Response interrupted. Retry to continue.";
  });
  rememberBranch(state.branches,state.active);
  $("input").value=getDraft().text;
  $("status").textContent = filePreview ? "Offline interface preview" : "Study chat";
  applyReading(); render(true); save();
}
if (hosted) {
  app = new App({name:"Branch Study",version:"2.0.0"});
  app.ontoolresult = result => initialize(result.structuredContent || {});
  app.connect().then(() => {
    ready=true;
    if(window.openai?.toolOutput) initialize(window.openai.toolOutput);
    setTimeout(()=>initialize(),1500);
  }).catch(()=>{initialize();error("Could not connect to ChatGPT. Reopen the study widget.");});
} else initialize();
