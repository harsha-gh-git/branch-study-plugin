import {lineage, conversationContainers} from "./core.mjs";

export const NODE_W = 156, NODE_H = 54;
const STEP_X = 194, STEP_Y = 82, PAD = 18;

// Each question/answer card is one node, with branches linked to their source card.
export function layoutGraph(branches, active, {collapsed = new Set()} = {}) {
  const root = lineage(branches, active)[0];
  if (!root) return {nodes: [], edges: [], width: 1, height: 1};
  const nodes = [], edges = [], byAnchor = new Map(), seen = new Set();
  let lane = 0;
  function visit(branch) {
    if (seen.has(branch.id)) return;
    seen.add(branch.id);
    const y = PAD + lane++ * STEP_Y;
    const anchor = byAnchor.get(branch.anchor);
    let previous = anchor;
    const startX = anchor ? anchor.x + STEP_X : PAD;
    const containers = conversationContainers(branch.messages);
    (containers.length ? containers : [null]).forEach((container, index) => {
      const question = container?.messages.find(m => m.role === "user");
      const answers = container?.messages.filter(m => m.role === "assistant") ?? [];
      const node = {
        id: container?.id ?? "empty-" + branch.id,
        branchId: branch.id,
        title: question?.content ?? (container ? "GPT response" : "New conversation"),
        answer: answers.map(m => m.content).join("\n"),
        x: startX + index * STEP_X,
        y
      };
      nodes.push(node);
      container?.messages.forEach(message => byAnchor.set(message.id, node));
      if (previous) edges.push({from: previous, to: node});
      previous = node;
    });
    branches.filter(b => b.parent === branch.id).forEach(child => {
      const source = byAnchor.get(child.anchor);
      if (source) source.childCount = (source.childCount || 0) + 1;
      if (!source || !collapsed.has(source.id)) visit(child);
    });
  }
  visit(root);
  return {nodes, edges,
    width: Math.max(...nodes.map(n => n.x + NODE_W)) + PAD,
    height: Math.max(...nodes.map(n => n.y + NODE_H)) + PAD};
}
export const SVG_NS = "http://www.w3.org/2000/svg";
export function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}
export function edgePath(from, to) {
  const x1 = from.x + NODE_W, y1 = from.y + NODE_H / 2;
  const x2 = to.x, y2 = to.y + NODE_H / 2, mid = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
}
