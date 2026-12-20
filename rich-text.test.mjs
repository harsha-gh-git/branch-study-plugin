import test from "node:test";
import assert from "node:assert/strict";
import {renderMarkdown} from "./rich-text.mjs";

test("renders common Markdown and tables", () => {
  const html = renderMarkdown("# Heading\n\n**Bold** and *italic* with `inline`.\n\n> Quote\n\n- One\n- Two\n\n| A | B |\n|---|---|\n| 1 | 2 |");
  for (const fragment of ["<h1>", "<strong>", "<em>", "<code>inline</code>", "<blockquote>", "<ul>", 'class="table-scroll"', "<table>"])
    assert.ok(html.includes(fragment), fragment);
});
test("highlights fenced code and preserves unknown languages", () => {
  const html = renderMarkdown("```python\nprint('hello')\n```\n\n```unknown\n<value>\n```");
  assert.ok(html.includes("hljs-built_in"));
  assert.ok(html.includes('class="copy-code"'));
  assert.ok(html.includes("&lt;value&gt;"));
});
test("renders math, task lists and footnotes", () => {
  const html = renderMarkdown("Inline $x^2$.\n\n$$\\frac{1}{2}$$\n\n- [x] Done\n\nNote[^1]\n\n[^1]: Footnote");
  for (const fragment of ['class="katex"', "task-list-item", "footnotes"]) assert.ok(html.includes(fragment), fragment);
});
test("escapes raw HTML and formats links", () => {
  const html = renderMarkdown('<script>alert(1)</script>\n\n[Example](https://example.com)');
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes('target="_blank"'));
});
test("incomplete streamed Markdown remains renderable", () => {
  for (const text of ["```python\nprint(", "$x", "**unfinished", "| A | B |"])
    assert.equal(typeof renderMarkdown(text), "string");
});
