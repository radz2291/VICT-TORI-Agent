"""Generic workspace-extension toggle proof against an installed disposable Tori host."""
import argparse
from time import monotonic
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

SETTINGS_ENDPOINT = "/api/environment/extensions"


def loopback(url):
    parsed = urlsplit(url)
    assert parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    return f"{parsed.scheme}://{parsed.netloc}"


def settings(page, title):
    page.get_by_role("button", name="Settings", exact=True).press("Enter")
    page.get_by_role("tab", name="Extensions", exact=True).press("Enter")
    row = page.locator("[data-extension]").filter(has=page.get_by_text(title, exact=True))
    # The Settings component may retain the current detail while hidden.
    if page.get_by_role("button", name="Back to extensions", exact=True).is_visible():
        page.get_by_role("button", name="Back to extensions", exact=True).press("Enter")
    row.press("Enter")
    expect(page.get_by_role("heading", name=title, exact=True)).to_be_visible()


def activation_write(route, output):
    request = route.request
    if request.method != "POST":
        route.continue_()
        return
    output.append(route)


def wait_for_hold(page, blocked):
    # The button enters pending synchronously; Playwright's route callback can
    # arrive in a later browser round trip.
    deadline = monotonic() + 5
    while not blocked and monotonic() < deadline:
        page.wait_for_timeout(20)
    assert len(blocked) == 1, f"Expected one held settings request, saw {len(blocked)}"


def verify(page, bootstrap, title):
    loopback(bootstrap)
    page.goto(bootstrap)
    server = loopback(page.url)
    heading = page.locator("main h1")
    composer = page.locator(".chat-page textarea").last
    expect(composer).to_be_visible()
    original = heading.text_content()
    preserved = "Unsent chat draft. Keep this when the workspace switches."
    composer.fill(preserved)
    extension_nav = page.get_by_role("navigation", name="Workspace extensions")
    item = extension_nav.get_by_role("button", name=title, exact=True)
    item.press("Enter")
    expect(heading).to_have_text(title)
    expect(heading).to_be_focused()
    expect(page.locator(".chat-page")).to_have_count(0)
    stale_path = page.url
    other = page.context.new_page()
    other.goto(stale_path)
    expect(other.locator("main h1")).to_have_text(title)
    expect(other.locator("[data-extension-surface]")).to_have_count(1)

    settings(page, title)
    expect(page.locator(".chat-page")).to_have_count(0)
    off = page.get_by_role("button", name="Disable " + title, exact=True)

    blocked = []
    endpoint = server + SETTINGS_ENDPOINT
    page.route(endpoint, lambda route: activation_write(route, blocked))
    off.press("Enter")
    expect(off).to_have_attribute("aria-disabled", "true")
    expect(page.get_by_text("Turning extension off…", exact=True)).to_be_visible()
    wait_for_hold(page, blocked)
    page.keyboard.press("Enter")
    assert len(blocked) == 1, "Only one toggle request may be pending"
    blocked.pop().abort("failed")
    expect(page.get_by_role("alert")).to_contain_text("Could not confirm that the extension turned off.")
    expect(off).to_be_focused()
    expect(item).to_be_visible()

    off.press("Enter")
    expect(off).to_have_attribute("aria-disabled", "true")
    wait_for_hold(page, blocked)
    blocked.pop().continue_()
    page.unroute(endpoint)
    expect(heading).to_have_text(original or "")
    expect(heading).to_be_focused()
    expect(page.get_by_text(title + " was turned off.", exact=False)).to_be_visible()
    expect(item).to_have_count(0)
    expect(page.locator("[data-extension-surface]")).to_have_count(0)
    expect(composer).to_have_value(preserved)
    expect(other.locator("main h1")).to_have_text(original or "")
    expect(other.locator("[data-extension-surface]")).to_have_count(0)
    expect(other.get_by_role("navigation", name="Workspace extensions").get_by_role("button", name=title, exact=True)).to_have_count(0)

    settings(page, title)
    on = page.get_by_role("button", name="Enable " + title, exact=True)
    on.press("Enter")
    expect(item).to_be_visible()
    expect(heading).to_have_text("Settings")
    expect(other.get_by_role("navigation", name="Workspace extensions").get_by_role("button", name=title, exact=True)).to_be_visible()
    expect(other.locator("main h1")).to_have_text(original or "")
    expect(other.locator("[data-extension-surface]")).to_have_count(0)
    other.close()
    expect(page.get_by_role("button", name="Disable " + title, exact=True)).to_be_focused()
    expect(page.locator("[data-extension-surface]")).to_have_count(0)
    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    expect(composer).to_have_value(preserved)

    # The exact previous activation link is not revived by re-enabling.
    fresh = page.context.new_page()
    fresh.goto(stale_path)
    expect(fresh.get_by_text("That extension view is no longer available.", exact=False)).to_be_visible()
    expect(fresh.locator("[data-extension-surface]")).to_have_count(0)
    fresh.close()
    item.press("Enter")
    expect(heading).to_have_text(title)
    expect(page.locator("[data-extension-surface]")).to_have_count(1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True, help="Fresh authorized local preview URL for an already enabled UI extension")
    parser.add_argument("--title", required=True, help="Installed extension surface title")
    parser.add_argument("--chromium", required=True)
    args = parser.parse_args()

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium)
        context = browser.new_context(viewport={"width": 1200, "height": 820})
        page = context.new_page()
        verify(page, args.url, args.title)
        browser.close()


if __name__ == "__main__":
    main()
