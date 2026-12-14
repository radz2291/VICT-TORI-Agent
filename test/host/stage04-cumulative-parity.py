"""Exercise the installed Windows app with paced, intercepted provider responses."""
import json
import re
import sys

from playwright.sync_api import expect, sync_playwright


def settings_catalog(page, config):
    page.get_by_role("button", name="Settings", exact=True).click()
    page.get_by_role("tab", name="Models & providers", exact=True).click()
    expect(page.get_by_text(re.compile("^Default model: glm-5.3-flash"))).to_be_visible()
    page.get_by_role("button", name="Add connection", exact=True).click()
    dialog = page.get_by_role("dialog", name="Add a provider connection")
    dialog.get_by_role("button", name=re.compile("^Sign in with an account")).click()
    expect(dialog.get_by_role("button", name=re.compile("^ChatGPT"))).to_be_enabled()
    dialog.get_by_role("button", name="Back", exact=True).click()
    dialog.get_by_role("button", name=re.compile("^Use an API key")).click()
    provider_button = dialog.get_by_role("button", name="Browse providers", exact=True)
    provider_button.click()
    options = dialog.get_by_role("option")
    expected = sorted(r["label"] for r in config["catalog"] if r["authorization"] != "sign-in")
    expect(options).to_have_count(len(expected))
    assert sorted(row.strip() for row in options.all_text_contents()) == expected
    checked = {}
    for index, route in enumerate(config["examinedModelRoutes"]):
        if index:
            provider_button.click()
        label = route["label"] or route["id"]
        dialog.get_by_role("option", name=label, exact=True).click()
        dialog.get_by_role("button", name="Browse models", exact=True).click()
        wanted = sorted(row["id"] for row in route["models"])
        expect(options).to_have_count(len(wanted))
        assert sorted(row.strip() for row in options.all_text_contents()) == wanted
        checked[route["id"]] = wanted
        page.keyboard.press("Escape")
    dialog.get_by_role("button", name="Cancel", exact=True).click()
    page.get_by_role("button", name="Back to chat", exact=True).click()
    return checked


def choose_model(page, choice):
    options_button = page.get_by_role("button", name="Chat options", exact=True)
    options_button.click()
    trigger = page.locator("[data-ui-part=model-trigger]")
    expect(trigger).to_have_count(1)
    trigger.click()
    model_menu = page.locator("[data-ui-part=model-menu]")
    expect(model_menu).to_contain_text("Use workspace default")
    expect(model_menu).to_contain_text("glm-5.3-flash")
    expect(model_menu).to_contain_text("llama-3.3-70b-versatile")
    model_menu.get_by_role("menuitemradio", name=re.compile(choice)).click()
    if options_button.get_attribute("aria-expanded") == "true":
        options_button.click()


def new_chat(page):
    active_chat = page.locator(".conversation-row button[aria-current=page]")
    previous_chat = active_chat.inner_text()
    page.get_by_role("button", name="New chat", exact=True).filter(visible=True).click()
    expect(active_chat).not_to_have_text(previous_chat)


def observe(page, fixture, total, measure):
    page.evaluate(
        """({fixture,total})=>{
          const first = Array(total).fill(null);
          const second = Array(total).fill(null);
          const frameProxy = Array(total).fill(null);
          const sample = {sent:0,fragments:first,second,frameProxy};
          window.parityObserver?.disconnect();
          const inspect = () => {
            if (!sample.sent) return;
            const feed = document.querySelector('[data-testid=conversation-feed]');
            if (!feed) return;
            const content = feed.innerText;
            const now = Date.now();
            for (const [step, result] of [[1,first],[2,second]]) {
              for(let index=0;index<total;index++){
                if (result[index]===null && content.includes('Beat '+fixture+'-'+step+'-'+(index+1)+'.')) {
                  result[index]=now;
                  if(step===1) requestAnimationFrame(()=>requestAnimationFrame(()=>frameProxy[index]=Date.now()));
                }
              }
            }
          };
          const observer = new MutationObserver(inspect);
          observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,
            attributeFilter:['hidden','aria-hidden']});
          window.parityObserver = observer;
          window.paritySample = sample;
        }""",
        {"fixture": fixture, "total": total},
    )
    prompt = (
        "Review a fictional scene of a rehearsal slate in an empty studio."
        if fixture.startswith("scene-") else
        "Build a fictional dated practice log with a next experiment. Let me preview it."
        if fixture.startswith("builder-") else
        "Write a fictional note about a rehearsal slate in an empty studio."
    )
    page.get_by_role("textbox").last.fill(prompt + " [PARITY:" + fixture + "]")
    send = page.get_by_role("button", name="Send", exact=True)
    send.evaluate("""button=>button.addEventListener('click',()=>window.paritySample.sent=Date.now(),{once:true})""")
    send.press("Enter")
    action = None
    clicked = None
    if fixture.startswith("builder-"):
        approval = page.get_by_role("region", name="Extension Builder approval")
        expect(approval).to_be_visible(timeout=20_000)
        action = page.evaluate("Date.now()")
        allow = approval.get_by_role("button", name="Prepare candidate", exact=True)
        allow.evaluate("""button=>button.addEventListener('click',()=>window.paritySample.clicked=Date.now(),{once:true})""")
        allow.press("Enter")
    if fixture.startswith("scene-") or fixture.startswith("builder-"):
        expected_reply = "Beat " + fixture + "-2-" + str(total) + "."
    else:
        expected_reply = "Beat " + fixture + "-1-" + str(total) + "."
    try:
        expect(page.get_by_test_id("conversation-feed").get_by_text(expected_reply).last).to_be_visible(timeout=30_000)
    except AssertionError:
        visible = page.evaluate(r"""() => {
          const text = document.querySelector('[data-testid=conversation-feed]')?.innerText ?? '';
          return {fragments:text.match(/Beat [a-z\d-]+\./g) ?? [],
            responseComplete:document.body.innerText.includes('Response complete'),
            messageNotSent:document.body.innerText.includes('Message not sent'),
            responseFailed:document.body.innerText.includes('Response failed')};
        }""")
        print(json.dumps({"fixture": fixture, "visible": visible}), file=sys.stderr)
        raise
    expect(page.get_by_text("Response complete", exact=True)).to_be_visible(timeout=20_000)
    sample = page.evaluate("""async () => {
      window.parityObserver.disconnect();
      const completed = Date.now();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return {...window.paritySample,completed};
    }""")
    if fixture.startswith("builder-"):
        preview = page.get_by_role("button", name="Preview Parity Log " + fixture[-1], exact=True)
        try:
            expect(preview).to_be_visible(timeout=10_000)
            preview_visible = True
        except AssertionError:
            preview_visible = False
    elif fixture.startswith("scene-"):
        expect(page.get_by_role("radio", name="Keep the framing", exact=True).last).to_be_visible()
    assert sample["sent"] > 0
    if measure:
        assert None not in sample["fragments"], (fixture, "first phase text disappeared or was not rendered", sample["fragments"])
        if fixture.startswith("ordinary-"):
            sample.pop("second")
        else:
            assert None not in sample["second"], (fixture, "second phase text disappeared or was not rendered")
        if action:
            sample["action"] = action
        if fixture.startswith("builder-"):
            sample["previewVisible"] = preview_visible
        return dict(fixture=fixture, **sample)
    return None


def archive_removal_available(page, variant):
    new_chat(page)
    observe(page, "default", 6, False)
    active = page.locator(".conversation-row").filter(has=page.locator("button[aria-current=page]"))
    active.get_by_role("button", name=re.compile("^Actions for Conversation")).click()
    page.get_by_role("menuitem", name="Archive", exact=True).click()
    page.get_by_role("button", name="Archived chats", exact=True).filter(visible=True).click()
    dialog = page.get_by_role("dialog", name="Archived chats")
    expect(dialog.get_by_role("button", name=re.compile("^Restore Conversation"))).to_be_visible()
    delete = dialog.get_by_role("button", name=re.compile("^Delete Conversation"))
    if variant == "baseline":
        expect(delete).to_be_visible(timeout=15_000)
    return delete.is_visible()


def run(browser, config):
    context = browser.new_context(viewport={"width": 1200, "height": 900}, service_workers="block")
    # Browser requests are local app assets, endpoints and streams only.
    context.route("**/*", lambda route: route.continue_() if re.match(r"^http://127\.0\.0\.1:\d+/", route.request.url) else route.abort())
    page = context.new_page()
    page.goto(config["bootstrap"])
    shown_models = {}
    if config["variant"] != "baseline-scene":
        shown_models = settings_catalog(page, config)
        choose_model(page, "llama-3.3-70b-versatile")
        observe(page, "override", config["fragmentCount"], False)
        choose_model(page, "Use workspace default")
    measured = []
    for run in range(1, 4):
        if config["variant"] != "baseline-scene":
            new_chat(page)
            measured.append(observe(page, "ordinary-" + str(run), config["fragmentCount"], True))
        if config["variant"] != "baseline" and not config["ordinaryOnly"]:
            new_chat(page)
            measured.append(observe(page, "scene-" + str(run), config["fragmentCount"], True))
        if config["variant"] == "cumulative" and not config["ordinaryOnly"]:
            new_chat(page)
            measured.append(observe(page, "builder-" + str(run), config["fragmentCount"], True))
    archive_delete = (
        archive_removal_available(page, config["variant"]) if config["variant"] != "baseline-scene" else None
    )
    return {"models": shown_models, "samples": measured, "archiveDelete": archive_delete}


config = json.load(sys.stdin)
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=config["chromium"],
        args=["--disable-background-networking", "--disable-sync", "--disable-component-update"],
    )
    try:
        print(json.dumps(run(browser, config)), flush=True)
    finally:
        browser.close()
