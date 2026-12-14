"""Visible review actions in a disposable integrated app with scripted provider responses."""
import json
import re
import sys

from playwright.sync_api import expect, sync_playwright

config = json.load(sys.stdin)


def send(page, text):
    page.get_by_role("textbox").last.fill(text)
    page.get_by_role("button", name="Send", exact=True).press("Enter")


def text_contrast(locator):
    return locator.evaluate("""element => {
      const context = document.createElement('canvas').getContext('2d');
      function pixel(color) {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return context.getImageData(0, 0, 1, 1).data;
      }
      const foreground = pixel(getComputedStyle(element).color);
      let background = pixel(getComputedStyle(element).backgroundColor);
      for (let node = element.parentElement; background[3] === 0 && node; node = node.parentElement) {
        background = pixel(getComputedStyle(node).backgroundColor);
      }
      if (background[3] === 0) background = pixel('white');
      function luminance(color) {
        const linear = Array.from(color).slice(0, 3).map(channel => {
          const value = channel / 255;
          return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
        });
        return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
      }
      const levels = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
      return (levels[1] + .05) / (levels[0] + .05);
    }""")


def fill_entry(pane, reset, next_step):
    pane.get_by_label("Reset date", exact=False).fill("2026-12-14")
    pane.get_by_label("What I reset", exact=False).fill(reset)
    pane.get_by_label("Next step", exact=False).fill(next_step)
    pane.get_by_test_id("form-submit").press("Enter")
    try:
        expect(pane.get_by_test_id("action-success")).not_to_be_empty(timeout=15_000)
    except AssertionError:
        print(json.dumps({"fixtureFormFeedback": pane.get_by_test_id("action-error").all_text_contents()}), flush=True)
        raise


def check_provider_setup(page, provider_labels):
    page.get_by_role("button", name="Settings", exact=True).press("Enter")
    page.get_by_role("tab", name="Models & providers", exact=True).press("Enter")
    expect(page.get_by_text(re.compile("Default model: glm-5.3-flash"))).to_be_visible()
    page.get_by_role("button", name="Add connection", exact=True).click()
    dialog = page.get_by_role("dialog", name="Add a provider connection")
    dialog.get_by_role("button", name=re.compile("Sign in with an account")).click()
    expect(dialog.get_by_role("button", name=re.compile("^ChatGPT"))).to_be_enabled()
    dialog.get_by_role("button", name="Back", exact=True).click()
    dialog.get_by_role("button", name=re.compile("Use an API key")).click()
    dialog.get_by_role("button", name="Browse providers", exact=True).click()
    providers = dialog.get_by_role("option")
    expect(providers).to_have_count(len(provider_labels))
    assert sorted(label.strip() for label in providers.all_text_contents()) == sorted(provider_labels)
    search = dialog.get_by_role("combobox", name="Provider route")
    search.fill("fictional-provider-that-is-absent")
    expect(dialog.get_by_text("No providers match.", exact=True)).to_be_visible()
    search.fill("Custom OpenAI-compatible API")
    dialog.get_by_role("option", name="Custom OpenAI-compatible API", exact=True).click()
    expect(dialog.get_by_label("API base URL", exact=True)).to_be_visible()
    expect(dialog.get_by_label("Model ID", exact=True)).to_be_visible()
    expect(dialog.get_by_role("button", name="Save connection", exact=True)).to_be_disabled()
    dialog.get_by_role("button", name="Cancel", exact=True).click()
    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=config["chromium"])
    page = browser.new_page(viewport={"width": 1200, "height": 900})
    page.goto(config["bootstrap"])
    nav = page.get_by_role("navigation", name="Workspace extensions")
    daily_reset = nav.get_by_role("button", name="Daily Reset", exact=True)
    expect(nav.get_by_role("button", name="Scene Review", exact=True)).to_be_visible()
    expect(nav.get_by_role("button", name="Extension Builder", exact=True)).to_be_visible()
    if "providerLabels" in config:
        check_provider_setup(page, config["providerLabels"])
        nav.get_by_role("button", name="Extension Builder", exact=True).press("Enter")
        expect(page.get_by_text(re.compile("choose glm-5.3-flash from Z.AI or Z.AI Coding Plan"))).to_be_visible()
        page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    brief = "Build a Daily Reset log with a date, what I reset and my next step. Let me try it first."
    send(page, brief)
    approval = page.get_by_role("region", name="Extension Builder approval")
    expect(approval).to_be_visible(timeout=20_000)
    expect(daily_reset).to_have_count(0)
    prepare = approval.get_by_role("button", name="Prepare candidate", exact=True)
    decline = approval.get_by_role("button", name="Decline", exact=True)
    copy = approval.get_by_text("Installation requires a separate approval in Settings.", exact=True)
    user_text = page.get_by_text(brief, exact=True).last
    timeline = page.locator(".vict-ai-timeline").last
    calls = timeline.locator(".chat-tool-call").filter(has=page.get_by_text("Prepare extension", exact=True))
    try:
        expect(calls.last).to_be_visible()
    except AssertionError:
        print(json.dumps({"fixtureActionLabels": page.locator(".chat-tool-call").all_text_contents(),
                          "fixtureTimelineCount": page.locator(".vict-ai-timeline").count()}), flush=True)
        raise
    assert "tori_builder_prepare" not in timeline.inner_text()
    details = timeline.locator(".chat-response-details")
    expect(details.locator("pre")).to_be_hidden()

    contrast = {}
    for width in (1200, 390):
        page.set_viewport_size({"width": width, "height": 850})
        labels = [("prepare", prepare), ("decline", decline), ("approval copy", copy),
                  ("user chat", user_text), ("tool call", calls.last),
                  ("response status", page.get_by_label("Latest response").get_by_text("Responding", exact=True))]
        for label, element in labels:
            ratio = round(text_contrast(element), 2)
            contrast[f"{width} {label}"] = ratio
            assert ratio >= 4.5, (width, label, ratio)
        prepare.focus()
        page.keyboard.press("Tab")
        expect(decline).to_be_focused()
        assert decline.evaluate("element => getComputedStyle(element).outlineStyle !== 'none'")
        page.keyboard.press("Shift+Tab")
        expect(prepare).to_be_focused()
        assert prepare.evaluate("element => getComputedStyle(element).outlineStyle !== 'none'")
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")

    page.keyboard.press("Enter")
    expect(approval).to_have_count(0, timeout=35_000)
    expect(page.get_by_text("Response complete", exact=True)).to_be_visible(timeout=35_000)
    expect(page.get_by_label("Latest response")).to_be_focused()
    summary = details.get_by_role("button", name="Response details", exact=True)
    summary.press("Enter")
    ordered = details.locator("pre")
    expect(ordered).to_be_visible()
    text = ordered.inner_text()
    attempts = re.findall(r"^tori_builder_prepare · requested \(([^)]+)\)$", text, re.MULTILINE)
    assert attempts
    assert calls.count() == len(set(attempts))
    first_prepare = text.index("tori_builder_prepare · requested")
    approved_prepare = text.index("tori.builder.prepare · awaiting_approval", first_prepare)
    assert approved_prepare < text.index("tori_builder_prepare · completed", approved_prepare)
    summary.press("Enter")
    expect(ordered).to_be_hidden()

    assistant_text = page.get_by_text("A fictional rehearsal note.", exact=True).last
    expect(assistant_text).to_be_visible()
    contrast["390 assistant chat"] = round(text_contrast(assistant_text), 2)
    assert contrast["390 assistant chat"] >= 4.5
    page.set_viewport_size({"width": 1200, "height": 900})
    contrast["1200 assistant chat"] = round(text_contrast(assistant_text), 2)
    assert contrast["1200 assistant chat"] >= 4.5
    print(json.dumps({"chatToolCalls": len(set(attempts)), "orderedDiagnostics": "passed",
                      "keyboardPrepare": "passed", "contrast": contrast}), flush=True)
    page.get_by_role("button", name="Preview Daily Reset", exact=True).press("Enter")
    try_form = page.get_by_role("button", name="Try form", exact=True)
    expect(try_form).to_be_visible()
    install_review = page.get_by_role("link", name="Open installation review in Settings", exact=True)
    review_before_trial = install_review.count() == 1
    try_form.press("Enter")
    trial = page.get_by_role("region", name="Interactive isolated form")
    fill_entry(trial, "Cleared the fictional editing desk.", "Label the scene bins.")
    fill_entry(trial, "Sorted the fictional reference stills.", "Check the morning shot list.")
    history = trial.get_by_role("region", name="Saved records")
    expect(history.get_by_text("Distinct dates — 1", exact=True)).to_be_visible()
    expect(history.get_by_text("Next step — Check the morning shot list.", exact=True)).to_be_visible()
    expect(history.get_by_role("heading", name="2026-12-14")).to_have_count(1)
    if "warmPrompt" in config:
        page.reload()
        page.get_by_role("button", name="Try form", exact=True).press("Enter")
        expect(history.get_by_text("Distinct dates — 1", exact=True)).to_be_visible()
        expect(history.get_by_text("Next step — Check the morning shot list.", exact=True)).to_be_visible()
    print(json.dumps({"settingsReviewLinkBeforeTrial": review_before_trial,
                      "settingsReviewLinkAfterTrial": install_review.count() == 1,
                      "browserEntry": page.locator('script[type="module"][src^="/assets/"]').get_attribute("src")}), flush=True)
    expect(install_review).to_be_visible()
    install_review.press("Enter")
    expect(page.get_by_role("heading", name="Built extension review", exact=True)).to_be_visible()
    expect(daily_reset).to_have_count(0)
    page.get_by_role("button", name="Approve installation", exact=True).press("Enter")
    expect(page.get_by_text("Extension installed.", exact=True)).to_be_visible(timeout=25_000)
    daily_reset.press("Enter")

    installed = page.get_by_role("region", name="Daily Reset", exact=True)
    expect(installed.get_by_text("No saved records yet.", exact=True)).to_be_visible()
    fill_entry(installed, "Checked the fictional slate.", "Recheck the slate marks.")
    expect(installed.get_by_text("Checked the fictional slate.", exact=True)).to_be_visible()
    page.reload()
    expect(installed.get_by_text("Checked the fictional slate.", exact=True)).to_be_visible()
    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    send(page, "Record the fictional blocking sketch in Daily Reset.")
    entry_approval = page.get_by_role("region", name="Extension record approval")
    expect(entry_approval).to_be_visible(timeout=20_000)
    entry_approval.get_by_role("button", name="Save entry", exact=True).press("Enter")
    expect(entry_approval).to_have_count(0, timeout=20_000)
    expect(page.get_by_text("Response complete", exact=True)).to_be_visible(timeout=20_000)
    daily_reset.press("Enter")
    expect(installed.get_by_text("Reviewed a fictional blocking sketch.", exact=True)).to_be_visible()

    page.get_by_role("button", name="Settings", exact=True).press("Enter")
    page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
    entries = page.get_by_role("list", name="Extensions", exact=True)
    expect(entries.get_by_role("button", name=re.compile("Daily Brief"))).to_be_visible()
    expect(entries.get_by_role("button", name=re.compile("Scheduled Job Check"))).to_be_visible()
    row = entries.get_by_role("button", name=re.compile("Daily Reset"))
    row.press("Enter")
    page.get_by_role("button", name="Disable Daily Reset", exact=True).press("Enter")
    expect(daily_reset).to_have_count(0)
    # Revoking the open extension returns to its chat. Reopen the shared
    # Settings entry to enable the exact installed extension again.
    page.get_by_role("button", name="Settings", exact=True).press("Enter")
    page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
    if row.is_visible():
        row.press("Enter")
    page.get_by_role("button", name="Enable Daily Reset", exact=True).press("Enter")
    expect(daily_reset).to_be_visible()
    daily_reset.press("Enter")
    expect(installed.get_by_text("Checked the fictional slate.", exact=True)).to_be_visible()
    expect(installed.get_by_text("Reviewed a fictional blocking sketch.", exact=True)).to_be_visible()
    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")

    page.get_by_role("button", name="Settings", exact=True).press("Enter")
    page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
    back = page.get_by_role("button", name="Back to extensions", exact=True)
    if back.is_visible():
        back.press("Enter")
    page.get_by_role("button", name="Review rollback", exact=True).press("Enter")
    expect(daily_reset).to_be_visible()
    page.get_by_role("button", name="Approve rollback", exact=True).press("Enter")
    expect(page.get_by_text("Previous release restored.", exact=True)).to_be_visible(timeout=25_000)
    expect(daily_reset).to_have_count(0)
    expect(nav.get_by_role("button", name="Scene Review", exact=True)).to_be_visible()
    expect(nav.get_by_role("button", name="Extension Builder", exact=True)).to_be_visible()
    page.set_viewport_size({"width": 390, "height": 820})
    expect(page.get_by_role("heading", name="Workspace extensions", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    if "warmPrompt" in config:
        page.set_viewport_size({"width": 1200, "height": 900})
        page.get_by_role("button", name="Settings", exact=True).press("Enter")
        if not entries.is_visible():
            page.get_by_role("button", name="Settings", exact=True).press("Enter")
            page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
        entries.get_by_role("button", name=re.compile("Extension Builder")).press("Enter")
        page.get_by_role("button", name="Disable Extension Builder", exact=True).press("Enter")
        expect(nav.get_by_role("button", name="Extension Builder", exact=True)).to_have_count(0)
        back_to_chat = page.get_by_role("button", name="Back to chat", exact=True)
        if back_to_chat.is_visible():
            back_to_chat.press("Enter")
        send(page, config["warmPrompt"])
        expect(page.get_by_text(config["warmReply"], exact=True)).to_be_visible(timeout=25_000)
        expect(page.get_by_text("A fictional rehearsal note.", exact=True).first).to_be_visible()
    print(json.dumps({"desktopLifecycle": "passed", "narrowSettings": "passed",
                      **({"apiKeyProviderOptions": len(config["providerLabels"]),
                          "accountSignIn": "ChatGPT", "customApiForm": "passed",
                          "trialReload": "passed", "builderDisabledWarmChat": "passed"}
                         if "providerLabels" in config else {})}))
