"""Branch Study — MCP app and local preview."""
import os
import base64
import asyncio
import json
import time
import uuid
from pathlib import Path
from typing import Annotated

import httpx
from mcp.server.fastmcp import FastMCP
from pydantic import BaseModel, Field
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, StreamingResponse

ROOT = Path(__file__).resolve().parent
DEFAULT_MODEL = "gpt-6.1-terra"
DEFAULT_TRANSCRIPTION_MODEL = "gpt-transcribe"
RESOURCE = "ui://branch-study/v12.html"
mcp = FastMCP("Branch Study", host="127.0.0.1", port=int(os.getenv("PORT", "3000")),
              stateless_http=True, json_response=True,
              instructions="Open the study space when the user wants to explore a topic with branching follow-up questions.")

INSTRUCTIONS = """You are a patient study tutor. Answer the last question using the preceding
conversation as context. Explain clearly, define unfamiliar terms, and use examples when helpful.
If the question refers to an excerpt, address it directly. Be honest about uncertainty.
Keep answers focused and readable. Do not invent citations."""

class Turn(BaseModel):
    role: Annotated[str, Field(pattern="^(user|assistant)$")]
    content: Annotated[str, Field(min_length=1, max_length=30000)]
    files: list["StudyFile"] = Field(default_factory=list, max_length=4)

class StudyFile(BaseModel):
    name: Annotated[str, Field(max_length=200)]
    mime: Annotated[str, Field(max_length=100)]
    data: Annotated[str, Field(max_length=1500000)]

Turn.model_rebuild()

def api_turn(turn: Turn) -> dict:
    if not turn.files or turn.role != "user":
        return {"role": turn.role, "content": turn.content}
    content = [{"type": "input_text", "text": turn.content}]
    for file in turn.files:
        data_url = f"data:{file.mime};base64,{file.data}"
        if file.mime in ("image/png", "image/jpeg", "image/webp"):
            content.append({"type": "input_image", "image_url": data_url})
        else:
            content.append({"type": "input_file", "filename": file.name, "file_data": data_url})
    return {"role": "user", "content": content}

class AnswerRequest(BaseModel):
    messages: Annotated[list[Turn], Field(min_length=1, max_length=120)]

class StudySpace(BaseModel):
    topic: str
    context: list[Turn] = Field(default_factory=list)

class AnswerResult(BaseModel):
    answer: str

def prepare_answer(messages: list[Turn]) -> tuple[str, str, dict]:
    if not messages or messages[-1].role != "user":
        raise ValueError("The last message must be a question from the user.")
    key = os.getenv("OPENAI_API_KEY")
    if not key:
        raise ValueError("Set OPENAI_API_KEY on the server to generate new answers.")
    model = os.getenv("OPENAI_MODEL", "").strip() or DEFAULT_MODEL
    payload = {"model": model,
               "instructions": INSTRUCTIONS,
               "input": [api_turn(m) for m in messages],
               "store": False}
    return key, model, payload

def check_response(response: httpx.Response, model: str) -> None:
    if not response.is_error:
        return
    try:
        code = (response.json().get("error") or {}).get("code")
    except (ValueError, AttributeError):
        code = None
    if response.status_code == 404 and code == "model_not_found":
        raise ValueError(
            f"Model '{model}' is unavailable for this API project. "
            "Set OPENAI_MODEL to an available Responses API model and restart the server."
        )
    raise ValueError(f"The model service returned HTTP {response.status_code}. Check the server's API key, model access and quota.")

async def generate_answer(messages: list[Turn]) -> dict:
    key, model, payload = prepare_answer(messages)
    async with httpx.AsyncClient(timeout=120) as client:
        try:
            response = await client.post("https://api.openai.com/v1/responses",
                headers={"Authorization": f"Bearer {key}"}, json=payload)
        except httpx.HTTPError as exc:
            raise ValueError("The model service could not be reached. Please try again.") from exc
    check_response(response, model)
    data = response.json()
    parts = [c.get("text", "") for item in data.get("output", [])
             if item.get("type") == "message" for c in item.get("content", [])
             if c.get("type") == "output_text"]
    if not any(parts):
        raise ValueError("The model returned no text. Please try again.")
    return {"answer": "\n".join(parts)}

async def stream_answer(messages: list[Turn]):
    key, model, payload = prepare_answer(messages)
    received = False
    completed = False
    try:
        async with httpx.AsyncClient(timeout=120) as client:
            async with client.stream("POST", "https://api.openai.com/v1/responses",
                headers={"Authorization": f"Bearer {key}"},
                json={**payload, "stream": True}) as response:
                if response.is_error:
                    await response.aread()
                    check_response(response, model)
                async for line in response.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    raw = line[6:]
                    if raw == "[DONE]":
                        break
                    event = json.loads(raw)
                    kind = event.get("type")
                    if kind == "response.output_text.delta":
                        received = True
                        yield event.get("delta", "")
                    elif kind in ("error", "response.failed", "response.incomplete"):
                        raise ValueError("The model could not finish the response. Please retry.")
                    elif kind == "response.completed":
                        completed = True
                        break
        if not received or not completed:
            raise ValueError("The model response was interrupted or empty. Please retry.")
    except httpx.HTTPError as exc:
        raise ValueError("The model service could not be reached. Please try again.") from exc

# MCP tool calls return complete results, so the widget polls a short-lived
# in-process job while the upstream response streams.
stream_jobs: dict[str, dict] = {}

class StreamStatus(BaseModel):
    job_id: str
    text: str = ""
    status: str = "running"
    error: str = ""

async def run_stream_job(job: dict, messages: list[Turn]) -> None:
    try:
        async for delta in stream_answer(messages):
            job["text"] += delta
        job["status"] = "done"
    except Exception as exc:
        job["status"] = "error"
        job["error"] = str(exc) if isinstance(exc, ValueError) else "The response was interrupted. Please retry."

@mcp.tool(meta={"ui": {"visibility": ["app"]}})
async def start_answer_stream(messages: Annotated[list[Turn], Field(min_length=1, max_length=120)]) -> StreamStatus:
    """Start a streamed branch answer for the widget."""
    prepare_answer(messages)
    now = time.monotonic()
    for old_id, job in list(stream_jobs.items()):
        if now - job["created"] > 900:
            job["task"].cancel()
            del stream_jobs[old_id]
    if len(stream_jobs) >= 100:
        raise ValueError("Too many active responses. Please try again later.")
    job_id = str(uuid.uuid4())
    job = {"text": "", "status": "running", "error": "", "created": now}
    job["task"] = asyncio.create_task(run_stream_job(job, messages))
    stream_jobs[job_id] = job
    return StreamStatus(job_id=job_id)

@mcp.tool(meta={"ui": {"visibility": ["app"]}})
async def poll_answer_stream(job_id: str) -> StreamStatus:
    """Read the latest text from a widget answer stream."""
    job = stream_jobs.get(job_id)
    if not job:
        raise ValueError("This response stream has expired. Please retry.")
    result = StreamStatus(job_id=job_id, text=job["text"], status=job["status"], error=job["error"])
    if job["status"] != "running":
        stream_jobs.pop(job_id, None)
    return result

@mcp.tool(meta={"ui": {"resourceUri": RESOURCE}, "openai/outputTemplate": RESOURCE})
def open_study_space(topic: str = "", context: list[Turn] | None = None) -> StudySpace:
    """Open a branching study space. When relevant, pass the preceding user and assistant
    messages as context so the study can continue from this conversation. Topic is the
    initial question or study title. Include only context relevant to the request."""
    return StudySpace(topic=topic[:2000], context=(context or [])[-120:])

@mcp.tool(meta={"ui": {"visibility": ["app"]}})
async def answer_branch(messages: Annotated[list[Turn], Field(min_length=1, max_length=120)]) -> AnswerResult:
    """Generate a study answer using the selected branch's conversation history."""
    return AnswerResult(**await generate_answer(messages))

class TranscriptResult(BaseModel):
    text: str

async def transcribe(data: str, mime: str) -> str:
    key = os.getenv("OPENAI_API_KEY")
    if not key:
        raise ValueError("Set OPENAI_API_KEY on the server to transcribe audio.")
    if len(data) > 2800000:
        raise ValueError("Recording is too large. Try a shorter recording.")
    extensions = {"audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/wav": "wav"}
    mime = mime.split(";")[0]
    if mime not in extensions:
        raise ValueError("This audio format is unavailable.")
    try:
        audio = base64.b64decode(data, validate=True)
        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.post("https://api.openai.com/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {key}"},
                data={"model": os.getenv("OPENAI_TRANSCRIPTION_MODEL", "").strip() or DEFAULT_TRANSCRIPTION_MODEL},
                files={"file": (f"recording.{extensions[mime]}", audio, mime)})
        if response.is_error:
            raise ValueError(f"Transcription returned HTTP {response.status_code}.")
        return response.json()["text"]
    except httpx.HTTPError as exc:
        raise ValueError("The transcription service could not be reached.") from exc

@mcp.tool(meta={"ui": {"visibility": ["app"]}})
async def transcribe_audio(data: Annotated[str, Field(max_length=2800000)], mime: str) -> TranscriptResult:
    """Transcribe a short microphone recording into an editable draft."""
    return TranscriptResult(text=await transcribe(data, mime))

def widget_html() -> str:
    template = (ROOT / "widget.html").read_text(encoding="utf-8")
    script = (ROOT / "widget.bundle.js").read_text(encoding="utf-8").replace("</script", "<\\/script")
    styles = (ROOT / "widget.styles.css").read_text(encoding="utf-8")
    template = template.replace('<link rel="stylesheet" href="widget.styles.css">', "<style>" + styles + "</style>")
    return template.replace('<script defer src="widget.bundle.js"></script>', "<script>" + script + "</script>")

@mcp.resource(RESOURCE, mime_type="text/html;profile=mcp-app")
def study_widget() -> str:
    """Interactive study workspace."""
    return widget_html()

@mcp.custom_route("/", methods=["GET"])
async def preview(request: Request):
    return HTMLResponse(widget_html())

@mcp.custom_route("/api/answer", methods=["POST"])
async def preview_answer(request: Request):
    try:
        body = AnswerRequest.model_validate(await request.json())
        return JSONResponse(await generate_answer(body.messages))
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

@mcp.custom_route("/api/answer/stream", methods=["POST"])
async def preview_answer_stream(request: Request):
    try:
        body = AnswerRequest.model_validate(await request.json())
        prepare_answer(body.messages)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

    async def events():
        try:
            async for delta in stream_answer(body.messages):
                yield json.dumps({"delta": delta}) + "\n"
            yield json.dumps({"done": True}) + "\n"
        except Exception as exc:
            message = str(exc) if isinstance(exc, ValueError) else "The response was interrupted. Please retry."
            yield json.dumps({"error": message}) + "\n"

    return StreamingResponse(events(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache"})

@mcp.custom_route("/api/transcribe", methods=["POST"])
async def preview_transcribe(request: Request):
    try:
        body = await request.json()
        return JSONResponse({"text": await transcribe(body["data"], body["mime"])})
    except (ValueError, KeyError) as exc:
        return JSONResponse({"error": str(exc)}, status_code=400)

if __name__ == "__main__":
    mcp.run(transport="streamable-http")
