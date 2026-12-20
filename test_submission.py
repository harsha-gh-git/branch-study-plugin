import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
from submission.build_submission import build

class SubmissionTests(unittest.TestCase):
    def test_package_contents(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            listing = {"developerName": "Test Publisher", "version": "1.0.0"}
            for key in ("websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL", "demoRecordingURL"):
                listing[key] = "https://publisher.test/" + key
            (root / "listing.json").write_text(json.dumps(listing))
            (root / "mcp.json").write_text(json.dumps({"mcpServers":{"branch-study":{"type":"streamable-http","url":"https://publisher.test/mcp"}}}))
            output = build(root / "listing.json", root / "mcp.json", root / "plugin.zip")
            with ZipFile(output) as archive:
                self.assertEqual(set(archive.namelist()), {"plugin.json", "mcp.json", "assets/branch-study.svg"})
                manifest = json.loads(archive.read("plugin.json"))
                cases = manifest["extensions"]["com.openai"]["review"]["test_cases"]
                self.assertEqual(len(cases["positive"]), 5)
                self.assertEqual(len(cases["negative"]), 3)

    def test_missing_publisher_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "listing.json").write_text("{}")
            with self.assertRaisesRegex(ValueError, "developerName"):
                build(root / "listing.json", root / "mcp.json", root / "plugin.zip")

if __name__ == "__main__":
    unittest.main()
