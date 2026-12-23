# Branch Study on Cloudflare — proof of concept

This Worker hosts the MCP endpoint and its embedded UI. It makes no OpenAI API inference calls and needs no separate Python server or OpenAI API key. ChatGPT generates the answer in the user's ChatGPT conversation, subject to that user's plan and limits.

## What this tests

1. Select a branch and send a question. The widget supplies the selected ancestry and question as model context, then sends a user message through the MCP Apps bridge.
2. With **Request an experimental saved graph** checked, the message asks ChatGPT to call `save_study_answer` with the graph snapshot and answer. That tool returns an updated widget. This requires the model to choose the tool and copy the snapshot correctly. The host may render a new widget instead of updating the original.
3. If no updated widget appears, copy the answer from ChatGPT into the pending answer box and choose **Save answer**. This is the manual fallback.

The local mock proves the bridge and graph logic with simulated responses. It cannot establish whether ChatGPT will use the right context or reliably call the save tool. The live test below is required.

## Local checks

Use Node 24.11 or newer.

```sh
npm ci
npm test
npm run check
```

`check` builds a Wrangler deployment preview without publishing. For a local MCP round trip:

```sh
npm run dev
```

In another terminal, using the URL printed by Wrangler:

```sh
MCP_TEST_URL=http://127.0.0.1:8787/mcp npm run test:integration
```

For a simulated interactive host, run `npm run preview:mock` and open http://127.0.0.1:3015. The mock generates canned text only.

## Deploy to Cloudflare

1. From this directory, run `npm ci`, `npm test`, and `npm run check`.
2. Run `npm run deploy`. Complete the Cloudflare account prompts if requested. Wrangler prints the deployed Worker URL.
3. The MCP endpoint is the Worker URL followed by `/mcp`. No Python process, API key, database, or separate AI service is needed for this prototype.
4. Add that endpoint as a custom MCP server in ChatGPT using the current [OpenAI connection guide](https://developers.openai.com/api/docs/guides/custom-mcp-server). Account and workspace availability can vary.

For Git-based Cloudflare deployment, select `cloudflare-poc` as the project root and use `npm ci && npm run build` for the build and `npx wrangler deploy` for deployment.

## Live acceptance test

1. Ask ChatGPT to open Branch Study for calculus. In the widget ask “What is a derivative?”
2. Confirm the question appears in the native ChatGPT chat and ChatGPT answers it. If the experimental save succeeds, a widget with the answer should appear. Check that it contains the exact question and answer.
3. From that card, branch with “Give a geometric example.” Go back to the first card and branch again with “Give an example in economics.”
4. Inspect the graph. Select each sibling and check that the next question uses only its own ancestry. Ask a follow-up that depends on the selected example.
5. Repeat with experimental saving disabled. Copy the native response into the widget and save it manually.
6. Reopen the conversation and check whether the host restored the widget view state. Record the host surface, results, and any failures.

If ChatGPT does not call the save tool, truncates the snapshot, or opens a separate widget that is hard to navigate, automatic saving is not reliable on that surface. Keep the manual fallback or use native ChatGPT messages as the primary view.

## Limits and costs

- The Worker is stateless. Graph restoration depends on host-supported view state. This prototype has no cross-conversation database or guaranteed cross-device history.
- The experimental save shares the complete graph snapshot with ChatGPT. With saving disabled, the supplied context contains the selected ancestry and question. The native conversation may still contain earlier host turns.
- Context is limited to 60,000 characters in this prototype. Longer graphs may require a shorter branch or disabling experimental saving.
- This proof of concept does not include the legacy widget's uploads, dictation, bookmarks, search, or reading controls.
- Cloudflare Workers Free currently allows 100,000 requests per day per account, with 10 ms CPU time per invocation. An interaction can use multiple MCP requests. Actual deployed CPU usage and quotas need monitoring. See [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/).
- Public OpenAI directory submission is a separate step. Complete a successful live test before preparing a listing.

## References

- [OpenAI MCP Apps UI bridge](https://developers.openai.com/plugins/build/chatgpt-ui)
- [Cloudflare interactive ChatGPT app example](https://developers.cloudflare.com/agents/examples/chatgpt-app/)
- [Cloudflare remote MCP server guide](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/)
