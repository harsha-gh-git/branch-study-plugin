import os
import unittest
import httpx
from unittest.mock import patch
import httpx
import server

class ServerTests(unittest.IsolatedAsyncioTestCase):
    async def test_default_model_and_answer(self):
        client_type = httpx.AsyncClient
        def respond(request):
            import json
            self.assertEqual(json.loads(request.content)["model"], server.DEFAULT_MODEL)
            return httpx.Response(200, json={"output": [
                {"type": "message", "content": [{"type": "output_text", "text": "Hello"}]}
            ]})
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test", "OPENAI_MODEL": ""}), \
             patch.object(server.httpx, "AsyncClient", side_effect=lambda **kw: client_type(transport=httpx.MockTransport(respond), **kw)):
            result = await server.generate_answer([server.Turn(role="user", content="Hi")])
        self.assertEqual(result["answer"], "Hello")

    async def test_missing_model_error(self):
        client_type = httpx.AsyncClient
        transport = httpx.MockTransport(lambda request: httpx.Response(
            404, json={"error": {"code": "model_not_found"}}))
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test", "OPENAI_MODEL": "old-model"}), \
             patch.object(server.httpx, "AsyncClient", side_effect=lambda **kw: client_type(transport=transport, **kw)):
            with self.assertRaisesRegex(ValueError, "old-model.*OPENAI_MODEL"):
                await server.generate_answer([server.Turn(role="user", content="Hi")])

    async def test_open_space_returns_widget_data(self):
        _, data = await server.mcp.call_tool("open_study_space", {
            "topic": "Gravity",
            "context": [{"role": "user", "content": "What is gravity?"},
                        {"role": "assistant", "content": "An attraction."}]
        })
        self.assertEqual(data["topic"], "Gravity")
        self.assertEqual(len(data["context"]), 2)

    async def test_missing_key_is_reported(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": ""}):
            with self.assertRaisesRegex(ValueError, "OPENAI_API_KEY"):
                await server.generate_answer([server.Turn(role="user", content="Why?")])

    async def test_requires_last_user_turn(self):
        with self.assertRaisesRegex(ValueError, "last message"):
            await server.generate_answer([server.Turn(role="assistant", content="Hello")])

    async def test_file_input_conversion(self):
        turn = server.Turn(role="user", content="Explain", files=[
            server.StudyFile(name="notes.txt", mime="text/plain", data="YQ==")])
        result = server.api_turn(turn)
        self.assertEqual(result["content"][1]["type"], "input_file")
        self.assertEqual(result["content"][1]["filename"], "notes.txt")

    async def test_streamed_answer(self):
        client_type = httpx.AsyncClient
        events = [
            {"type": "response.output_text.delta", "delta": "Hello "},
            {"type": "response.output_text.delta", "delta": "world"},
            {"type": "response.completed"},
        ]
        import json
        body = "".join("data: " + json.dumps(e) + "\n\n" for e in events)
        transport = httpx.MockTransport(lambda request: httpx.Response(
            200, text=body, headers={"content-type": "text/event-stream"}))
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test"}), \
             patch.object(server.httpx, "AsyncClient", side_effect=lambda **kw: client_type(transport=transport, **kw)):
            chunks = [part async for part in server.stream_answer([server.Turn(role="user", content="Hi")])]
        self.assertEqual(chunks, ["Hello ", "world"])

    async def test_stream_job_can_be_polled(self):
        import asyncio
        async def fake_stream(messages):
            yield "Hello"
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test"}), patch.object(server, "stream_answer", fake_stream):
            started = await server.start_answer_stream([server.Turn(role="user", content="Hi")])
            await asyncio.sleep(0)
            result = await server.poll_answer_stream(started.job_id)
        self.assertEqual(result.status, "done")
        self.assertEqual(result.text, "Hello")

    async def test_widget_resource(self):
        resource = await server.mcp.read_resource(server.RESOURCE)
        self.assertIn("Branch Study", resource[0].content)

if __name__ == "__main__":
    unittest.main()
