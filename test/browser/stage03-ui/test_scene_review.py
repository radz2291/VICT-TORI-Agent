"""Browser walkthrough for the installed Scene Review question gate.

Run only against a disposable workspace after the authorized host is running.
This checks presentation and keyboard behavior; link native receipts separately.
"""
import argparse

from playwright.sync_api import expect, sync_playwright


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True, help="Loopback URL for the disposable, installed Scene Review workspace")
    parser.add_argument("--chromium", required=True)
    args = parser.parse_args()

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium)
        page = browser.new_page(viewport={"width": 390, "height": 820})
        page.goto(args.url)
        workspace = page.get_by_role("main")
        top_heading = workspace.get_by_role("heading", level=1)
        chat_title = top_heading.text_content()
        expect(workspace.locator(".chat-page")).to_have_count(1)

        workspace.get_by_role("button", name="Scene Review", exact=True).press("Enter")
        expect(top_heading).to_have_text("Scene Review")
        expect(workspace.locator(".chat-page")).to_have_count(0)
        note = workspace.get_by_role("textbox", name="Scene note")
        note.fill("Fictional scene: a lantern stays lit on an empty pier.\nThe next shot is an empty shoreline.")
        workspace.get_by_role("button", name="Review scene", exact=True).press("Enter")

        question = workspace.get_by_role("radiogroup")
        expect(question).to_have_count(1)
        choice = question.get_by_role("radio").first
        expect(choice).to_be_focused()
        choice.press("Space")
        expect(choice).to_have_attribute("aria-checked", "true")
        for width in (1200, 390):
            page.set_viewport_size({"width": width, "height": 820})
            expect(question).to_have_count(1)
            expect(choice).to_be_focused()
            expect(choice).to_have_attribute("aria-checked", "true")
            expect(workspace.locator(".chat-page")).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        page.reload()
        expect(top_heading).to_have_text("Scene Review")
        expect(workspace.locator(".chat-page")).to_have_count(0)
        expect(question).to_have_count(1)
        expect(choice).to_be_focused()
        choice.press("Space")
        workspace.get_by_role("button", name="Submit answer", exact=True).press("Enter")
        expect(question).to_have_count(0)
        expect(workspace.get_by_role("status").get_by_text("Review complete.")).to_be_visible()

        workspace.get_by_role("button", name="Back to chat").press("Enter")
        expect(top_heading).to_have_text(chat_title or "")
        expect(top_heading).to_be_focused()
        expect(workspace.locator(".chat-page")).to_have_count(1)
        browser.close()


if __name__ == "__main__":
    main()
