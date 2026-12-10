"""Actual Settings / Extensions and native VICT Operator, fictional disposable workspace only."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("--chromium")
args=parser.parse_args()
root = Path(__file__).resolve().parents[2]
endpoint = "/api/environment/extension-review"
with tempfile.TemporaryFile() as errors, sync_playwright() as pw:
    host = subprocess.Popen(["node", "--disable-warning=ExperimentalWarning",
                             "test/host/stage04-operator-review-ui-fixture.mts"],
                            cwd=root, text=True, stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, stderr=errors)
    def command(action):
        host.stdin.write(action + "\n")
        host.stdin.flush()
        line = host.stdout.readline()
        if not line:
            errors.seek(0)
            raise AssertionError(errors.read().decode())
        return json.loads(line)
    def post(page, action, status):
        with page.expect_response(lambda r: endpoint in r.url and r.request.method == "POST") as done:
            page.get_by_role("button", name=action, exact=True).press("Enter")
        assert done.value.status == status
        assert set(done.value.request.post_data_json) == {"id", "hash"}

    try:
        line = host.stdout.readline()
        if not line:
            errors.seek(0)
            raise AssertionError(errors.read().decode())
        fixture = json.loads(line)
        browser = pw.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
        page = browser.new_page(viewport={"width": 390, "height": 820})
        def settings():
            page.get_by_role("button", name="Open settings", exact=True).press("Enter")
            page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
        page.goto(fixture["bootstrap"])
        settings()
        card = page.get_by_role("region", name="Built extension review")
        expect(card.get_by_text("fictional-film-log · revision 1")).to_be_visible()
        for value in ["fixture.practice.save", "release-b", "newSurface", "recordType"]:
            expect(card.get_by_text(value, exact=False)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert command("history") == {"mounted": 0, "selections": [1]}
        command("change")
        post(page, "Approve installation", 409)
        expect(card.get_by_role("status")).to_have_text("This review is no longer current. Check the refreshed details before approving anything.")
        expect(card.get_by_role("status")).to_be_focused()
        expect(card.get_by_role("button", name="Approve installation")).to_have_count(0)
        assert command("history") == {"mounted": 0, "selections": [1]}
        command("prepare")
        page.get_by_role("button", name="Refresh", exact=True).press("Enter")
        expect(card.get_by_role("button", name="Approve installation")).to_be_enabled()
        post(page, "Approve installation", 200)
        expect(card.get_by_role("status")).to_have_text("Extension installed.")
        expect(card.get_by_role("button", name="Approve installation")).to_have_count(0)
        assert command("history") == {"mounted": 1, "selections": [1, 2]}
        command("advance")
        page.reload()
        settings()
        post(page, "Approve installation", 200)
        expect(card.get_by_role("status")).to_have_text("That review was already recorded. It did not change the current release.")
        assert command("history") == {"mounted": 1, "selections": [1, 2, 3]}
        command("prepare")
        command("failMount")
        page.get_by_role("button", name="Refresh", exact=True).press("Enter")
        expect(card.get_by_role("button", name="Approve installation")).to_be_enabled()
        post(page, "Approve installation", 503)
        expect(card.get_by_role("status")).to_have_text("The release was selected but is not running. Do not approve it again. Check the current workspace before continuing.")
        expect(card.get_by_role("button", name="Approve installation")).to_have_count(0)
        assert command("history") == {"mounted": 1, "selections": [1, 2, 3, 4]}
        browser.close()
    finally:
        if host.poll() is None:
            host.stdin.write("close\n")
            host.stdin.flush()
            try:
                host.wait(timeout=10)
            except subprocess.TimeoutExpired:
                host.kill()
                host.wait()
