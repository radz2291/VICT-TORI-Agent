"""Leaf UI check only: a typed, local fixture, not native/provider authority.

Build with vite.config.mts in this folder, then serve var/stage02-browser-test
on loopback port 5198. Set CHROMIUM to a working Chromium executable.
"""
import os
import re

from playwright.sync_api import expect, sync_playwright

URL = "http://127.0.0.1:5198/test/browser/stage02-ui/"

with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"),
        args=["--no-sandbox"],
    )
    for width in (1200, 390):
        page = browser.new_page(viewport={"width":width,"height":820})
        page.goto(URL)
        expect(page.get_by_role("heading", name="Tori chat")).to_be_visible()
        if width == 390:
            page.get_by_role("button", name="Open settings").press("Enter")
        else:
            page.get_by_role("button", name="Settings", exact=True).press("Enter")
        page.get_by_role("tab",name="Extensions").press("Enter")
        expect(page.get_by_role("heading", name="Workspace extensions")).to_be_visible()
        page.get_by_role("button",name="Review enable for Daily Brief").press("Enter")
        heading = page.get_by_role("heading",name="Enable Daily Brief?")
        expect(heading).to_be_focused()
        expect(page.get_by_text("release-exact-candidate")).to_be_visible()
        expect(page.get_by_text(re.compile("sha256:a{64}"))).to_be_visible()
        page.get_by_role("button",name="Withdraw").press("Enter")
        expect(page.get_by_role("button",name="Review enable for Daily Brief")).to_be_focused()
        page.get_by_role("button",name="Review enable for Daily Brief").press("Enter")
        page.get_by_role("button",name="Approve enable").press("Enter")
        page.get_by_role("button",name="Pause Daily Brief",exact=True).press("Enter")
        expect(page.get_by_role("button",name="Run Daily Brief now")).to_be_enabled()
        page.get_by_role("button",name="Resume Daily Brief",exact=True).press("Enter")
        page.get_by_role("button",name="Run Daily Brief now").press("Enter")
        expect(page.get_by_role("alert").get_by_text("Could not confirm that the run started.", exact=False)).to_be_visible()
        if width == 390:
            page.get_by_role("button", name="Open activity").press("Enter")
        else:
            page.get_by_role("button", name="Activity", exact=True).press("Enter")
        expect(page.get_by_role("heading",name="Activity",exact=True)).to_be_focused()
        expect(page.get_by_text("Outcome unknown",exact=True)).to_be_visible()
        expect(page.get_by_text("Completed",exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.get_by_role("button",name="Back to chat").press("Enter")
        expect(page.get_by_role("heading",name="Tori chat")).to_be_visible()
        print(f"PASS: Stage 02 UI fixture at {width}px")
        page.close()
