"""Installed native auth and actual stock List; synthetic practice records only."""
import argparse
import json
import subprocess
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--chromium", required=True)
    args = parser.parse_args()
    launcher = Path(__file__).with_name("stage04-record-projection-start.mts")
    process = subprocess.Popen(
        ["node", "--disable-warning=ExperimentalWarning", str(launcher), str(args.assets.resolve())],
        stdout=subprocess.PIPE, text=True,
    )
    try:
        bootstrap = json.loads(process.stdout.readline())["bootstrap"]
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            context = browser.new_context(viewport={"width": 1200, "height": 820})
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(bootstrap)
            title = "Practice form proof"

            def button(name):
                return page.get_by_role("button", name=name, exact=True)

            def settings():
                button("Settings").press("Enter")
                page.get_by_role("tab", name="Extensions").press("Enter")
                back = button("Back to extensions")
                if back.is_visible():
                    back.press("Enter")
                page.locator("[data-extension='tori.form-proof']").press("Enter")

            entry = page.get_by_role("navigation", name="Workspace extensions").get_by_role("button", name=title)
            settings()
            button("Review enable for " + title).press("Enter")
            button("Approve enable").press("Enter")
            expect(entry).to_be_visible(timeout=25000)
            button("Back to chat").press("Enter")
            with page.expect_response(lambda r: "/api/extensions/surfaces/" in r.url and r.request.method == "GET") as opened:
                entry.press("Enter")
            endpoint = opened.value.url
            assert opened.value.status == 200
            form = page.locator("form.vict-form")
            records = page.get_by_role("region", name="Saved records")
            expect(records.get_by_text("No saved records yet.")).to_be_visible()
            for day, note in [("2026-12-08", "Safe synthetic note A"), ("2026-12-09", "Safe synthetic note B")]:
                form.get_by_label("Practice date").fill(day)
                form.get_by_label("Practice note").fill(note)
                form.get_by_test_id("form-submit").press("Enter")
                expect(records.locator(".vict-list").get_by_text(note, exact=True)).to_be_visible()
                expect(records.get_by_role("heading", name=day, exact=True)).to_be_visible()
            assert context.request.get(endpoint + "?cursor=garbage").status == 404
            assert context.request.get(endpoint + "?cursor=1&cursor=2").status == 404
            assert context.request.get(endpoint + "?workspaceId=test-other").status == 404
            assert browser.new_context().request.get(endpoint).status == 401
            button("Next records").press("Enter")
            expect(records.get_by_text("Safe synthetic note A", exact=True)).to_be_visible()
            expect(records.get_by_text("Safe synthetic note B", exact=True)).to_have_count(0)
            button("Previous records").press("Enter")
            expect(records.get_by_text("Safe synthetic note B", exact=True)).to_be_visible()
            settings()
            button("Disable " + title).press("Enter")
            expect(entry).to_have_count(0)
            assert context.request.get(endpoint + "?cursor=2").status == 404
            settings()
            button("Enable " + title).press("Enter")
            expect(entry).to_be_visible()
            button("Back to chat").press("Enter")
            assert context.request.get(endpoint + "?cursor=2").status == 409
            page.set_viewport_size({"width": 390, "height": 780})
            page.get_by_label("Open extension workspace").press("Enter")
            page.get_by_role("option", name=title, exact=True).press("Enter")
            expect(records.get_by_text("Safe synthetic note B", exact=True)).to_be_visible()
            button("Next records").press("Enter")
            expect(records.get_by_text("Safe synthetic note A", exact=True)).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert errors == [], errors
            print(json.dumps({"stock": "List", "chromium": browser.version, "twoPages": True, "disable": 404, "stale": 409, "noOverflow390": True}))
            browser.close()
    finally:
        process.terminate()
        process.wait(timeout=20)


if __name__ == "__main__":
    main()
