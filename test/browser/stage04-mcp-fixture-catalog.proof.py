"""Real ordinary Extensions Settings; fixed synthetic diagnostic connections only."""
from pathlib import Path
from urllib.parse import urlsplit
import json, os, subprocess, tempfile
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(prefix="fictional-mcp-catalog-browser-") as directory, sync_playwright() as p:
    scratch = Path(directory)
    (scratch / "workspace").mkdir(mode=0o700)
    key = scratch / "fixture.key"
    key.write_bytes(os.urandom(32))
    key.chmod(0o600)
    fixture = scratch / "fixture.json"
    fixture.write_text(json.dumps({"settings": {"workspaceDirectory": str(scratch / "workspace"),
        "assetsDirectory": str(root / "var/browser-build"), "vaultKeyFile": str(key)}}))
    with tempfile.TemporaryFile() as diagnostics:
        host = subprocess.Popen(["node", "test/host/stage04-reviewed-mcp-browser-fixture.mts", str(fixture)],
            cwd=root, stdout=subprocess.PIPE, stderr=diagnostics, text=True)
        browser = None
        try:
            start = host.stdout.readline()
            if not start:
                diagnostics.seek(0)
                raise RuntimeError(diagnostics.read().decode()[-3000:])
            url = json.loads(start)["bootstrap"]
            server = urlsplit(url)
            assert server.scheme == "http" and server.hostname == "127.0.0.1"
            browser = p.chromium.launch(executable_path=os.environ["CHROMIUM_PATH"], args=["--no-sandbox"])
            page = browser.new_page(viewport={"width": 1280, "height": 920})
            page.set_default_timeout(12000)
            page.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).netloc == server.netloc else route.abort())
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url)
            page.get_by_role("button", name="Settings", exact=True).click()
            page.get_by_role("tab", name="Extensions", exact=True).click()
            page.locator("[data-extension='tori.mcp-fictional-reviewed-pilot']").click()
            panel = page.get_by_role("region", name="Fictional MCP connection catalog", exact=True)
            expect(panel).to_have_count(0)
            page.get_by_role("button", name="Review enable for Fictional MCP read", exact=True).click()
            page.get_by_role("button", name="Approve enable", exact=True).click()
            expect(panel).to_be_visible()
            assert panel.get_by_role("textbox").count() == 0
            a = panel.get_by_role("article", name="Fictional local process", exact=True)
            b = panel.get_by_role("article", name="Fictional local loopback", exact=True)
            for card, title in [(a, "Fictional local process"), (b, "Fictional local loopback")]:
                card.get_by_role("button", name="Review " + title, exact=True).click()
                expect(card).to_contain_text("Descriptor fingerprint")
                expect(card).to_contain_text("none@1 (no credentials)")
                card.get_by_text("Reviewed input and result schemas", exact=True).click()
                expect(card.get_by_text('"additionalProperties": false', exact=False)).to_be_visible()
                card.get_by_role("button", name="Approve " + title, exact=True).click()
                expect(card).to_contain_text("Approved · Revision 1")
                expect(card.get_by_text("Last successful test", exact=False)).to_have_count(0)
                card.get_by_role("button", name="Test " + title, exact=True).click()
                expect(card.get_by_text("Last successful test · MCP 2026-07-28 · Revision 1", exact=True)).to_be_visible(timeout=20000)
            b.get_by_role("button", name="Disconnect Fictional local loopback", exact=True).click()
            expect(b).to_contain_text("Disconnected · Revision 2")
            expect(b.get_by_text("Last successful test", exact=False)).to_have_count(0)
            expect(a.get_by_text("Last successful test", exact=False)).to_be_visible()
            page.get_by_role("button", name="Disable Fictional MCP read", exact=True).click()
            expect(panel).to_have_count(0)
            assert not errors, errors
            print(json.dumps({"chromiumOrdinarySettings": True, "closedTrustedEntries": 2, "explicitDiagnosticOnly": True,
                "independentDisconnect": True, "hiddenOutsideEnabledFixture": True, "externalNetwork": False}))
        finally:
            if browser:
                browser.close()
            host.terminate()
            try:
                host.wait(timeout=10)
            except subprocess.TimeoutExpired:
                host.kill()
                host.wait()
