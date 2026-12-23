> **Cloudflare proof of concept:** For the subscription-based ChatGPT workflow, start with [cloudflare-poc/README.md](cloudflare-poc/README.md). The Python and API instructions below describe the legacy application.

# branch-study-plugin
A opensource ChatGPT plugin for studying and researching.Learning purposes

A monochrome study chat with a graph navigator. Each question and its answer appear in one card. Select text in either part and choose **Ask GPT**. The branch inherits the whole card’s context. The selection stays attached to the composer so you can write and send your own question. Each branch displays only its own messages while retaining its source context for the model. Open the graph in the upper right for a zoomed-out view of every question/answer card and branch. Select a card to open its conversation, or zoom and pan to inspect the graph.

## Preview and run

Open `widget.html` directly to try the interface offline. Enter sends the draft in this mode, but replies explain that the server is needed for AI answers.

For live answers, use Python 3.11 or newer.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
read -s "OPENAI_API_KEY?OpenAI API key: "
export OPENAI_API_KEY
python server.py
```

Open http://127.0.0.1:3000. The key entry example uses zsh. Set `OPENAI_MODEL` to a Responses API model available to your project if desired. The default is `gpt-6.1-terra`. API usage is billed separately from ChatGPT subscriptions.

If a previously configured model returns HTTP 404 with `model_not_found`, update `OPENAI_MODEL` or unset it and restart the server. The default transcription model is `gpt-transcribe` and can be overridden with `OPENAI_TRANSCRIPTION_MODEL`.

Opening `/mcp` in a browser may return HTTP 406 because it expects an MCP client request. Use the preview at `/` to test the chat.

## Connect to ChatGPT

1. Run the server. Make its `/mcp` endpoint reachable through a ChatGPT-supported MCP tunnel or an appropriately hosted endpoint. The local endpoint is http://127.0.0.1:3000/mcp.
2. In ChatGPT on the web, open Plugins, choose the plus button and **Add custom MCP server**. Enter the reachable URL or select the supported tunnel. Availability depends on your account and workspace.
3. Ask ChatGPT to open Branch Study for a topic. It can pass relevant preceding messages into the widget.

See [OpenAI's connection guide](https://developers.openai.com/api/docs/guides/custom-mcp-server) and [MCP app quickstart](https://developers.openai.com/plugins/build/app-quickstart).

This is a local development prototype. It does not include user accounts or a production hosting service. A publicly reachable instance could incur model usage costs. Arrange appropriate access controls and usage limits before sharing it.

## Files and microphone

- Use the paperclip to attach PDF, text, Markdown, CSV, JSON, DOCX, PPTX, PNG, JPEG, or WebP files. Up to four files totaling 1.4 MB can be attached per message.
- Use the microphone to dictate into the editable draft. Where browser speech recognition is available, the browser handles dictation. Otherwise the app records audio and uses the server's transcription API. Stop recording with the microphone button.
- Microphone access depends on browser permissions and whether the host permits it in the embedded widget. Recording and transcription can incur API costs. Some embedded environments do not provide microphone access.

## Behavior and limits

- Branches inherit messages through their source message. Siblings are excluded. Selecting a branch in the graph continues its existing conversation.
- The widget cannot add selection controls to native ChatGPT messages or automatically read the full host conversation. ChatGPT can pass relevant context when opening the widget.
- Answers use the server's OpenAI API connection. Questions, relevant ancestor messages and attached files are sent to the API when asking. The server requests `store: false` for Responses calls.
- The latest 120 messages are sent to the tutor. Up to 2 MB of encoded attachments are included per request, favoring the most recent. Older attachments may be omitted from model context.
- Local preview state uses browser storage. ChatGPT uses host-provided widget state when available. Storage limits can affect large attachments. Cross-device persistence is not included.

## Development

The prebuilt bundle is included. Edit `widget.mjs`, `core.mjs`, `graph.mjs`, `rich-text.mjs`, or the styles and rebuild the widget.

```sh
npm ci
npm run build
npm test
python -m unittest discover -p 'test_server.py'
```

## Chat controls

The left sidebar contains **New chat** and the chat history. Select a history entry to resume its last branch. Collapse or expand the sidebar with its top button. History uses browser storage locally and widget state in ChatGPT when available.

Replies stream in the local preview. In ChatGPT, the widget polls a short-lived server-side stream for incremental text. The server keeps these streams in memory, so hosted deployments need a single process or shared stream storage.

## Message formatting

Assistant replies render Markdown headings, lists, tables, quotes, links, images, task lists, and footnotes. Fenced code blocks have syntax highlighting for common languages and a Copy button. Inline and display LaTeX math render with KaTeX. Unknown code languages remain readable as plain text. Remote images depend on the host allowing their URLs. Raw HTML in replies is displayed as text. The same formatting is used while replies stream.

The build generates both `widget.bundle.js` and `widget.styles.css`. Include both when deploying.

## Research navigation

- **Edit** a question or **Regenerate** an answer to create a new branch. The original remains available in the graph.
- Use the breadcrumbs to return to an ancestor branch.
- **Search** finds matching questions and answers across saved chats. **Bookmarks** stores messages and selected passages.
- In the graph, use the subtree controls, **Active**, **Recent**, and **Fit** to navigate. Selecting an earlier card lets you continue from that point on a new branch.
- **Reading** controls text size, spacing, and code wrapping. Preferences and bookmarks are saved with the widget state.

## Public submission

See [SUBMISSION_GUIDE.md](SUBMISSION_GUIDE.md) for the OpenAI plugin packaging and review checklist. The package builder lives in `submission/` and requires your actual publisher and hosted service details.
