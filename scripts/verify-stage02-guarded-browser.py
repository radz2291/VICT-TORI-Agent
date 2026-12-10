"""Browser acceptance for one protected, generated Tori workspace across approvals."""
import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryFile, gettempdir
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--chromium")
parser.add_argument("--checkout", type=Path, default=Path(__file__).resolve().parents[1])
args = parser.parse_args()
root = args.checkout.resolve()
processes = []
generated = None

def start(log, directory=None, *, previous_stage=False):
    mode = "--resume-generated" if directory else "--fresh-generated"
    entry = "scripts/preview-stage02-guarded.mts"
    if previous_stage:
        assert not directory
        mode = "--fresh-disposable"
        entry = "scripts/preview-disposable-branch-tree.mts"
    cmd = ["node", "--disable-warning=ExperimentalWarning", entry,
           mode, "var/browser-build", *([directory] if directory else [])]
    proc = subprocess.Popen(cmd, cwd=root, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                            stderr=log, text=True)
    processes.append(proc)
    assert proc.stdout
    for line in proc.stdout:
        state = json.loads(line)
        if "bootstrap" in state:
            if directory:
                assert state["directory"] == directory, "Reopened a different workspace"
            return proc, state
    log.seek(0)
    raise AssertionError("Guarded Tori didn't open: " + log.read().decode())

def stop(proc):
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()

def settings(page):
    name = "Open settings" if page.viewport_size["width"] < 600 else "Settings"
    page.get_by_role("button", name=name, exact=True).press("Enter")
    page.get_by_role("tab", name="Extensions").press("Enter")
    expect(page.get_by_role("heading", name="Workspace extensions")).to_be_visible()

def inspect(page):
    response = page.request.get(urljoin(page.url, "/api/environment/extensions"))
    assert response.ok, response.status
    return response.json()

def extension_detail(page, title):
    if page.get_by_role("heading", name=title, exact=True).is_visible():
        return
    back = page.get_by_role("button", name="Back to extensions", exact=True)
    if back.is_visible():
        back.press("Enter")
    row = page.get_by_role("button", name=re.compile(r"^" + re.escape(title) + r"\b"))
    row.press("Enter")
    expect(page.get_by_role("heading", name=title, exact=True)).to_be_focused()


def approve(page, change, title, button_label=None):
    extension_detail(page, title)
    page.get_by_role("button", name=button_label or f"Review {change} for {title}").press("Enter")
    expect(page.get_by_text(re.compile(r"sha256:[a-f0-9]{64}"))).to_be_visible()
    page.get_by_role("button", name=f"Approve {change}").press("Enter")
    expect(page.get_by_role("status").filter(has_text=re.compile(r"Restart Tori"))).to_be_visible()
    assert inspect(page)["restartRequired"] is True

history = "Keep this chat through the protected release transition"

try:
    with TemporaryFile() as log, sync_playwright() as pw:
        proc, state = start(log, previous_stage=True)
        directory = state["directory"]
        generated = Path(directory)
        browser = pw.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
        desktop = browser.new_page(viewport={"width": 1200, "height": 830})
        mobile = browser.new_page(viewport={"width": 390, "height": 820})
        for page in (desktop, mobile):
            page.set_default_timeout(16000)

        def restart(page):
            global proc
            stop(proc)
            proc, reopened = start(log, directory)
            page.goto(reopened["bootstrap"])
            expect(page.get_by_text(history, exact=True)).to_be_visible()
            settings(page)
            assert not inspect(page).get("restartRequired")

        desktop.goto(state["bootstrap"])
        desktop.get_by_role("textbox").last.press_sequentially(history, delay=8)
        desktop.get_by_role("button", name="Send", exact=True).press("Enter")
        expect(desktop.get_by_text(history, exact=True)).to_be_visible()
        expect(desktop.get_by_text("Response complete", exact=True)).to_be_visible()
        assert desktop.request.get(urljoin(desktop.url, "/api/environment/extensions")).status == 404
        restart(desktop)
        approve(desktop, "enable", "Daily Brief")
        restart(desktop)
        extension_detail(desktop, "Daily Brief")
        expect(desktop.get_by_role("button", name="Run Daily Brief now")).to_be_enabled()
        approve(desktop, "enable", "Scheduled Job Check")
        restart(mobile)
        mobile.get_by_role("button", name="Back to chat").press("Enter")
        mobile.get_by_role("textbox").last.press_sequentially("Run Daily Brief", delay=8)
        mobile.get_by_role("button", name="Send", exact=True).press("Enter")
        expect(mobile.get_by_text("The Daily Brief request has settled.", exact=False)).to_be_visible(timeout=16000)
        assert len([row for row in inspect(mobile)["activity"]
                    if row["title"] == "Daily Brief" and row["status"] == "completed"]) == 1
        settings(mobile)
        expect(mobile.get_by_role("button", name="Run Daily Brief now")).to_have_count(0)
        extension_detail(mobile, "Scheduled Job Check")
        expect(mobile.get_by_role("button", name="Run Scheduled Job Check now")).to_be_enabled()
        extension_detail(mobile, "Daily Brief")
        expect(mobile.get_by_role("button", name="Run Daily Brief now")).to_be_enabled()
        mobile.get_by_role("button", name="Pause Daily Brief", exact=True).press("Enter")
        expect(mobile.get_by_role("button", name="Resume Daily Brief", exact=True)).to_be_enabled()
        mobile.get_by_role("button", name="Disable Daily Brief", exact=True).press("Enter")
        expect(mobile.get_by_role("button", name="Enable Daily Brief", exact=True)).to_be_visible()
        expect(mobile.get_by_role("button", name="Run Daily Brief now", exact=True)).to_have_count(0)
        restart(mobile)
        extension_detail(mobile, "Daily Brief")
        expect(mobile.get_by_role("button", name="Enable Daily Brief", exact=True)).to_be_visible()
        mobile.get_by_role("button", name="Enable Daily Brief", exact=True).press("Enter")
        expect(mobile.get_by_role("button", name="Resume Daily Brief", exact=True)).to_be_enabled()
        mobile.get_by_role("button", name="Run Daily Brief now", exact=True).press("Enter")
        expect(mobile.get_by_text("Run requested.", exact=False)).to_be_visible()
        approve(mobile, "upgrade", "Daily Brief")
        restart(mobile)
        extension_detail(mobile, "Daily Brief")
        expect(mobile.get_by_text("08:32 MYT daily", exact=True)).to_be_visible()
        expect(mobile.get_by_role("button", name="Resume Daily Brief", exact=True)).to_be_enabled()
        approve(mobile, "remove", "Daily Brief", button_label="Review removal of Daily Brief")
        restart(mobile)
        extension_detail(mobile, "Daily Brief")
        expect(mobile.get_by_role("button", name="Review enable for Daily Brief")).to_be_visible()
        extension_detail(mobile, "Scheduled Job Check")
        expect(mobile.get_by_role("button", name="Run Scheduled Job Check now")).to_be_enabled()
        mobile.get_by_role("button", name="Back to chat").press("Enter")
        later = "This is a new turn after guarded upgrade and removal"
        mobile.get_by_role("textbox").last.press_sequentially(later, delay=8)
        mobile.get_by_role("button", name="Send", exact=True).press("Enter")
        expect(mobile.get_by_text(later, exact=True)).to_be_visible()
        expect(mobile.get_by_text("Response complete", exact=True)).to_be_visible()
        assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
        mobile.get_by_role("button", name="Open activity", exact=True).press("Enter")
        expect(mobile.get_by_text("The generated rehearsal note is waiting.", exact=False).first).to_be_visible()
        print("PASS: prior Stage 1 protected chat and provider, two Settings approvals, exact cold restarts, mobile upgrade and removal, retained pause/history/Activity.")
finally:
    for proc in reversed(processes):
        stop(proc)
    if (generated and not generated.is_symlink() and generated.parent == Path(gettempdir()).resolve()
            and re.fullmatch(r'tori-guarded-tree-[a-f0-9]{24}', generated.name)):
        shutil.rmtree(generated, ignore_errors=True)
