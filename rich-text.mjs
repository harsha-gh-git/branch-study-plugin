import {iconMarkup, copyWithFeedback} from "./icons.mjs";
import MarkdownIt from "markdown-it";
import texmath from "markdown-it-texmath";
import katex from "katex";
import taskLists from "markdown-it-task-lists";
import footnotes from "markdown-it-footnote";
import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import python from "highlight.js/lib/languages/python";
import xml from "highlight.js/lib/languages/xml";
import css from "highlight.js/lib/languages/css";
import json from "highlight.js/lib/languages/json";
import bash from "highlight.js/lib/languages/bash";
import sql from "highlight.js/lib/languages/sql";
import java from "highlight.js/lib/languages/java";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import rust from "highlight.js/lib/languages/rust";
import go from "highlight.js/lib/languages/go";
import yaml from "highlight.js/lib/languages/yaml";
import markdown from "highlight.js/lib/languages/markdown";
import diff from "highlight.js/lib/languages/diff";

for (const [name, language] of Object.entries({javascript,typescript,python,xml,css,json,bash,sql,java,c,cpp,rust,go,yaml,markdown,diff}))
  hljs.registerLanguage(name,language);

export const markdownRenderer = new MarkdownIt({html:false,linkify:true,typographer:false})
  .use(texmath,{engine:katex,delimiters:["dollars","brackets"],katexOptions:{throwOnError:false,strict:"ignore",trust:false}})
  .use(taskLists,{enabled:false})
  .use(footnotes);

function codeBlock(content, info = "") {
  const md = markdownRenderer;
  const lang = (info.trim().split(/\s+/)[0] || "").toLowerCase().replace(/[^a-z0-9_+-]/g,"");
  let code = md.utils.escapeHtml(content);
  if (lang && hljs.getLanguage(lang)) {
    try { code = hljs.highlight(content,{language:lang,ignoreIllegals:true}).value; } catch {}
  }
  return '<div class="code-block"><div class="code-toolbar"><span>' +
    md.utils.escapeHtml(lang || "text") + '</span><button type="button" class="copy-code" title="Copy code" aria-label="Copy code">' + iconMarkup('copy') + '</button></div>' +
    '<pre><code class="hljs">' + code + '</code></pre></div>';
}
markdownRenderer.renderer.rules.fence = (tokens,index) => codeBlock(tokens[index].content,tokens[index].info);
markdownRenderer.renderer.rules.code_block = (tokens,index) => codeBlock(tokens[index].content);
const originalLink = markdownRenderer.renderer.rules.link_open ||
  ((tokens,index,options,env,renderer) => renderer.renderToken(tokens,index,options));
markdownRenderer.renderer.rules.link_open = (tokens,index,options,env,renderer) => {
  tokens[index].attrSet("target","_blank");
  tokens[index].attrSet("rel","noopener noreferrer");
  return originalLink(tokens,index,options,env,renderer);
};
const originalImage = markdownRenderer.renderer.rules.image;
markdownRenderer.renderer.rules.image = (tokens,index,options,env,renderer) => {
  tokens[index].attrSet("loading","lazy");
  tokens[index].attrSet("referrerpolicy","no-referrer");
  return originalImage(tokens,index,options,env,renderer);
};
markdownRenderer.renderer.rules.table_open = () => '<div class="table-scroll"><table>\n';
markdownRenderer.renderer.rules.table_close = () => '</table></div>\n';

export function renderMarkdown(text) {
  return markdownRenderer.render(text);
}
let messageSequence = 0;
export function formattedMessage(text) {
  const body = document.createElement("div");
  body.className = "body markdown-body";
  try {
    body.innerHTML = renderMarkdown(text);
    const prefix = "message-" + (++messageSequence) + "-";
    for (const node of body.querySelectorAll("[id]")) node.id = prefix + node.id;
    for (const link of body.querySelectorAll('a[href^="#fn"]'))
      link.setAttribute("href", "#" + prefix + link.getAttribute("href").slice(1));
  }
  catch { body.textContent = text; }
  return body;
}
export async function copyCode(button) {
  const code=button.closest(".code-block")?.querySelector("code")?.textContent || "";
  await copyWithFeedback(button,code,"Copy code");
}
