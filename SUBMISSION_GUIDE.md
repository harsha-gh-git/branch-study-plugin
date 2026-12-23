> **Legacy guide:** This guide covers the Python/API application. For the Cloudflare MCP proof of concept, follow [cloudflare-poc/README.md](cloudflare-poc/README.md) and verify it in ChatGPT before preparing a submission.

# Branch Study public plugin submission

Prepared against the OpenAI documentation on 19 December 2026. Review the linked pages before submitting because requirements can change. The package builder produces a draft for upload after you supply your actual details. OpenAI review and publication remain separate steps.

## 1. Prepare the hosted service

1. Run the existing local preview and check the chat, branches, file attachments, and responses using the README.
2. Arrange hosting for the Python application and a stable public HTTPS MCP endpoint. The ASGI entry point is `deployment:app`. Install `requirements.txt` in the hosting environment and follow your provider's application deployment documentation. Configure the service's OpenAI API connection in the hosting environment as described in the README.
3. Test the deployed endpoint in ChatGPT as a custom MCP server. The local preview and localhost address cannot be used for public submission. Check the current [remote MCP review requirements](https://developers.openai.com/plugins/deploy/app-review) and [package guide](https://developers.openai.com/plugins/build/plugins) for the complete integration requirements.
4. Verify the widget and tool behavior in ChatGPT. Check actual responses, streaming, persistence, file handling, and microphone availability. The widget's microphone depends on the host. Confirm the hosted setup supports the service's expected workload and API usage.

The repository supplies a development application and an ASGI entry point. A publicly hosted deployment and a successful ChatGPT connection have not been verified here.

## 2. Prepare your listing

1. Copy `submission/listing.example.json` to `submission/listing.json`.
2. Fill in your verified publisher name and real HTTPS URLs for the product website, support page, privacy policy, terms of service, and reviewer-accessible demo recording. Set your release version.
3. Prepare the policy pages to accurately describe the actual service, including how study messages and attachments are sent to the OpenAI API, storage behavior, and optional transcription. Obtain appropriate advice for your own terms and policies.
4. Review `submission/review-cases.json`. It contains five positive and three negative example prompts. Run them against the deployed app and revise them to reflect observed behavior. Record a short walkthrough showing the widget and branching workflow.
5. The square monochrome icon is at `submission/assets/branch-study.svg`. Replace it if you prefer your own artwork.

## 3. Prepare the MCP manifest and ZIP

1. Copy `submission/mcp.example.json` to `submission/mcp.json`. Set the real hosted MCP URL. The example is a starting template and is incomplete for public review. Complete the MCP manifest's required fields using the current [OpenAI package documentation](https://developers.openai.com/plugins/build/plugins#configure-mcp-authentication) and [submission guide](https://developers.openai.com/plugins/deploy/submission).
2. From the repository root, run

   ```sh
   python3 submission/build_submission.py
   ```

   This creates `submission/branch-study.zip` containing `plugin.json`, `mcp.json`, and the icon. The builder checks basic required listing fields and URL formatting. It does not replace OpenAI's package validation or live review.
3. Review the generated ZIP and the listing text. The MCP server remains a separately hosted service. Rebuild the ZIP after changing listing or review-case files.

## 4. Submit in the dashboard

1. In the [OpenAI Platform Dashboard](https://platform.openai.com/), select the organization and project that will own the plugin. Complete individual or business verification. Organization owners have submission access. Other members need Apps Management Write.
2. Open the [Plugins submission portal](https://platform.openai.com/plugins), choose the upload option, and upload the ZIP.
3. Resolve validation findings. Check the server details and select **Scan Tools**. Confirm the listed tools and widget match the deployed application.
4. Complete the listing and review form, including the demo and test cases. Check the country availability and other requested information. Complete the required attestations when you are ready.
5. Select **Submit for review**. Track status in the dashboard and watch for review email. After approval, choose when to publish.

For private testing, use a custom MCP connection in ChatGPT instead of public submission. Interface labels and availability can vary by account.

## References

- [OpenAI package guide](https://developers.openai.com/plugins/build/plugins)
- [Upload and submit your plugin](https://developers.openai.com/plugins/deploy/submission)
- [Remote MCP review requirements](https://developers.openai.com/plugins/deploy/app-review)
- [Plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines)
- [Submission errors](https://developers.openai.com/plugins/deploy/submission-errors)
