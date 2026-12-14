"""Stock Windows ChatGPT-plan Film Practice Log journey in a fabricated account."""
import json
import re
import sys

from playwright.sync_api import expect, sync_playwright


fixture = json.load(sys.stdin)
title = "Film Practice Log"
practice = "Tracked a fictional lantern reveal across the doorway."
next_experiment = "Try beginning the move one beat earlier."


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True).filter(visible=True)


def send(page, text):
    page.get_by_role("textbox").last.fill(text)
    button(page, "Send").press("Enter")


def inspect_catalog(page):
    button(page, "Settings").press("Enter")
    page.get_by_role("tab", name="Models & providers", exact=True).press("Enter")
    expect(page.get_by_text(re.compile("Default model: gpt-6\\.2-sol"))).to_be_visible()
    button(page, "Add connection").press("Enter")
    dialog = page.get_by_role("dialog", name="Add a provider connection")
    dialog.get_by_role("button", name=re.compile("^Sign in with an account")).press("Enter")
    expect(dialog.get_by_role("button", name=re.compile("^ChatGPT"))).to_be_enabled()
    button(dialog, "Back").press("Enter")
    dialog.get_by_role("button", name=re.compile("^Use an API key")).press("Enter")
    button(dialog, "Browse providers").press("Enter")
    expect(dialog.get_by_role("option")).to_have_count(fixture["apiKeyRoutes"])
    button(dialog, "Cancel").press("Enter")
    button(page, "Back to chat").press("Enter")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=fixture["chromium"])
    context = browser.new_context(viewport={"width": 1200, "height": 820}, service_workers="block")
    context.route("**/*", lambda route: route.continue_()
                  if route.request.url.startswith(fixture["origin"] + "/") else route.abort())
    page = context.new_page()
    page.goto(fixture["bootstrap"])
    nav = page.get_by_role("navigation", name="Workspace extensions", exact=True)
    expect(button(nav, "Scene Review")).to_be_visible()
    expect(button(nav, "Extension Builder")).to_be_visible()
    expect(button(nav, title)).to_have_count(0)
    if fixture.get("unsupportedModel"):
        eligible = fixture["unsupportedModel"]

        def check_composer_model():
            options = button(page, "Chat options")
            options.click()
            trigger = page.locator("[data-ui-part=model-trigger]")
            expect(trigger).to_contain_text(eligible)
            trigger.click()
            choices = page.locator("[data-ui-part=model-menu]").get_by_role("menuitemradio")
            expect(choices).to_have_count(2)
            expect(choices.nth(0)).to_have_text(re.compile("Use workspace default"))
            expect(choices.nth(1)).to_have_text(re.compile(re.escape(eligible)))
            assert "gpt-6.2-sol" not in choices.all_text_contents()
            page.keyboard.press("Escape")
            if options.get_attribute("aria-expanded") == "true":
                options.click()

        check_composer_model()
        send(page, fixture["ordinaryPrompt"])
        expect(page.get_by_test_id("conversation-feed").get_by_text(fixture["followUpReply"], exact=True)).to_be_visible()
        button(nav, "Extension Builder").press("Enter")
        expect(page.get_by_text("This model supports chat only in Tori. Choose a model with native tool support in Chat options.",
                                exact=True)).to_be_visible()
        expect(button(nav, title)).to_have_count(0)
        button(page, "Back to chat").press("Enter")
        check_composer_model()
        browser.close()
        print(json.dumps({"ordinaryChatReplied": True, "chatOnlyCapabilityShown": True, "composerModels": [eligible]}))
        sys.exit(0)

    inspect_catalog(page)
    send(page, fixture["buildPrompt"])
    if fixture.get("disconnectDuringBuild") or fixture.get("unknownAction"):
        expect(page.get_by_role("status").get_by_text("Response failed", exact=True)).to_be_visible(timeout=30_000)
        expect(button(page, "Preview " + title)).to_have_count(0)
        if fixture.get("unknownAction"):
            expect(page.get_by_role("region", name="Extension Builder approval", exact=True)).to_have_count(0)
            print(json.dumps({"unknownActionRefused": True, "approvalShown": False}))
        else:
            print(json.dumps({"disconnectedWhileRunning": True, "continuationFailed": True}))
        browser.close()
        sys.exit(0)
    approval = page.get_by_role("region", name="Extension Builder approval", exact=True)
    if fixture.get("invalidBuilderInput"):
        feed = page.get_by_test_id("conversation-feed")
        expect(feed.get_by_text(fixture["rejectedReply"], exact=True)).to_be_visible(timeout=50_000)
        expect(approval).to_have_count(0)
        expect(button(page, "Preview " + title)).to_have_count(0)
        browser.close()
        print(json.dumps({"requiredNullAndUnknownRoleRefused": True, "approvalShown": False}))
        sys.exit(0)
    expect(approval).to_be_visible(timeout=40_000)
    expect(button(nav, title)).to_have_count(0)
    button(approval, "Prepare candidate").press("Enter")
    expect(approval).to_have_count(0, timeout=45_000)
    feed = page.get_by_test_id("conversation-feed")
    expect(feed.get_by_text(fixture["buildReply"], exact=True)).to_be_visible(timeout=45_000)
    expect(button(page, "Preview " + title)).to_be_visible()
    details = page.locator(".vict-ai-timeline").last.get_by_role("button", name="Response details", exact=True)
    expect(details).to_be_visible()
    details.press("Enter")
    evidence = page.locator(".vict-ai-timeline").last.locator("pre").inner_text()
    assert fixture["opaqueCanary"] not in evidence
    assert "Thinking summary" in evidence
    for tool in ("search_skills", "load_skill", "skill_read", "tori_builder_prepare"):
        assert tool + " · completed" in evidence
    details.press("Enter")
    thinking = page.get_by_role("region", name="Thinking summary", exact=True)
    summary = thinking.get_by_text(fixture["summaryText"], exact=True)
    if not summary.is_visible():
        button(thinking, "Thinking summary").press("Enter")
    expect(summary).to_be_visible()

    button(page, "Preview " + title).press("Enter")
    button(page, "Try form").press("Enter")
    pane = page.get_by_role("region", name="Interactive isolated form", exact=True)
    expect(pane).to_be_visible(timeout=30_000)
    pane.get_by_label("Practice date", exact=False).fill("2026-12-14")
    pane.get_by_label("What I practiced", exact=False).fill(practice)
    pane.get_by_label("What worked and why", exact=False).fill("The subject remained separated from the doorway.")
    pane.get_by_label("Next experiment", exact=False).fill(next_experiment)
    pane.get_by_test_id("form-submit").press("Enter")
    expect(pane.get_by_test_id("action-success")).not_to_be_empty(timeout=30_000)
    history = pane.get_by_role("region", name="Saved records", exact=True)
    expect(history.get_by_text(practice, exact=True)).to_be_visible()
    page.reload()
    button(page, "Try form").press("Enter")
    expect(history.get_by_text(practice, exact=True)).to_be_visible(timeout=25_000)
    expect(history.get_by_text("Distinct dates — 1", exact=True)).to_be_visible()
    expect(history.get_by_text("Next experiment — " + next_experiment, exact=True)).to_be_visible()
    expect(button(nav, title)).to_have_count(0)

    button(page, "Back to chat").press("Enter")
    send(page, fixture["followUpPrompt"])
    expect(feed.get_by_text(fixture["followUpReply"], exact=True)).to_be_visible(timeout=30_000)
    expect(page.get_by_text("Response complete", exact=True)).to_be_visible(timeout=20_000)
    assert fixture["opaqueCanary"] not in feed.inner_text()
    expect(button(nav, title)).to_have_count(0)
    browser.close()

print(json.dumps({"stockPrepare": True, "savedAndReloadedTrial": True,
                  "providerSummaryInDetails": True, "catalogOptions": fixture["apiKeyRoutes"] + 1,
                  "extensionStillUninstalled": True, "warmChat": True}))
