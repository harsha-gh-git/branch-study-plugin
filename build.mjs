import {build} from "esbuild";
import {readFileSync, writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
await build({entryPoints:[join(root,"widget.mjs")],bundle:true,format:"iife",platform:"browser",outfile:join(root,"widget.bundle.js")});
const katexPath = require.resolve("katex/dist/katex.min.css");
const katexCss = readFileSync(katexPath,"utf8").replace(/@font-face\{[^}]+\}/g, face => {
  const match = face.match(/url\(fonts\/([^)]+\.woff2)\)/);
  if (!match) return face;
  const data = readFileSync(join(dirname(katexPath),"fonts",match[1])).toString("base64");
  return face.replace(/src:[^;}]+/, 'src:url(data:font/woff2;base64,'+data+') format("woff2")');
});
const highlightCss = readFileSync(require.resolve("highlight.js/styles/github.css"),"utf8");
writeFileSync(join(root,"widget.styles.css"),katexCss+"\n"+highlightCss+"\n"+readFileSync(join(root,"rich-text.css"),"utf8"));
