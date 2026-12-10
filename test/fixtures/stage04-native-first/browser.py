"""Disposable stock Conversation keyboard walkthrough; session data via stdin."""
import json
import os
import sys
from playwright.sync_api import expect, sync_playwright

config = json.load(sys.stdin)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ["TORI_NATIVE_FIRST_CHROMIUM"], args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 390, "height": 820})
    name, value = config["cookie"].split("=", 1)
    page.context.add_cookies([{"name": name, "value": value, "url": config["origin"]}])
    page.goto(config["origin"])
    composer = page.get_by_role("textbox").last
    expect(composer).to_be_visible()
    composer.fill(config["prompt"])
    page.get_by_role("button", name="Send", exact=True).press("Enter")
    expect(page.get_by_text("The fictional scene review is ready. We can discuss the composition here.", exact=True)).to_be_visible(timeout=15000)
    view = page.request.get(config["origin"] + "/api/workspace")
    if not view.ok:
        raise RuntimeError("Installed chat did not remain authenticated.")
    print(json.dumps(view.json()["nativeConversation"]["projection"]))
