"""Exercise real Svelte controls on the packed Stage 01 build with no live providers."""
import argparse
import hashlib
import json
from pathlib import Path
from subprocess import DEVNULL, PIPE, Popen, TimeoutExpired
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", help="Use a specific installed Chromium executable.")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    original = "Generated Foundry browser check: original"
    revised = "Generated Foundry browser check: revised"

    def start(log, *flags):
        process = Popen(
            ["node", "--disable-warning=ExperimentalWarning",
             "scripts/preview-disposable-branch-tree.mts", *flags],
            cwd=root, stdin=DEVNULL, stdout=PIPE, stderr=log, text=True,
        )
        processes.append(process)
        line = process.stdout.readline()
        assert line, "Disposable fixture did not start"
        return process, json.loads(line)

    def stop(process):
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except TimeoutExpired:
                process.kill()
                process.wait()

    def open_checkout(page, fixture):
        bootstrap = fixture["bootstrap"]
        parsed = urlsplit(bootstrap)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        endpoint = origin + "/api/inspection/native"
        assert page.request.get(endpoint).status == 401
        page.goto(bootstrap)
        response = page.request.get(endpoint)
        assert response.ok
        inspection = response.json()
        assert inspection["state"] == "available"
        assert [p["id"] for p in inspection["profiles"]] == ["tori", "tori.reviewer"]
        for key, names in (
            ("versionActionTraces", {"save", "previous", "next"}),
            ("chatActionTraces", {"rename", "archive", "restore"}),
        ):
            assert set(inspection[key]) == names
            assert all(trace["state"] == "available" for trace in inspection[key].values())
        deletion = inspection["deleteOwnerCommand"]
        assert deletion["execution"] == "governed-owner-command"
        assert deletion["releaseVersion"] == inspection["selection"]["releaseVersion"]
        source = root / "declaration/declarations/archived-tree-delete.yaml"
        assert deletion["sourceStamp"] == "sha256:" + hashlib.sha256(source.read_bytes()).hexdigest()
        return inspection["selection"]

    def show_original_and_revised(page):
        previous = page.get_by_role("button", name="Previous version", exact=True)
        previous.focus()
        page.keyboard.press("Enter")
        expect(page.get_by_text(original, exact=True)).to_be_visible()
        next_version = page.get_by_role("button", name="Next version", exact=True)
        next_version.focus()
        page.keyboard.press("Enter")
        expect(page.get_by_text(revised, exact=True)).to_be_visible()

    processes = []
    with TemporaryDirectory(prefix="tori-foundry-browser-") as logdir:
        try:
            with (Path(logdir) / "host.log").open("w") as log, sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=args.chromium)
                process, fixture = start(log, "--fresh-disposable", "var/browser-build")
                page = browser.new_page(viewport={"width":1200, "height":830})
                page.set_default_timeout(8000)
                main_release = open_checkout(page, fixture)
                page.get_by_role("button", name="New chat", exact=True).click()
                expect(page.get_by_role("heading", name="Conversation 2", exact=True)).to_be_visible()
                prompt = page.get_by_role("textbox").last
                prompt.press_sequentially(original, delay=10)
                expect(prompt).to_have_value(original)
                page.get_by_role("button", name="Send", exact=True).click()
                expect(page.get_by_role("button", name="Copy message", exact=True)).to_have_count(2)
                page.get_by_role("button", name="Edit message", exact=True).click()
                editor = page.get_by_role("textbox", name="Edit message", exact=True)
                expect(editor).to_be_focused()
                expect(editor).to_have_value(original)
                editor.fill(revised)
                page.get_by_role("button", name="Cancel", exact=True).click()
                expect(page.get_by_text(original, exact=True)).to_be_visible()
                page.get_by_role("button", name="Edit message", exact=True).click()
                editor.fill(revised)
                page.get_by_role("button", name="Save", exact=True).click()
                expect(page.get_by_text(revised, exact=True)).to_be_visible()
                expect(page.get_by_role("heading", name="Conversation 2", exact=True)).to_be_visible()
                expect(page.get_by_role("button", name="Copy message", exact=True)).to_have_count(2)
                page.set_viewport_size({"width":390, "height":820})
                show_original_and_revised(page)
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                stop(process)
                process, resumed = start(
                    log, "--resume-disposable", "var/browser-build", fixture["directory"],
                )
                cold = browser.new_page(viewport={"width":1200, "height":830})
                cold.set_default_timeout(8000)
                after = open_checkout(cold, resumed)
                assert after["releaseVersion"] == main_release["releaseVersion"]
                assert after["structureDigest"] == main_release["structureDigest"]
                saved_chat = cold.get_by_role("button", name="Conversation 2", exact=True)
                expect(saved_chat).to_be_visible()
                if not cold.get_by_role("heading", name="Conversation 2", exact=True).is_visible():
                    saved_chat.click()
                expect(cold.get_by_text(revised, exact=True)).to_be_visible()
                cold.set_viewport_size({"width":390, "height":820})
                show_original_and_revised(cold)
                print("PASS: runtime inspection, same-chat Edit/Cancel/Save, narrow keyboard "
                      "version switching and cold restart on the exact installed build.")
        finally:
            for process in reversed(processes):
                stop(process)


if __name__ == "__main__":
    main()
