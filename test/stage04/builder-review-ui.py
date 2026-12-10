"""Disposable, ordinary Chromium user entry and exact Settings approval."""
import json
import re
import sys
from playwright.sync_api import expect, sync_playwright

cfg = json.load(sys.stdin)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=cfg["chromium"])
    page = browser.new_page(viewport={"width": 390, "height": 820})
    page.goto(cfg["bootstrap"])
    composer = page.get_by_role("textbox").last
    expect(composer).to_be_visible()
    composer.fill(cfg["prompt"])
    page.get_by_role("button", name="Send", exact=True).press("Enter")
    link = page.get_by_role("button", name="Preview Film Practice Log", exact=True)
    expect(link).to_be_visible(timeout=20000)
    page.wait_for_function("async () => (await (await fetch('/api/environment/extension-review')).json()).review !== null", timeout=15000)
    with page.expect_response(lambda r: "/api/extensions/surfaces/" in r.url and r.request.method == "GET") as opened:
        link.press("Enter")
    assert opened.value.status == 200, opened.value.text()
    projection = opened.value.json()["review"]
    assert projection["title"] == "Film Practice Log"
    assert projection["preview"]["plan"]["actions"]
    expect(page.get_by_role("region", name="Read-only stock preview")).to_be_visible()
    expect(page.get_by_label("Practice date", exact=False)).to_be_visible()
    review_link = page.get_by_role("link", name="Open installation review in Settings", exact=True)
    expect(review_link).to_be_visible(timeout=15000)
    assert review_link.get_attribute("href") == "#extensions-review/" + projection["reviewId"]
    state = page.context.request.get(cfg["origin"] + "/api/environment/extensions").json()
    assert not any(row["state"] == "enabled" and "film-practice-log" in row["id"] for row in state["entries"])
    with page.expect_response(lambda r: "/api/environment/extension-review?id=" in r.url and r.request.method == "GET") as selected:
        review_link.press("Enter")
    exact = selected.value.json()["review"]
    assert exact["id"] == projection["reviewId"] and exact["candidateId"] == projection["candidateId"]
    wrong = page.context.request.get(cfg["origin"] + "/api/environment/extension-review?id=00000000-0000-0000-0000-000000000000")
    assert wrong.status == 200 and wrong.json()["review"] is None
    expect(page.get_by_role("heading", name="Built extension review", exact=True)).to_be_visible()
    approve = page.get_by_role("button", name="Approve installation", exact=True)
    expect(approve).to_be_visible()
    with page.expect_response(lambda r: r.url.endswith("/api/environment/extension-review") and r.request.method == "POST") as decision:
        approve.press("Enter")
    assert decision.value.status == 200, decision.value.text()
    assert decision.value.json()["status"] == "ready"
    assert decision.value.json()["occurrence"] > projection["base"]["occurrence"]
    expect(page.get_by_text("Extension installed.", exact=True)).to_be_visible()
    browser.close()
