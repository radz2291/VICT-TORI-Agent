"""Exercise actual Scene Review edit recovery without saving a hidden revision."""
import argparse
import json
import subprocess
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from test_gate3_shell import settings, verify


def verify_brief(page):
    title = "Scene Review"
    heading = page.locator("main h1")
    chat = heading.text_content()
    workspace = page.get_by_role("button", name=title, exact=True)
    workspace.press("Enter")
    page.get_by_role("textbox", name="Scene note", exact=True).fill("A fictional lantern lights an empty pier.")
    page.get_by_role("button", name="Review scene", exact=True).press("Enter")
    choice = page.get_by_role("radiogroup").get_by_role("radio").first
    expect(choice).to_be_focused()
    choice.press("Space")
    page.get_by_role("button", name="Submit answer", exact=True).press("Enter")
    page.get_by_role("button", name="Draft brief", exact=True).press("Enter")
    page.get_by_role("button", name="Open revision brief", exact=True).press("Enter")
    textbox = page.get_by_role("textbox", name="Brief text", exact=True)
    expect(textbox).to_be_visible()
    saved = textbox.input_value()
    draft = saved + "\nUnsaved edit, safely retained on this tab."
    textbox.fill(draft)
    settings(page, title)
    page.get_by_role("button", name="Disable " + title, exact=True).press("Enter")
    expect(heading).to_have_text(chat or "")
    expect(heading).to_be_focused()
    expect(textbox).to_have_count(0)
    settings(page, title)
    page.get_by_role("button", name="Enable " + title, exact=True).press("Enter")
    expect(heading).to_have_text("Settings")
    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    workspace.press("Enter")
    page.get_by_role("button", name="Open revision brief", exact=True).press("Enter")
    expect(textbox).to_have_value(draft)
    expect(page.get_by_text("Unsaved draft restored. Nothing was saved.", exact=True)).to_be_visible()
    expect(page.get_by_role("radio", name="Revision 1 (latest)", exact=True)).to_have_count(1)
    page.get_by_role("button", name="Save revision", exact=True).press("Enter")
    expect(page.get_by_text("Revision saved.", exact=True)).to_be_visible()
    expect(page.get_by_role("radio", name="Revision 2 (latest)", exact=True)).to_have_count(1)
    page.get_by_role("radio", name="Revision 1", exact=True).press("Space")
    expect(page.get_by_role("heading", name="Revision 1", exact=True)).to_be_visible()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", required=True, type=Path)
    parser.add_argument("--chromium", required=True)
    parser.add_argument("--node", default="node")
    args = parser.parse_args()
    command = [args.node, "--disable-warning=ExperimentalWarning",
               "scripts/preview-stage03-scene-review.mts", "--fresh-generated", str(args.assets.resolve())]
    process = subprocess.Popen(command, text=True, stdout=subprocess.PIPE)
    try:
        line = process.stdout.readline()
        if not line:
            raise RuntimeError("The Scene Review preview did not start.")
        bootstrap = json.loads(line)["bootstrap"]
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            context = browser.new_context(viewport={"width": 1200, "height": 820})
            page = context.new_page()
            verify(page, bootstrap, "Scene Review")
            page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
            verify_brief(page)
            context.close()
            browser.close()
        print("PASS: actual Scene Review toggled gracefully; recovered unsaved brief edit required explicit save.")
    finally:
        process.terminate()
        try:
            process.wait(15)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
            raise AssertionError("Scene Review preview did not settle on shutdown.")


if __name__ == "__main__":
    main()
