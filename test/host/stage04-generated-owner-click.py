"""Use the real Settings review controls on the exact generated package host."""
import json
import sys
from playwright.sync_api import expect, sync_playwright

spec = json.load(sys.stdin)
endpoint = "/api/environment/extension-review"
text = "Approve installation" if spec["kind"] == "install" else "Approve rollback"
expected = "Extension installed." if spec["kind"] == "install" else "Previous release restored."
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=spec["chromium"], args=["--no-sandbox"])
    try:
        page = browser.new_page(viewport={"width": 390, "height": 820})
        page.goto(spec["bootstrap"])
        page.get_by_role("button", name="Open settings", exact=True).press("Enter")
        page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
        card = page.get_by_role("region", name="Built extension review")
        expect(card.get_by_text(spec["candidateId"] + " · revision 1")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        with page.expect_response(lambda response: endpoint in response.url and response.request.method == "POST") as decision:
            card.get_by_role("button", name=text, exact=True).press("Enter")
        response = decision.value
        assert set(response.request.post_data_json) == {"id", "hash"}
        assert response.status == 200, response.text()
        expect(card.get_by_role("status")).to_have_text(expected)
        print(json.dumps(response.json()))
    finally:
        browser.close()
