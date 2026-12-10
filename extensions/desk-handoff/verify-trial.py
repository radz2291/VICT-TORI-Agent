"""Exercise the actual installed workspace and normal Settings, never a mock."""
import argparse
from contextlib import contextmanager
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import urljoin
from playwright.sync_api import expect, sync_playwright

TITLE = "Desk Handoff"
ID = "tori.desk-handoff"
SAMPLE = "Call the bookshop before 6 pm"

@contextmanager
def host(data, assets, resume=False):
    start = Path(__file__).with_name("start-trial.mts")
    child = subprocess.Popen(["node", str(start), data, str(assets), *(["resume"] if resume else [])], stdout=subprocess.PIPE, text=True)
    try:
        line = child.stdout.readline()
        assert line, "Isolated host did not start"
        yield json.loads(line)
    finally:
        child.terminate()
        child.wait(20)

def extension(page):
    return page.get_by_role("navigation", name="Workspace extensions").get_by_role("button", name=TITLE, exact=True)

def settings(page):
    page.get_by_role("button", name="Settings", exact=True).press("Enter")
    page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
    back = page.get_by_role("button", name="Back to extensions", exact=True)
    if back.is_visible():
        back.press("Enter")
    page.locator("[data-extension]").filter(has=page.get_by_text(TITLE, exact=True)).press("Enter")

def surface_receipt(page):
    workspace = page.request.get("/api/workspace")
    assert workspace.ok
    surface = next(row for row in workspace.json()["extensionSurfaces"] if row["activation"]["extensionId"] == ID)
    act = surface["activation"]
    path = f'/api/extensions/surfaces/{ID}/{surface["id"]}/{act["selectionOccurrence"]}/{act["epoch"]}'
    response = page.request.get(path)
    assert response.ok
    doc = response.json()["document"]
    assert doc["plan"]["documentId"] == ID + ".notes"
    assert doc["plan"]["diagnostics"] == []
    return path, act, doc["release"]

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--chromium", required=True)
    p.add_argument("--assets", required=True, type=Path)
    p.add_argument("--evidence", required=True, type=Path)
    args = p.parse_args()
    args.evidence.mkdir(parents=True, exist_ok=True)
    assets = args.assets.resolve()
    draft = "An unsent fictional note."
    with TemporaryDirectory(prefix="tori-desk-handoff-") as data, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
        print("Chromium", browser.version)
        with host(data, assets) as started:
            bootstrap = started["bootstrap"]
            page = browser.new_page(base_url=bootstrap,viewport={"width": 1200, "height": 820})
            page.goto(bootstrap)
            composer = page.locator(".chat-page textarea").last
            expect(composer).to_be_visible()
            composer.fill(draft)
            extension(page).press("Enter")
            expect(page.locator("main h1")).to_have_text(TITLE)
            expect(page.locator("main h1")).to_be_focused()
            expect(page.get_by_role("heading", name="First check", exact=True)).to_be_visible()
            expect(page.get_by_text(SAMPLE, exact=False)).to_be_visible()
            expect(page.get_by_role("listitem").filter(has_text="Meeting Room B")).to_be_visible()
            page.screenshot(path=args.evidence / "desktop.png")
            old_path, activation, release = surface_receipt(page)
            print(json.dumps({"initialActivation": activation, "documentRelease": release}))
            info = started["inspection"]
            assert info["appVersion"] == release["applicationVersion"]
            print("Installed inspection:", info["appVersion"], info["structureDigest"])
            serialized = json.dumps(info)
            assert ID + ".workspace" in serialized and ID + ".notes" in serialized
            for field in ("releaseVersion", "selectionOccurrence"):
                assert str(activation[field]) in serialized
            assert page.request.post(old_path, headers={"Origin": urljoin(page.url,"/").rstrip("/")}, data={"activation":activation,"command":{}}).status == 405
            page.set_viewport_size({"width": 390, "height": 820})
            expect(page.get_by_text(SAMPLE, exact=False)).to_be_visible()
            page.screenshot(path=args.evidence / "narrow.png")
            copy = page.locator("[data-extension-surface] p").filter(has_text=SAMPLE)
            expect(copy).to_have_count(1)
            box = copy.evaluate("(node) => ({left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right,width:node.getBoundingClientRect().width})")
            assert 0 <= box["left"] < box["right"] <= 390.5 and box["width"] > 0, box
            page.set_viewport_size({"width": 1200, "height": 820})
            settings(page)
            page.get_by_role("button", name="Disable " + TITLE, exact=True).press("Enter")
            expect(extension(page)).to_have_count(0)
            expect(page.get_by_text(TITLE+" was turned off.", exact=False)).to_be_visible()
            expect(composer).to_have_value(draft)
            expect(page.locator("main h1")).to_be_focused()
            assert page.request.get(old_path).status == 404
            page.screenshot(path=args.evidence / "disabled.png")
            page.close()
        with host(data, assets, resume=True) as started:
            bootstrap = started["bootstrap"]
            page = browser.new_page(base_url=bootstrap,viewport={"width": 1200,"height": 820})
            page.goto(bootstrap)
            expect(extension(page)).to_have_count(0)
            assert page.request.get(old_path).status == 404
            settings(page)
            page.get_by_role("button", name="Enable " + TITLE, exact=True).press("Enter")
            expect(extension(page)).to_be_visible()
            expect(page.locator("main h1")).to_have_text("Settings")
            extension(page).press("Enter")
            expect(page.get_by_text(SAMPLE, exact=False)).to_be_visible()
            new_path, new_activation, _ = surface_receipt(page)
            assert new_path != old_path and new_activation["epoch"] != activation["epoch"]
            assert page.request.get(old_path).status == 409
            browser.close()
    print("PASS: installed stock document at desktop and narrow widths; ordinary Settings disable, chat draft and focus recovery, disabled host restart, re-enable, and stale-route refusal.")

if __name__ == "__main__":
    main()
