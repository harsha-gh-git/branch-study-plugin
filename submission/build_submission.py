"""Build a portable plugin ZIP from completed listing and MCP manifest files."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent

def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))

def public_url(value, field):
    parsed = urlsplit(value or "")
    if parsed.scheme != "https" or not parsed.hostname or parsed.hostname.endswith((".example", ".invalid")) or parsed.hostname in ("example.com", "localhost"):
        raise ValueError(f"Provide a real HTTPS URL for {field}.")
    return value

def build(listing_path, mcp_path, output):
    listing = read_json(listing_path)
    developer = listing.get("developerName", "").strip()
    if not developer or len(developer) > 80:
        raise ValueError("Provide a developerName of up to 80 characters.")
    version = listing.get("version", "1.0.0")
    if not isinstance(version, str) or not version.strip():
        raise ValueError("Provide a release version.")
    urls = {k: public_url(listing.get(k), k) for k in
            ("websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL")}
    demo = public_url(listing.get("demoRecordingURL"), "demoRecordingURL")
    mcp = read_json(mcp_path)
    servers = mcp.get("mcpServers", {})
    if len(servers) != 1:
        raise ValueError("This package expects exactly one MCP server.")
    server = next(iter(servers.values()))
    public_url(server.get("url"), "MCP server URL")
    cases = read_json(HERE / "review-cases.json")
    manifest = {
        "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        "name": "branch-study", "version": version,
        "description": "Explore study questions in connected conversation branches.",
        "keywords": ["study", "research", "learning", "education"],
        "extensions": {"com.openai": {
            "interface": {
                "displayName": "Branch Study", "shortDescription": "Branching study chat",
                "longDescription": "Explore topics in a study workspace. Select passages to ask follow-up questions, navigate branches in a graph, search saved messages, and bookmark useful explanations. Answers and transcription use the service's OpenAI API connection. Microphone availability depends on the host.",
                "developerName": developer, "category": "Productivity",
                "capabilities": ["Study conversations", "Branch navigation", "Bookmarks"],
                **urls, "defaultPrompt": [
                    "Open Branch Study for the chain rule.",
                    "Help me explore photosynthesis in Branch Study.",
                    "Open Branch Study to study the Industrial Revolution."
                ],
                "logo": "./assets/branch-study.svg", "composerIcon": "./assets/branch-study.svg"
            },
            "review": {"test_cases": cases, "demo_recording_url": demo,
                       "commerce": False, "commerce_description": "The plugin does not sell products or process payments."},
            "publication": {"release_notes": "Initial Branch Study release."}
        }}
    }
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        archive.writestr("plugin.json", json.dumps(manifest, indent=2) + "\n")
        archive.writestr("mcp.json", json.dumps(mcp, indent=2) + "\n")
        archive.write(HERE / "assets/branch-study.svg", "assets/branch-study.svg")
    return output

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--listing", default=HERE / "listing.json", type=Path)
    parser.add_argument("--mcp", default=HERE / "mcp.json", type=Path)
    parser.add_argument("--output", default=HERE / "branch-study.zip", type=Path)
    args = parser.parse_args()
    try:
        print(build(args.listing, args.mcp, args.output))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.exit(1, f"Cannot build package: {exc}\n")
