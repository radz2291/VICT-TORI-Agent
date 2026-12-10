"""Gate 2 browser evidence against an isolated, installed preview; no stubs."""
import argparse
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from test_gate3_shell import settings


def origin(url):
    value = urlsplit(url)
    assert value.hostname in {"localhost", "127.0.0.1", "::1"}
    return f"{value.scheme}://{value.netloc}"


def choose_review(page, url):
    origin(url)
    page.goto(url.split("#", 1)[0])
    page.get_by_role("combobox", name="Open extension workspace", exact=True).click()
    page.get_by_role("option", name="Scene Review", exact=True).click()
    expect(page.locator(".chat-page")).to_have_count(0)
    page.get_by_role("textbox", name="Scene note").fill("Fictional scene: a lantern marks an empty harbor.")
    page.get_by_role("button", name="Review scene", exact=True).press("Enter")
    choice = page.get_by_role("radiogroup").get_by_role("radio").first
    expect(choice).to_be_focused()
    expect(page.get_by_role("button", name="Stop draft", exact=True)).to_have_count(0)
    choice.press("Space")
    page.get_by_role("button", name="Submit answer", exact=True).press("Enter")
    page.get_by_role("button", name="Draft brief", exact=True).press("Enter")


def prove_brief(context, url):
    first = context.new_page()
    choose_review(first, url)
    server = origin(first.url)
    ref = first.get_by_role("button", name="Open revision brief", exact=True)
    expect(ref).to_be_visible(timeout=20000)
    first.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    expect(first.locator(".chat-page")).to_have_count(1)
    expect(ref).to_be_visible()
    surface, = [x for x in first.request.get(server + "/api/workspace").json()["extensionSurfaces"] if x["id"] == "tori.scene-review.workspace"]
    activation = surface["activation"]
    scene = server + f'/api/extensions/surfaces/{activation["extensionId"]}/{surface["id"]}/{activation["selectionOccurrence"]}/{activation["epoch"]}'
    first_ref = first.request.get(scene).json()["projection"]
    ref.press("Enter")
    expect(first.locator(".chat-page")).to_have_count(0)

    second = context.new_page()
    second.goto(server + "/")
    second.get_by_role("button", name="Open revision brief", exact=True).press("Enter")
    draft = first.get_by_role("textbox", name="Brief text", exact=True)
    writer = second.get_by_role("textbox", name="Brief text", exact=True)
    expect(draft).to_be_visible()
    expect(writer).to_be_visible()
    initial = draft.input_value()
    expect(writer).to_have_value(initial)

    watch = first.get_by_role("switch", name="Watch committed revisions")
    expect(watch).to_have_attribute("aria-checked", "false")
    watch.press("Space")
    expect(watch).to_have_attribute("aria-checked", "true")
    unsaved = initial + "\nMy unsaved note."
    committed = initial + "\nSaved in the other panel."
    draft.fill(unsaved)
    writer.fill(committed)
    second.get_by_role("button", name="Save revision", exact=True).press("Enter")
    expect(second.get_by_text("Revision saved.", exact=True)).to_be_visible()
    expect(first.get_by_text("Revision 2 was saved.", exact=True)).to_be_visible(timeout=15000)
    expect(draft).to_have_value(unsaved)

    first.get_by_role("button", name="Save revision", exact=True).press("Enter")
    expect(first.get_by_role("alert")).to_contain_text("Your draft is kept")
    expect(draft).to_have_value(unsaved)
    expect(second.get_by_role("textbox", name="Brief text", exact=True)).to_have_value(committed)

    first.get_by_role("radio", name="Revision 1", exact=True).press("Space")
    expect(first.get_by_role("heading", name="Revision 1", exact=True)).to_be_visible()
    expect(first.locator(".tori-brief-revision")).to_have_text(initial)
    expect(draft).to_have_value(unsaved)
    watch.press("Space")
    expect(watch).to_have_attribute("aria-checked", "false")
    expect(first.get_by_text("Revision notices paused.", exact=True)).to_be_visible()

    latest = first.request.get(scene).json()["projection"]
    assert latest["sessionId"] == first_ref["sessionId"]
    assert latest["artifact"]["id"] == first_ref["artifact"]["id"]
    assert latest["artifact"]["revision"] == 2
    for width in (1200, 390):
        first.set_viewport_size({"width": width, "height": 820})
        expect(draft).to_have_value(unsaved)
        assert first.evaluate("document.documentElement.scrollWidth <= innerWidth")
    second.close()
    first.set_viewport_size({"width": 1200, "height": 820})
    settings(first, "Scene Review")
    first.get_by_role("button", name="Disable Scene Review", exact=True).press("Enter")
    expect(first.locator(".chat-page")).to_have_count(1)
    assert first.request.get(scene).status == 404
    settings(first, "Scene Review")
    first.get_by_role("button", name="Enable Scene Review", exact=True).press("Enter")
    expect(first.get_by_role("button", name="Disable Scene Review", exact=True)).to_be_visible()
    assert first.request.get(scene).status == 409
    first.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    first.get_by_role("button", name="Open revision brief", exact=True).press("Enter")
    expect(draft).to_have_value(unsaved)
    expect(first.get_by_text("Unsaved draft restored. Nothing was saved.", exact=True)).to_be_visible()
    expect(first.get_by_role("heading", name="Revision 2", exact=True)).to_be_visible()
    first.close()


def prove_stop(browser, url):
    context = browser.new_context(viewport={"width": 390, "height": 820})
    page = context.new_page()
    choose_review(page, url)
    stop = page.get_by_role("button", name="Stop draft", exact=True)
    expect(stop).to_be_visible()
    stop.press("Enter")
    expect(page.get_by_text("Draft stopped.", exact=True)).to_be_visible(timeout=15000)
    expect(stop).to_have_count(0)
    expect(page.get_by_role("button", name="Open revision brief", exact=True)).to_have_count(0)
    context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True, help="Fresh generated installed host with a real draft turn and valid bootstrap URL")
    parser.add_argument("--stop-url", required=True, help="Separate generated installed host with its admitted draft provider intentionally held")
    parser.add_argument("--chromium", required=True)
    args = parser.parse_args()
    assert origin(args.url) != origin(args.stop_url), "Stop must use a separate disposable host"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium)
        context = browser.new_context(viewport={"width": 390, "height": 820})
        prove_brief(context, args.url)
        context.close()
        prove_stop(browser, args.stop_url)
        browser.close()


if __name__ == "__main__":
    main()
