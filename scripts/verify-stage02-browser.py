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
    expect(page.get_by_role("heading", name="Workspace extensions")).to_be_visible()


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


try:
    with TemporaryFile() as log, sync_playwright() as pw:
        process, workspace = start(log)
        browser = pw.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
        page = browser.new_page(viewport={"width":1200,"height":830})
        page.set_default_timeout(9000)
        page.goto(workspace["bootstrap"])
        open_settings(page)
        enable(page, "Daily Brief")
        enable(page, "Scheduled Job Check")
        extension_detail(page, "Daily Brief")
        page.get_by_role("button", name="Pause Daily Brief", exact=True).press("Enter")
        expect(page.get_by_role("button", name="Resume Daily Brief", exact=True)).to_be_visible()
        page.get_by_role("button", name="Run Daily Brief now").press("Enter")
        expect(page.get_by_text("Run requested.", exact=False)).to_be_visible()
        open_activity(page)
        expect(page.get_by_text("The generated rehearsal note is waiting.", exact=False)).to_be_visible()
        page.get_by_role("button", name="Back to chat").press("Enter")
        draft = page.get_by_role("textbox").last
        draft.press_sequentially("Run Daily Brief", delay=20)
        page.get_by_role("button", name="Send", exact=True).press("Enter")
        expect(page.get_by_text("Response complete", exact=True)).to_be_visible(timeout=15000)
        seen=[row for row in inspect_view(page)["activity"] if row["title"] == "Daily Brief"]
        assert len(seen)==2, (len(seen),page.request.get(urljoin(page.url,"/api/workspace")).json().get("run"))

        stop(process)
        process, restart = start(log, workspace["directory"])
        mobile = browser.new_page(viewport={"width":390,"height":820})
        mobile.set_default_timeout(10000)
        mobile.goto(restart["bootstrap"])
        expect(mobile.get_by_text("Run Daily Brief", exact=True)).to_be_visible()
        open_settings(mobile, mobile=True)
        extension_detail(mobile, "Scheduled Job Check")
        expect(mobile.get_by_role("button", name="Run Scheduled Job Check now")).to_be_enabled()
        extension_detail(mobile, "Daily Brief")
        expect(mobile.get_by_role("button", name="Resume Daily Brief", exact=True)).to_be_enabled()
        mobile.get_by_role("button", name="Review upgrade for Daily Brief").press("Enter")
        expect(mobile.get_by_role("heading", name="Upgrade Daily Brief?")).to_be_focused()
        mobile.get_by_role("button", name="Approve upgrade").press("Enter")
        expect(mobile.get_by_text("08:32 MYT daily", exact=True)).to_be_visible()
        expect(mobile.get_by_role("button", name="Resume Daily Brief", exact=True)).to_be_enabled()
        mobile.get_by_role("button", name="Review removal of Daily Brief").press("Enter")
        mobile.get_by_role("button", name="Approve remove").press("Enter")
        expect(mobile.get_by_role("button", name="Review enable for Daily Brief")).to_be_visible(timeout=15000)
        assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
        open_activity(mobile, mobile=True)
        expect(mobile.get_by_text("The generated rehearsal note is waiting.", exact=False).first).to_be_visible()
        mobile.get_by_role("button", name="Back to chat").press("Enter")
        expect(mobile.get_by_text("Run Daily Brief", exact=True)).to_be_visible()
        assert len([row for row in inspect_view(mobile)["activity"] if row["title"] == "Daily Brief"]) == 2
        print("PASS: installed Tori desktop and 390px keyboard walkthrough, actual approval, Settings/shared chat action, restart, upgrade, removal, and retained Activity/history.")
finally:
    for p in reversed(processes):
        stop(p)
