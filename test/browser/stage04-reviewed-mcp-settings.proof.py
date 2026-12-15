"""Real ordinary Tori Extensions UI, exact hardened fixture only."""
from pathlib import Path
from urllib.parse import urlsplit
import json
import os
import subprocess
import tempfile
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[2]
title = "Fictional MCP read"
endpoint = "/api/environment/extensions"

with tempfile.TemporaryDirectory(prefix="fictional-mcp-settings-browser-") as directory, sync_playwright() as p:
    scratch = Path(directory)
    (scratch / "workspace").mkdir(mode=0o700)
    key = scratch / "fixture.key"
    key.write_bytes(os.urandom(32))
    key.chmod(0o600)
    config = scratch / "fixture.json"
    config.write_text(json.dumps({"settings": {"workspaceDirectory": str(scratch / "workspace"),
        "assetsDirectory": str(root / "var/browser-build"), "vaultKeyFile": str(key)}}))
    with tempfile.TemporaryFile() as diagnostics:
        host = subprocess.Popen(["node", "test/host/stage04-reviewed-mcp-browser-fixture.mts", str(config)],
            cwd=root, stdout=subprocess.PIPE, stderr=diagnostics, text=True)
        browser = None
        try:
            start = host.stdout.readline()
            if not start:
                diagnostics.seek(0)
                raise RuntimeError(diagnostics.read().decode()[-3000:])
            url = json.loads(start)["bootstrap"]
            parsed = urlsplit(url)
            assert parsed.scheme == "http" and parsed.hostname == "127.0.0.1"
            origin = f"{parsed.scheme}://{parsed.netloc}"
            browser = p.chromium.launch(executable_path=os.environ["CHROMIUM_PATH"], args=["--no-sandbox"])
            page = browser.new_page(viewport={"width": 1280, "height": 900})
            page.set_default_timeout(10000)
            page.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).netloc == parsed.netloc else route.abort())
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url)
            page.get_by_role("button", name="Settings", exact=True).click()
            page.get_by_role("tab", name="Extensions", exact=True).click()
            page.locator("[data-extension='tori.mcp-fictional-reviewed-pilot']").click()
            panel = page.get_by_role("region", name="Fictional MCP connection", exact=True)
            expect(panel).to_have_count(0)
            page.get_by_role("button", name=f"Review enable for {title}").click()
            page.get_by_role("button", name="Approve enable", exact=True).click()
            expect(panel).to_be_visible()
            expect(panel).to_contain_text("No connection is approved")
            expect(panel.get_by_role("textbox")).to_have_count(0)
            panel.get_by_role("button", name="Review Fixture A", exact=True).click()
            expect(panel.get_by_role("heading", name="Review Fixture A: local process", exact=True)).to_be_focused()
            expect(panel).to_contain_text("No connection is approved")
            expect(panel).to_contain_text("Connection fingerprint")
            expect(panel).to_contain_text("MCP 2026-07-28")
            panel.get_by_role("button", name="Approve Fixture A: local process", exact=True).click()
            expect(panel.get_by_role("heading", name="Fictional MCP connection", exact=True)).to_be_focused()
            expect(page.get_by_role("status").filter(has_text="separate grant")).to_be_visible()
            state = page.request.get(origin + endpoint).json()["reviewedMcp"]
            assert state["active"]["target"] == "a" and state["active"]["revision"] == 1
            panel.get_by_role("button", name="Review Fixture B", exact=True).click()
            expect(panel.get_by_role("heading", name="Review Fixture B: local loopback", exact=True)).to_be_focused()
            stale = page.request.get(origin + endpoint).json()["reviewedMcp"]["pending"]["nonce"]
            competing = page.request.post(origin + endpoint, headers={"Origin": origin},
                data={"kind": "prepare-reviewed-mcp", "expectedRevision": 1, "target": "b"})
            assert competing.ok and competing.json()["reviewedMcp"]["pending"]["nonce"] != stale
            panel.get_by_role("button", name="Approve Fixture B: local loopback", exact=True).click()
            expect(page.get_by_role("alert")).to_contain_text("connection review is stale")
            assert page.request.get(origin + endpoint).json()["reviewedMcp"]["active"]["target"] == "a"
            panel.get_by_role("button", name="Approve Fixture B: local loopback", exact=True).click()
            expect(panel.get_by_role("heading", name="Fictional MCP connection", exact=True)).to_be_focused()
            state = page.request.get(origin + endpoint).json()["reviewedMcp"]
            assert state["active"]["target"] == "b" and state["active"]["revision"] == 2
            tools = page.request.get(origin + "/api/environment/tools").json()["tools"]
            assert next(row for row in tools if row["id"] == "tori.mcp-fictional-reviewed-pilot.read-checklist")["grantedProfileIds"] == []
            page.get_by_role("button", name=f"Disable {title}", exact=True).click()
            expect(panel).to_have_count(0)
            expect(page.get_by_role("button", name=f"Enable {title}", exact=True)).to_be_visible()
            assert not errors, errors
            print(json.dumps({"chromium": True, "enableRequired": True, "fictionalClosedTargets": True,
                "previewFocus": True, "exactApprove": True, "activeRevision": 2, "staleReviewRefused": True,
                "grantStillAbsent": True, "hiddenOnDisable": True, "externalNetwork": False, "nativeRunAttempted": False}))
        finally:
            if browser:
                browser.close()
            host.terminate()
            try:
                host.wait(timeout=10)
            except subprocess.TimeoutExpired:
                host.kill()
                host.wait()
