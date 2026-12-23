import assert from "node:assert/strict";
import {Client,StreamableHTTPClientTransport} from "@modelcontextprotocol/client";

const endpoint=process.env.MCP_TEST_URL || "http://127.0.0.1:3014/mcp";
const client=new Client({name:"branch-study-test",version:"1.0.0"});
await client.connect(new StreamableHTTPClientTransport(new URL(endpoint)));
try {
  const tools=(await client.listTools()).tools.map(t=>t.name);
  assert.ok(tools.includes("open_study_space") && tools.includes("save_study_answer"));
  const opened=await client.callTool({name:"open_study_space",arguments:{topic:"Calculus"}});
  assert.equal(opened.structuredContent.topic,"Calculus");
  const snapshot={version:1,active:"b",nodes:[
    {id:"a",parentId:null,question:"What is slope?",answer:"Rise over run.",excerpt:""},
    {id:"b",parentId:"a",question:"Example?",answer:"",excerpt:""}
  ]};
  const saved=await client.callTool({name:"save_study_answer",arguments:{snapshot,branchId:"b",answer:"Two units up per unit across."}});
  assert.equal(saved.structuredContent.state.nodes[1].answer,"Two units up per unit across.");
  const resource=await client.readResource({uri:"ui://branch-study/poc-v1.html"});
  assert.equal(resource.contents[0].mimeType,"text/html;profile=mcp-app");
  assert.ok(resource.contents[0].text.includes("Send to ChatGPT"));
  console.log("MCP tools, saved graph and widget resource passed.");
} finally {await client.close();}
