"""Real Chromium proof of an installed stock form; no provider or owner data."""
import argparse
import json
import sqlite3
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

TITLE = "Practice form proof"
ACTION = "tori.form-proof.save"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--chromium", required=True)
    args = parser.parse_args()
    launcher = Path(__file__).with_name("stage04-form-proof-start.mts")
    process = subprocess.Popen(["node", "--disable-warning=ExperimentalWarning", str(launcher), str(args.assets.resolve())],
                               stdout=subprocess.PIPE, text=True)
    try:
        fixture = json.loads(process.stdout.readline())
        bootstrap = fixture["bootstrap"]
        parsed = urlsplit(bootstrap)
        assert parsed.hostname in {"localhost", "127.0.0.1"}
        origin = f"{parsed.scheme}://{parsed.netloc}"
        db = Path(fixture["directory"]) / "native-form-proof.sqlite"
        def records():
            with sqlite3.connect(f"file:{db}?mode=ro", uri=True) as con:
                return con.execute("SELECT day,note,run FROM practice ORDER BY rowid").fetchall()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            context = browser.new_context(viewport={"width": 1200, "height": 820})
            page = context.new_page()
            browser_errors = []
            page.on("pageerror", lambda error: browser_errors.append(str(error)))
            page.goto(bootstrap)
            def settings():
                page.get_by_role("button", name="Settings", exact=True).press("Enter")
                page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
                back = page.get_by_role("button", name="Back to extensions", exact=True)
                if back.is_visible():
                    back.press("Enter")
                page.locator("[data-extension='tori.form-proof']").press("Enter")
            def control(name):
                return page.get_by_role("button", name=name, exact=True)
            item = page.get_by_role("navigation", name="Workspace extensions").get_by_role("button", name=TITLE, exact=True)
            expect(item).to_have_count(0)
            settings()
            control("Review enable for " + TITLE).press("Enter")
            expect(page.get_by_role("heading", name="Enable " + TITLE + "?", exact=True)).to_be_visible()
            control("Approve enable").press("Enter")
            expect(item).to_be_visible(timeout=25000)
            control("Back to chat").press("Enter")
            with page.expect_response(lambda r: "/api/extensions/surfaces/" in r.url and r.request.method == "GET") as opened:
                item.press("Enter")
            assert opened.value.status == 200, opened.value.text()
            endpoint = opened.value.url
            projection = opened.value.json()
            assert "document" not in projection
            activation = projection["activation"]
            assert len(projection["nativeForm"]["plan"]["routes"]) == 1
            assert list(projection["nativeForm"]["plan"]["actions"]) == [ACTION]
            expect(page.get_by_role("heading", name="Fictional practice sample")).to_be_visible()
            form = page.locator("form.vict-form[data-surface='tori.form-proof.form-surface']")
            expect(form).to_be_visible()
            date = form.get_by_label("Practice date")
            note = form.get_by_label("Practice note")
            save = form.get_by_test_id("form-submit")
            save.press("Enter")
            expect(date).to_be_focused()
            assert not records()
            date.fill("2026-11-18")
            note.fill("Window light held detail in the hands.")
            with page.expect_response(lambda r: r.url == endpoint and r.request.method == "POST") as saved:
                save.press("Enter")
            assert saved.value.status == 200, saved.value.text()
            expect(form.get_by_test_id("action-success")).not_to_be_empty()
            body = saved.value.request.post_data_json
            assert body["command"]["input"] == {"day": "2026-11-18", "note": "Window light held detail in the hands."}
            accepted = records()
            assert len(accepted) == 1 and accepted[0][:2] == ("2026-11-18", "Window light held detail in the hands.") and accepted[0][2]
            def post(url, data):
                return context.request.post(url, headers={"origin": origin}, data=data)
            assert post(endpoint, body).status == 409
            forged = {**body, "command": {**body["command"], "actionId": "tori.other.save"}}
            assert post(endpoint, forged).status == 404
            assert post(endpoint, {**body, "command": {**body["command"], "permissions": [ACTION]}}).status == 404
            invalid = {**body, "command": {**body["command"], "requestId": "invalid-date", "input": {"day": "2026-02-30", "note": "Not saved"}}}
            assert post(endpoint, invalid).status == 422
            other = browser.new_context()
            assert other.request.get(endpoint).status == 401
            other.close()
            assert records() == accepted
            settings()
            control("Disable " + TITLE).press("Enter")
            expect(item).to_have_count(0)
            assert post(endpoint, body).status == 404
            assert records() == accepted
            settings()
            control("Enable " + TITLE).press("Enter")
            expect(item).to_be_visible()
            control("Back to chat").press("Enter")
            assert post(endpoint, body).status == 409
            page.set_viewport_size({"width": 390, "height": 780})
            with page.expect_response(lambda r: "/api/extensions/surfaces/" in r.url and r.request.method == "GET") as reopened:
                page.get_by_label("Open extension workspace").press("Enter")
                page.get_by_role("option", name=TITLE, exact=True).press("Enter")
            assert reopened.value.status == 200
            assert reopened.value.json()["activation"]["epoch"] != activation["epoch"]
            assert post(reopened.value.url, body).status == 409
            assert records() == accepted
            expect(form).to_be_visible()
            expect(date).to_have_value("")
            expect(note).to_have_value("")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            date.fill("2026-11-19")
            note.fill("Try the frame a little wider.")
            with page.expect_response(lambda r: r.url == reopened.value.url and r.request.method == "POST") as narrow:
                save.press("Enter")
            assert narrow.value.status == 200, narrow.value.text()
            expect(form.get_by_test_id("action-success")).not_to_be_empty()
            assert records()[:1] == accepted and len(records()) == 2
            both = records()
            page.reload()
            expect(form).to_be_visible()
            assert records() == both
            assert browser_errors == [], browser_errors
            print(json.dumps({"chromium": browser.version, "initialOccurrence": activation["selectionOccurrence"],
                              "initialEpoch": activation["epoch"], "resumedEpoch": reopened.value.json()["activation"]["epoch"],
                              "release": activation["releaseVersion"], "nativeRunIds": [row[2] for row in records()]}))
            browser.close()
    finally:
        process.terminate()
        process.wait(timeout=20)


if __name__ == "__main__":
    main()
