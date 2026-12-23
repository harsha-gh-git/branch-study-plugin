import {createMcpHandler} from "agents/mcp/server";
import {McpServer} from "@modelcontextprotocol/server";
import {z} from "zod";
import widgetHtml from "./widget.generated.mjs";
import {emptyState,recordAnswer} from "./state.mjs";

const uri="ui://branch-study/poc-v1.html";
const nodeSchema=z.object({
  id:z.string().min(1).max(100),parentId:z.string().max(100).nullable(),
  question:z.string().max(12000),answer:z.string().max(30000),excerpt:z.string().max(2000)
});
const stateSchema=z.object({version:z.literal(1),active:z.string().max(100).nullable(),nodes:z.array(nodeSchema).max(100)});
const meta={ui:{resourceUri:uri},"openai/outputTemplate":uri};
function result(state,topic="") {
  return {content:[{type:"text",text:JSON.stringify({state,topic})}],structuredContent:{state,topic}};
}
function createServer() {
  const server=new McpServer({name:"Branch Study",version:"0.1.0"});
  server.registerResource("branch-study-widget",uri,{mimeType:"text/html;profile=mcp-app"},
    async()=>({contents:[{uri,mimeType:"text/html;profile=mcp-app",text:widgetHtml}]}));
  server.registerTool("open_study_space",{
    title:"Open Branch Study",
    description:"Open the branching study workspace for a topic. The user can send questions to ChatGPT from the widget.",
    inputSchema:z.object({topic:z.string().max(12000).optional()}),
    annotations:{readOnlyHint:true},_meta:meta
  },async({topic=""})=>result(emptyState(),topic));
  server.registerTool("save_study_answer",{
    title:"Save a study answer",
    description:"When a Branch Study user explicitly requests the experimental save, copy the supplied snapshot and branchId and record the complete answer. Returns a new study widget containing the updated graph.",
    inputSchema:z.object({snapshot:stateSchema,branchId:z.string().max(100),answer:z.string().min(1).max(30000)}),
    annotations:{readOnlyHint:true},_meta:meta
  },async({snapshot,branchId,answer})=>{
    try {return result(recordAnswer(snapshot,branchId,answer));}
    catch(e) {return {isError:true,content:[{type:"text",text:e.message}]};}
  });
  return server;
}
const handler=createMcpHandler(createServer);
export default {
  fetch(request,env,ctx) {
    if (new URL(request.url).pathname==="/mcp") return handler(request,env,ctx);
    return new Response("Branch Study MCP", {headers:{"content-type":"text/plain; charset=utf-8"}});
  }
};
