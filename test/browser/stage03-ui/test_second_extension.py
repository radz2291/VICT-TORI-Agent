"""Prove the same installed browser route with a registered second package, not another product feature."""
import argparse
import json
import subprocess
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from test_gate3_shell import verify


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", required=True)
    parser.add_argument("--assets", required=True, type=Path)
    parser.add_argument("--node", default="node")
    args = parser.parse_args()
    launcher = Path(__file__).with_name("start-second-extension.mts")
    process = subprocess.Popen([args.node, "--disable-warning=ExperimentalWarning", str(launcher), str(args.assets.resolve())],
                               text=True, stdout=subprocess.PIPE)
    try:
        line = process.stdout.readline()
        if not line:
            raise RuntimeError("The second extension preview did not start.")
        bootstrap = json.loads(line)["bootstrap"]
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            context = browser.new_context(viewport={"width": 1200, "height": 820})
            page = context.new_page()
            verify(page, bootstrap, "UI extension proof")
            expect(page.get_by_text("A second registered extension surface.", exact=True)).to_be_visible()
            context.close()
            browser.close()
        print("PASS: generic toggle UX and native document rendered for the second registered extension.")
    finally:
        process.terminate()
        try:
            process.wait(15)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
            raise AssertionError("Second extension preview did not settle on shutdown.")


if __name__ == "__main__":
    main()
