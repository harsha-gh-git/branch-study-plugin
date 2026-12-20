export function id() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
export function makeBranch(title, parent = null, anchor = null, excerpt = "") {
  return { id: id(), title, parent, anchor, excerpt, messages: [] };
}
export function lineage(branches, branchId) {
  const byId = new Map(branches.map(b => [b.id, b]));
  const path = [], seen = new Set();
  let current = byId.get(branchId);
  while (current && !seen.has(current.id)) {
    path.unshift(current);
    seen.add(current.id);
    current = byId.get(current.parent);
  }
  return path;
}
export function studyRoots(branches) {
  return branches.filter(b => !b.parent).sort((a,b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
export function rememberBranch(branches, branchId, touched = false) {
  const root = lineage(branches, branchId)[0];
  if (!root) return;
  root.lastBranchId = branchId;
  if (touched) {
    const now = Date.now();
    root.updatedAt = now;
    const branch = branches.find(b => b.id === branchId);
    if (branch) branch.lastActivityAt = now;
  }
}
export function resumeBranch(branches, root) {
  const candidate = root.lastBranchId;
  return candidate && lineage(branches, candidate)[0]?.id === root.id ? candidate : root.id;
}
// A question and the replies that follow it form one conversation card.
export function conversationContainers(messages) {
  const containers = [];
  for (const message of messages) {
    let container = containers.at(-1);
    if (!container || message.role === "user") {
      container = {id: message.id, messages: []};
      containers.push(container);
    }
    container.messages.push(message);
  }
  return containers;
}
export function findContainer(messages, anchor) {
  return conversationContainers(messages).find(c => c.messages.some(m => m.id === anchor));
}
// Each ancestor stops after the entire card that created the next branch.
export function branchHistory(branches, branchId) {
  const path = lineage(branches, branchId), result = [];
  path.forEach((branch, index) => {
    const next = path[index + 1];
    let messages = branch.messages;
    if (next) {
      const container = findContainer(messages, next.anchor);
      const lastId = container?.messages.at(-1)?.id;
      const anchorIndex = messages.findIndex(m => m.id === (next.forkBefore ? container?.id : lastId));
      messages = anchorIndex < 0 ? [] : messages.slice(0, anchorIndex + (next.forkBefore ? 0 : 1));
    }
    messages.forEach((m, messageIndex) => {
      let content = m.content;
      if (index > 0 && messageIndex === 0 && m.role === "user" && branch.excerpt)
        content = `Regarding this excerpt: "${branch.excerpt}"\n\n${content}`;
      result.push({role: m.role, content: content.slice(0, 30000), ...(m.files?.length ? {files: m.files} : {})});
    });
  });
  return result;
}
export function sampleState() {
  const root = makeBranch("Photosynthesis");
  root.messages = [
    {id: id(), role: "user", content: "How does photosynthesis work?"},
    {id: id(), role: "assistant", content: "Photosynthesis is how plants turn light energy into chemical energy. In their chloroplasts, plants use sunlight, water and carbon dioxide to make sugars. Oxygen is released along the way.\n\nThe process has two main stages. Light-dependent reactions capture energy from sunlight. The Calvin cycle uses that energy to build sugars from carbon dioxide."}
  ];
  const child = makeBranch("What are chloroplasts?", root.id, root.messages[1].id, "In their chloroplasts");
  child.messages = [
    {id: id(), role: "user", content: "What are chloroplasts?"},
    {id: id(), role: "assistant", content: "Chloroplasts are structures inside plant and algal cells. They contain chlorophyll, the pigment that absorbs light. Think of a chloroplast as a tiny solar-powered workshop inside the cell."}
  ];
  return {version: 1, branches: [root, child], active: root.id, sampleRootId: root.id};
}

// Editing creates a new branch before the original question and keeps its attachments.
export function editedBranch(parent, questionId, content, title) {
  const question = parent.messages.find(m => m.id === questionId && m.role === "user");
  if (!question || !content.trim()) return null;
  const branch = makeBranch(title, parent.id, question.id,
    parent.messages[0]?.id === question.id ? parent.excerpt : "");
  branch.forkBefore = true;
  branch.messages.push({id:id(),role:"user",content:content.trim(),...(question.files?.length ? {files:[...question.files]} : {})});
  return branch;
}
export function searchMessages(branches, query, limit = 100) {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return [];
  const results = [];
  for (const branch of branches) {
    for (const container of conversationContainers(branch.messages)) {
      for (const message of container.messages) {
        const index = message.content.toLocaleLowerCase().indexOf(term);
        if (index < 0) continue;
        const start = Math.max(0,index-45), end = Math.min(message.content.length,index+term.length+90);
        results.push({branchId:branch.id,containerId:container.id,messageId:message.id,
          title:branch.title, snippet:(start ? "…" : "") + message.content.slice(start,end) + (end < message.content.length ? "…" : "")});
        if (results.length >= limit) return results;
      }
    }
  }
  return results;
}
export function toggleBookmark(bookmarks, entry) {
  const index = bookmarks.findIndex(b => b.branchId === entry.branchId && b.messageId === entry.messageId && (b.excerpt || "") === (entry.excerpt || ""));
  if (index >= 0) {bookmarks.splice(index,1); return false;}
  bookmarks.push({...entry}); return true;
}
