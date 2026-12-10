"""End-to-end on the built Stage 02 Tori lane; explicitly generated data/model."""
import argparse
import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryFile
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--chromium", help="Optional installed executable.")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
processes = []


def start(log, directory=None):
    flag = "--resume-generated" if directory else "--fresh-generated"
    args = [flag, "var/browser-build", *([directory] if directory else [])]
    proc = subprocess.Popen(
        ["node", "--disable-warning=ExperimentalWarning", "scripts/preview-stage02-extensions.mts", *args],
        cwd=root, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=log, text=True,
    )
    processes.append(proc)
    assert proc.stdout
    for line in proc.stdout:
        result = json.loads(line)
        if "bootstrap" in result:
            return proc, result
    log.seek(0)
    raise AssertionError("Generated Tori did not open: " + log.read().decode())


def stop(p):
    if p.poll() is None:
        p.terminate()
        try:
            p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()


def open_settings(page, mobile=False):
    title = "Open settings" if mobile else "Settings"
    page.get_by_role("button", name=title, exact=True).press("Enter")
    page.get_by_role("tab", name="Extensions").press("Enter")
    expect(page.get_by_role("tabpanel", name="Extensions")).to_be_visible()


def open_activity(page, mobile=False):
    page.get_by_role("button", name="Open activity" if mobile else "Activity", exact=True).press("Enter")
    expect(page.get_by_role("heading", name="Activity", exact=True)).to_be_visible()


def extension_detail(page, title):
    if page.get_by_role("heading", name=title, exact=True).is_visible():
        return
    back = page.get_by_role("button", name="Back to extensions", exact=True)
    if back.is_visible():
        back.press("Enter")
    row = page.get_by_role("button", name=re.compile(r"^" + re.escape(title) + r"\b"))
    row.press("Enter")
    expect(page.get_by_role("heading", name=title, exact=True)).to_be_focused()


def enable(page, title):
    extension_detail(page, title)
    page.get_by_role("button", name="Review enable for " + title).press("Enter")
    expect(page.get_by_role("heading", name="Enable " + title + "?")).to_be_focused()
    expect(page.get_by_text(re.compile(r"sha256:[a-f0-9]{64}"))).to_be_visible()
    page.get_by_role("button", name="Approve enable").press("Enter")
    expect(page.get_by_role("button", name="Run " + title + " now")).to_be_enabled(timeout=15000)


def inspect_view(page):
    return page.request.get(urljoin(page.url,"/api/environment/extensions")).json()


title = "Desk Pulse"
ext_id = "tori.desk-pulse"
summary = "Fictional desk: ready; no handoff pending."

def rows(page):
    return [r for r in inspect_view(page)["activity"] if r["title"] == title]

def denied(page):
    info = inspect_view(page)
    url = urljoin(page.url, "/api/environment/extensions")
    origin = re.match(r"https?://[^/]+", url).group()
    res = page.request.post(url, headers={"Origin": origin}, data={
        "kind": "run", "extensionId": ext_id, "expectedRevision": info["revision"]})
    assert res.status == 403 and res.json() == {"error": "DENIED"}, (res.status, res.text())
    return res.status

try:
    with TemporaryFile() as log, sync_playwright() as pw:
        process, workspace = start(log)
        browser = pw.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
        page = browser.new_page(viewport={"width":1200,"height":830})
        page.set_default_timeout(12000)
        page.goto(workspace["bootstrap"])
        open_settings(page)
        assert denied(page) == 403
        enable(page, title)
        expect(page.get_by_role("button",name="Pause Desk Pulse")).to_have_count(0)
        page.get_by_role("button", name="Run Desk Pulse now").press("Enter")
        expect(page.get_by_text("Run requested.", exact=False)).to_be_visible()
        open_activity(page)
        expect(page.get_by_text(summary, exact=True)).to_be_visible()
        first = rows(page)
        assert len(first) == 1 and first[0]["status"] == "completed" and first[0]["runId"]
        print("actual browser Activity:", json.dumps(first[0]))
        page.get_by_role("button", name="Back to chat").press("Enter")
        open_settings(page)
        extension_detail(page,title)
        page.get_by_role("button", name="Disable Desk Pulse", exact=True).press("Enter")
        expect(page.get_by_role("button", name="Enable Desk Pulse", exact=True)).to_be_enabled()
        expect(page.get_by_role("button", name="Run Desk Pulse now")).to_have_count(0)
        assert denied(page) == 403 and rows(page) == first
        print("disabled replay: HTTP 403 DENIED with no new Activity")
        stop(process)
        process,restart = start(log,workspace["directory"])
        mobile = browser.new_page(viewport={"width":390,"height":820})
        mobile.goto(restart["bootstrap"])
        open_settings(mobile,mobile=True)
        extension_detail(mobile,title)
        expect(mobile.get_by_role("button", name="Enable Desk Pulse", exact=True)).to_be_enabled()
        assert denied(mobile) == 403 and rows(mobile) == first
        mobile.get_by_role("button", name="Enable Desk Pulse", exact=True).press("Enter")
        expect(mobile.get_by_role("button", name="Run Desk Pulse now")).to_be_enabled()
        assert rows(mobile) == first
        open_activity(mobile,mobile=True)
        expect(mobile.get_by_text(summary, exact=True)).to_be_visible()
        assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print("PASS: clean generated installed app desktop and 390px; selected native run, durable Activity, disable/refusal across restart and no replay on re-enable.")
finally:
    for p in reversed(processes):
        stop(p)
