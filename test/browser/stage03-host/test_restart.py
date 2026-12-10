"""Browser and HTTP continuity proof on an isolated compiled Tori preview."""
import argparse
import json
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[3]
PREFIX = "/api/extensions/surfaces/tori.scene-review/tori.scene-review.workspace/"
SCENE = PREFIX + "1/0"  # ordinary preview has no corresponding registration

def scene_route(page, server):
    response = page.request.get(server + "/api/workspace")
    assert response.ok
    surface, = [item for item in response.json()["extensionSurfaces"] if item["id"] == "tori.scene-review.workspace"]
    activation = surface["activation"]
    return PREFIX + f'{activation["selectionOccurrence"]}/{activation["epoch"]}'

LAUNCH = "scripts/preview-stage03-scene-review.mts"
NOTE = "A fictional lantern marks the harbor."


def run(args):
    processes = []

    def boot(launcher=LAUNCH, prior=None):
        command = [args.node, "--disable-warning=ExperimentalWarning", launcher,
                   "--resume-generated" if prior else "--fresh-generated", str(args.assets)]
        if prior:
            command.append(prior)
        process = subprocess.Popen(command, cwd=ROOT, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        processes.append(process)
        line = process.stdout.readline()
        if not line:
            raise RuntimeError(process.stderr.read())
        return process, json.loads(line)

    def stop(process):
        process.terminate()
        try:
            process.wait(15)
        except subprocess.TimeoutExpired as exc:
            process.kill()
            process.wait()
            raise AssertionError("Generated preview did not settle on shutdown") from exc
        assert process.returncode == 0

    def origin(url):
        value = urlsplit(url)
        return f"{value.scheme}://{value.netloc}"

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chromium)
            ordinary, metadata = boot("scripts/preview-stage02-extensions.mts")
            page = browser.new_page()
            page.goto(metadata["bootstrap"])
            assert page.locator("html").get_attribute("data-tori-scene-review") is None
            assert page.request.get(origin(page.url) + (PREFIX + "1/0")).status == 404
            page.close()
            stop(ordinary)

            process, metadata = boot()
            page = browser.new_page(viewport={"width": 390, "height": 820})
            page.goto(metadata["bootstrap"])
            page.get_by_role("button", name="Open extension workspace", exact=True).click()
            page.get_by_role("option", name="Scene Review", exact=True).click()
            fragment = urlsplit(page.url).fragment
            server = origin(page.url)
            SCENE = scene_route(page, server)
            expect(page.get_by_role("heading", name="Scene Review", exact=True)).to_be_visible()
            expect(page.locator(".chat-page")).to_have_count(0)
            assert page.request.get(server + SCENE).status == 200
            unauthenticated = playwright.request.new_context()
            assert unauthenticated.get(server + SCENE).status == 401
            unauthenticated.dispose()
            before = page.request.get(server + SCENE).json()
            assert before["document"]["plan"]["diagnostics"] == []
            assert before["projection"]["canStop"] is False
            page.get_by_role("textbox", name="Scene note").fill(NOTE)
            page.get_by_role("button", name="Review scene", exact=True).press("Enter")
            expect(page.get_by_role("radiogroup")).to_have_count(1)
            waiting = page.request.get(server + SCENE).json()["projection"]
            assert waiting["sessionId"] == before["projection"]["sessionId"]
            assert waiting["run"]["state"] == "waiting"
            assert waiting["submittedNote"] == NOTE
            expect(page.get_by_text(NOTE, exact=True)).to_be_visible()
            stop(process)

            process, resumed = boot(prior=metadata["directory"])
            page.goto(resumed["bootstrap"] + "#" + fragment)
            server = origin(page.url)
            expect(page.get_by_role("radiogroup")).to_have_count(1)
            expect(page.locator(".chat-page")).to_have_count(0)
            recovered = page.request.get(server + SCENE).json()["projection"]
            assert recovered["sessionId"] == waiting["sessionId"]
            assert recovered["run"] == waiting["run"]
            assert recovered["question"] == waiting["question"]
            expect(page.get_by_text(NOTE, exact=True)).to_be_visible()

            page.get_by_role("radio").first.press("Space")
            with page.expect_request(lambda request: request.method == "POST" and request.url == server + SCENE) as action:
                page.get_by_role("button", name="Submit answer", exact=True).press("Enter")
            exact = action.value.post_data_json
            expect(page.get_by_text("Review complete.", exact=True)).to_be_visible()
            expect(page.get_by_role("textbox", name="Scene note")).to_have_value(NOTE)
            page.reload()
            expect(page.get_by_role("textbox", name="Scene note")).to_have_value(NOTE)
            assert page.request.post(server + SCENE, data=exact).status == 403
            assert page.request.post(server + SCENE, headers={"Origin": server}, data=exact).status == 200
            altered = json.loads(json.dumps(exact))
            altered["command"]["intent"]["input"]["requestId"] += "-second"
            assert page.request.post(server + SCENE, headers={"Origin": server}, data=altered).status == 409
            done = page.request.get(server + SCENE).json()["projection"]
            assert done["run"] == dict(waiting["run"], state="completed")
            assert done["sessionId"] == waiting["sessionId"]
            assert "question" not in done and done["choice"] == "keep"

            page.get_by_role("button", name="Back to chat").press("Enter")
            expect(page.locator(".chat-page")).to_have_count(1)
            assert page.request.get(server + SCENE).json()["projection"]["sessionId"] == waiting["sessionId"]
            browser.close()
            stop(process)
            print("PASS ordinary-mode exclusion, selected document, no chat, process restart, one typed answer, original session")
    finally:
        for process in processes:
            if process.poll() is None:
                stop(process)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--chromium", required=True)
    parser.add_argument("--node", default="node")
    values = parser.parse_args()
    values.assets = values.assets.resolve()
    run(values)
