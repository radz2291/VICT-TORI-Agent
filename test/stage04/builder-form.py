"""Detached, generated candidate using the same stock Tori form an owner opens."""
import json
import re
import sys
from playwright.sync_api import expect, sync_playwright

setup = json.load(sys.stdin)
extension = setup["id"]
origin = setup["origin"]
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=setup["chromium"])
    context = browser.new_context(viewport={"width": 1200, "height": 820})
    page = context.new_page()
    page.goto(setup["bootstrap"])
    title = "Film Practice Log"
    page.get_by_role("button", name="Settings", exact=True).press("Enter")
    page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
    page.locator(f"[data-extension='{extension}']").press("Enter")
    page.get_by_role("button", name="Review enable for " + title, exact=True).press("Enter")
    page.get_by_role("button", name="Approve enable", exact=True).press("Enter")
    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    page.set_viewport_size({"width": 390, "height": 780})
    page.get_by_label("Open extension workspace").press("Enter")
    with page.expect_response(lambda r: "/api/extensions/surfaces/" in r.url and r.request.method == "GET") as opened:
        page.get_by_role("option", name=title, exact=True).press("Enter")
    assert opened.value.status == 200, opened.value.text()
    body = opened.value.json()
    assert list(body["nativeForm"]["plan"]["actions"]) == [extension + ".save"]
    form = page.locator(f"form.vict-form[data-surface='{extension}.form-surface']")
    save = form.get_by_test_id("form-submit")
    save.press("Enter")
    expect(form.get_by_label("Practice date")).to_be_focused()
    form.get_by_label("Practice date").fill("2026-11-18")
    form.get_by_label("What I practiced").fill("Held a shot for eight beats.")
    form.get_by_label("What worked and why").fill("Foreground hand stayed legible.")
    form.get_by_label("Next experiment").fill("Try a one-beat lead.")
    with page.expect_response(lambda r: r.url == opened.value.url and r.request.method == "POST") as saved:
        save.press("Enter")
    assert saved.value.status == 200, (saved.value.text(), saved.value.request.post_data_json)
    expect(form.get_by_test_id("action-success")).not_to_be_empty()
    duplicate = context.request.post(saved.value.url, headers={"origin": origin}, data=saved.value.request.post_data_json)
    assert duplicate.status == 409, duplicate.text()
    if setup["projection"]:
        history = page.get_by_role("region", name="Saved records")
        summary = history.get_by_role("list").first
        count = summary.get_by_role("listitem").filter(has_text="Distinct dates")
        next_step = summary.get_by_role("listitem").filter(has_text="Next experiment")
        expect(history.get_by_text("Held a shot for eight beats.", exact=True)).to_be_visible()
        expect(history.get_by_text("Distinct dates", exact=True)).to_be_visible()
        expect(count).to_contain_text(re.compile(r"\b1$"))
        expect(next_step).to_contain_text("Try a one-beat lead.")
        form.get_by_label("Practice date").fill("2026-11-18")
        form.get_by_label("What I practiced").fill("Tried the reverse angle.")
        form.get_by_label("What worked and why").fill("The blue background reads.")
        form.get_by_label("Next experiment").fill("Try a deeper background.")
        with page.expect_response(lambda r: r.url == opened.value.url and r.request.method == "POST") as second:
            save.press("Enter")
        assert second.value.status == 200, second.value.text()
        expect(history.get_by_text("Tried the reverse angle.", exact=True)).to_be_visible()
        expect(count).to_contain_text(re.compile(r"\b1$"))
        expect(next_step).to_contain_text("Try a deeper background.")
        expect(history.get_by_role("heading", name="2026-11-18")).to_be_visible()
        history.get_by_role("button", name="Next records", exact=True).press("Enter")
        expect(history.get_by_text("Held a shot for eight beats.", exact=True)).to_be_visible()
        expect(count).to_contain_text(re.compile(r"\b1$"))
        expect(next_step).to_contain_text("Try a deeper background.")
    browser.close()
