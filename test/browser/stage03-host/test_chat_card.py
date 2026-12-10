"""Installed Stage 3 chat/card proof. The generated Mastra model is NOT live-provider qualification."""
import argparse
import json
from pathlib import Path
from queue import Queue
import subprocess
import sys
from threading import Thread

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "test/browser/stage03-ui"))
from test_gate3_shell import loopback, settings

PROMPT = "Review this fictional scene: a lantern lights an empty pier. Let me choose the direction."
FIXTURE_REPLY = "The fictional scene review is ready. We can discuss the composition here."
ORDINARY_REPLY = "This is a generated Tori preview response."


def run(args):
    process = subprocess.Popen(
        [args.node, "--disable-warning=ExperimentalWarning", "test/browser/stage03-host/hold-card-preview.mts",
         str(args.assets.resolve())], cwd=ROOT, text=True, stdin=subprocess.PIPE,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    held = Queue()

    def watch():
        for line in process.stderr:
            if line.strip() == "HELD_COMPLETED_OFFER":
                held.put(True)

    Thread(target=watch, daemon=True).start()
    try:
        first_line = process.stdout.readline()
        assert first_line, "Generated fixture did not start"
        info = json.loads(first_line)
        loopback(info["bootstrap"])
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            page = browser.new_page(viewport={"width": 1200, "height": 800})
            page.goto(info["bootstrap"])
            server = loopback(page.url)
            cards = page.locator("[data-chat-extension-card]")
            composer = page.locator(".chat-page textarea").last
            original_heading = page.locator("main h1").text_content()

            def send(message):
                expect(composer).to_be_visible()
                composer.press_sequentially(message)
                page.get_by_role("button", name="Send", exact=True).press("Enter")

            def toggle(on):
                settings(page, "Scene Review")
                page.get_by_role("button", name=("Enable " if on else "Disable ") + "Scene Review", exact=True).press("Enter")
                nav = page.get_by_role("navigation", name="Workspace extensions").get_by_role("button", name="Scene Review", exact=True)
                expect(nav).to_have_count(int(on))
                if page.get_by_role("button", name="Back to chat", exact=True).is_visible():
                    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
                expect(page.locator("main h1")).to_have_text(original_heading)

            send(PROMPT)
            expect(cards).to_have_count(1)
            expect(page.get_by_text(FIXTURE_REPLY, exact=True)).to_have_count(1)
            # The populated native transcript must use the available height,
            # with the composer below the feed instead of overlapping it.
            for width, height in [(763, 678), (390, 680), (1200, 800)]:
                page.set_viewport_size({"width": width, "height": height})
                feed = page.get_by_test_id("conversation-feed").bounding_box()
                input_box = composer.bounding_box()
                assert feed and input_box, (width, feed, input_box)
                assert feed["height"] >= height * .45, (width, feed)
                assert input_box["y"] >= feed["y"] + feed["height"] - 1, (width, feed, input_box)
                assert input_box["y"] + input_box["height"] <= height, (width, input_box)
            expect(page.get_by_text("Which direction should this scene take?", exact=True)).to_be_visible()
            cards.get_by_role("radio", name="Keep the framing").press("Space")
            endpoint = server + "/api/workspace"
            with page.expect_request(lambda rq: rq.url == endpoint and rq.method == "POST"
                                     and rq.post_data_json["action"] == "chat-extension-answer") as captured:
                cards.get_by_role("button", name="Submit direction", exact=True).press("Enter")
            exact_answer = captured.value.post_data_json
            expect(cards.get_by_text("Selected: Keep the framing", exact=True)).to_be_visible()
            headers = {"Origin": server}
            assert page.request.post(endpoint, headers=headers, data=exact_answer).status == 200
            altered = json.loads(json.dumps(exact_answer))
            altered["answer"]["requestId"] += "-different"
            assert page.request.post(endpoint, headers=headers, data=altered).status == 409
            page.reload()
            expect(cards.get_by_text("Selected: Keep the framing", exact=True)).to_be_visible()

            send(PROMPT)
            assert held.get(timeout=12), "Second native offer was not held after its completed receipt"
            expect(cards).to_have_count(1)  # only the already answered first card
            toggle(False)
            expect(cards).to_have_count(0)
            expect(page.get_by_text(FIXTURE_REPLY, exact=True)).to_have_count(1)
            assert page.request.post(endpoint, headers=headers, data=exact_answer).status == 409
            toggle(True)
            expect(cards).to_have_count(1)
            expect(cards.get_by_text("Selected: Keep the framing", exact=True)).to_be_visible()
            assert cards.get_attribute("data-chat-extension-card") == exact_answer["answer"]["cardId"]
            expect(cards.get_by_role("button")).to_have_count(0)
            process.stdin.write("release\n")
            process.stdin.flush()
            expect(page.get_by_text(FIXTURE_REPLY, exact=True)).to_have_count(2)
            expect(cards).to_have_count(1)  # the held, uncommitted offer never appears
            assert page.request.post(endpoint, headers=headers, data=exact_answer).status == 409

            send(PROMPT)
            expect(cards).to_have_count(2)
            expect(page.get_by_text(FIXTURE_REPLY, exact=True)).to_have_count(3)
            fresh_card_id = cards.last.get_attribute("data-chat-extension-card")
            assert fresh_card_id != exact_answer["answer"]["cardId"]
            expect(cards.last.get_by_role("button", name="Submit direction")).to_be_visible()
            toggle(False)
            expect(cards).to_have_count(0)
            page.reload()
            expect(cards).to_have_count(0)
            toggle(True)
            expect(cards).to_have_count(2)
            assert cards.last.get_attribute("data-chat-extension-card") == fresh_card_id
            expect(cards.last.get_by_text("This choice is no longer available.", exact=True)).to_be_visible()
            expect(cards.get_by_role("button")).to_have_count(0)
            page.reload()
            expect(cards).to_have_count(2)
            expect(cards.first.get_by_text("Selected: Keep the framing", exact=True)).to_be_visible()
            toggle(False)
            send(PROMPT)
            expect(page.get_by_text(ORDINARY_REPLY, exact=True)).to_have_count(1)
            expect(cards).to_have_count(0)
            send("Ordinary chat stays usable without the extension.")
            expect(page.get_by_text(ORDINARY_REPLY, exact=True)).to_have_count(2)
            expect(page.get_by_text(FIXTURE_REPLY, exact=True)).to_have_count(3)
            expect(cards).to_have_count(0)
            browser.close()
        print("PASS installed browser: native typed card / same-session answer and accepted replay / conflict / reload / held native result fenced / fresh grant / ordinary chat. Deterministic provider only.")
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(15)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--chromium", required=True)
    parser.add_argument("--node", default="node")
    run(parser.parse_args())
