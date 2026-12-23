// Local simulation only. This is not ChatGPT and does not generate model answers.
import {createServer} from "node:http";
import widget from "../src/widget.generated.mjs";
const host=`<!doctype html><html><head><meta charset="utf-8"><title>Branch Study mock host</title>
<style>body{font:14px system-ui;margin:12px}iframe{width:100%;height:620px;border:1px solid #aaa}pre{white-space:pre-wrap}</style></head>
<body><h1>Local host simulation</h1><p>Responses below are simulated. This does not test ChatGPT.</p>
<iframe id="widget" src="/widget"></iframe><pre id="log"></pre><script>
const frame=document.getElementById("widget"),log=document.getElementById("log");let context={},saved=null;
const post=m=>frame.contentWindow.postMessage({jsonrpc:"2.0",...m},location.origin);
window.addEventListener("message",e=>{
 if(e.source!==frame.contentWindow || !e.data || e.data.jsonrpc!=="2.0")return;
 const m=e.data;
 if(m.method==="ui/initialize"){
   post({id:m.id,result:{protocolVersion:m.params.protocolVersion,hostInfo:{name:"Local mock",version:"1"},
    hostCapabilities:{message:{text:{}},updateModelContext:{text:{}},viewState:{maxBytes:1000000}},hostContext:{}}});return;
 }
 if(m.method==="ui/notifications/initialized"){
   post({method:"ui/notifications/tool-result",params:{content:[],structuredContent:{state:{version:1,active:null,nodes:[]},topic:""}}});return;
 }
 if(m.method==="ui/update-model-context"){
   try{context=JSON.parse(m.params.content[0].text.split("\\n").slice(1).join("\\n"));}catch{}
 }
 if(m.method==="ui/set-view-state") saved=m.params.state;
 if(m.method==="ui/message"){
   log.textContent="Simulated host received: "+JSON.stringify(context,null,2);
   if(context.snapshot){
     const state=structuredClone(context.snapshot);
     const node=state.nodes.find(n=>n.id===context.branchId);
     if(node){node.answer="Simulated answer for: "+node.question;state.active=node.id;
       setTimeout(()=>post({method:"ui/notifications/tool-result",params:{content:[],structuredContent:{state}}}),50);}
   }
 }
 if(m.id!==undefined && m.method)post({id:m.id,result:{}});
});
</script></body></html>`;
createServer((req,res)=>{
 res.writeHead(200,{"content-type":"text/html; charset=utf-8"});
 res.end(req.url==="/widget"?widget:host);
}).listen(3015,"127.0.0.1",()=>console.log("Mock host: http://127.0.0.1:3015"));
