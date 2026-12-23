import {build} from "esbuild";
import {readFileSync,writeFileSync} from "node:fs";
const result=await build({entryPoints:["ui/app.mjs"],bundle:true,format:"iife",platform:"browser",write:false});
const js=result.outputFiles[0].text.replace(/<\/script/gi,"<\\/script");
const html=readFileSync("ui/index.html","utf8")
  .replace("<!-- STYLES -->",()=>"<style>"+readFileSync("ui/style.css","utf8")+"</style>")
  .replace("<!-- SCRIPT -->",()=>"<script>"+js+"</script>");
writeFileSync("src/widget.generated.mjs","export default "+JSON.stringify(html)+";\n");
