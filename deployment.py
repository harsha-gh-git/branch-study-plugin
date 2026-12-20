"""ASGI entry point for hosting the Branch Study application."""
from server import mcp

app = mcp.streamable_http_app()
