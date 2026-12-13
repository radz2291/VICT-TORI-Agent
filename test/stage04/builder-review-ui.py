"""Disposable, ordinary Chromium user entry and exact Settings approval."""
from contextlib import closing
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import sys
from playwright.sync_api import expect, sync_playwright

cfg = json.load(sys.stdin)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=cfg["chromium"])
    page = browser.new_page(viewport={"width": 390, "height": 820})
    page.goto(cfg["bootstrap"])
    composer = page.get_by_role("textbox").last
    expect(composer).to_be_visible()
    composer.fill(cfg["prompt"])
    page.get_by_role("button", name="Send", exact=True).press("Enter")
    approval = page.get_by_role("region", name="Extension Builder approval")
    prepare = approval.get_by_role("button", name="Prepare candidate", exact=True)
    expect(prepare).to_be_visible(timeout=20000)
    link = page.get_by_role("button", name="Preview Film Practice Log", exact=True)
    expect(link).to_have_count(0)
    ledger = Path(cfg["directory"]) / "stage04-worker.sqlite"
    with closing(sqlite3.connect(ledger.as_uri() + "?mode=ro", uri=True)) as database:
        assert database.execute("SELECT count(*) FROM tori_worker_commit_v1").fetchone()[0] == 0
    with page.expect_response(lambda r: r.url.endswith("/api/workspace") and r.request.method == "POST"
                              and r.request.post_data_json["action"] == "decide-builder-preparation") as decision:
        prepare.press("Enter")
    assert decision.value.status == 200
    approved = decision.value.request.post_data_json
    assert approved["decision"] == "approved"
    repeat = page.context.request.post(cfg["origin"] + "/api/workspace",headers={"origin":cfg["origin"]},data=approved)
    assert repeat.status == 409
    expect(link).to_be_visible(timeout=20000)
    page.wait_for_function("async () => (await (await fetch('/api/environment/extension-review')).json()).review !== null", timeout=15000)
    with page.expect_response(lambda r: "/api/extensions/surfaces/" in r.url and r.request.method == "GET") as opened:
        link.press("Enter")
    assert opened.value.status == 200, opened.value.text()
    projection = opened.value.json()["review"]
    assert projection["title"] == "Film Practice Log"
    assert projection["preview"]["plan"]["actions"]
    expect(page.get_by_role("region", name="Read-only stock preview")).to_be_visible()
    expect(page.get_by_label("Practice date", exact=False)).to_be_visible()

    endpoint = opened.value.url.split("?", 1)[0]
    activation = opened.value.json()["activation"]

    def command_response(response, kind):
        return (response.url == endpoint and response.request.method == "POST"
                and response.request.post_data_json["command"]["kind"] == kind)

    try_button = page.get_by_role("button", name="Try form", exact=True)
    with page.expect_response(lambda r: command_response(r, "try-form")) as started:
        try_button.press("Enter")
    trial = started.value.json()
    assert started.value.status == 200 and trial["ok"] and "form" in trial
    assert not any(k in trial for k in ("origin", "bootstrap", "cookie", "url"))
    activate = trial["previewId"]
    stage = trial["form"]["plan"]["actions"]
    assert stage.keys() == projection["preview"]["plan"]["actions"].keys()
    pane = page.get_by_role("region", name="Interactive isolated form")
    expect(pane).to_be_visible()
    saved_records = pane.get_by_role("region", name="Saved records")
    expect(saved_records.get_by_text("No saved records yet.", exact=True)).to_be_visible()
    pane.get_by_label("Practice date", exact=False).fill("2026-11-18")
    pane.get_by_label("What I practiced", exact=False).fill("Timed a locked-off reveal.")
    pane.get_by_label("What worked", exact=False).fill("A longer hold clarified the reveal.")
    pane.get_by_label("Why it worked", exact=False).fill("There was time to notice the change in the frame.")
    pane.get_by_label("Next experiment", exact=False).fill("Test a new angle.")

    def trial_rows():
        paths = list(Path(cfg["scratch"]).glob("tori-stage04-detached-form-*/stage04-worker.sqlite"))
        assert len(paths) == 1, "Expected exactly one detached broker in this test's scratch directory"
        with closing(sqlite3.connect(paths[0].as_uri() + "?mode=ro", uri=True)) as database:
            return [json.loads(row[0]) for row in database.execute(
                "SELECT payload FROM tori_worker_commit_v1 WHERE kind=? ORDER BY rowid", ("artifact.append",))]

    source = pane.get_by_label("Source link", exact=False)
    save_button = pane.get_by_test_id("form-submit")
    validation_text = "Use an https:// link or leave this blank."
    for invalid_link in ("http.notes.example.invalid", "http://notes.example.invalid/sample"):
        source.fill(invalid_link)
        with page.expect_response(lambda r: command_response(r, "save-form")) as invalid:
            save_button.press("Enter")
        assert invalid.value.status == 422
        assert invalid.value.json() == {"ok": False, "code": "CONTRACT_REJECTED", "fieldErrors": {"source": validation_text}}
        expect(pane.get_by_text(validation_text, exact=True)).to_be_visible()
        expect(source).to_have_attribute("aria-invalid", "true")
        expect(source).to_be_focused()
        expect(source).to_have_value(invalid_link)
        expect(pane.get_by_label("Practice date", exact=False)).to_have_value("2026-11-18")
        expect(pane.get_by_label("What I practiced", exact=False)).to_have_value("Timed a locked-off reveal.")
        expect(pane.get_by_label("What worked", exact=False)).to_have_value("A longer hold clarified the reveal.")
        expect(pane.get_by_label("Why it worked", exact=False)).to_have_value("There was time to notice the change in the frame.")
        expect(pane.get_by_label("Next experiment", exact=False)).to_have_value("Test a new angle.")
        assert not trial_rows(), "A rejected link inserted a broker row"

    sample = "https://notes.example.invalid/shot"
    source.fill(sample)
    expect(pane.get_by_text(validation_text, exact=True)).not_to_be_visible()
    with page.expect_response(lambda r: command_response(r, "save-form")) as https_saved:
        save_button.press("Enter")
    assert https_saved.value.status == 200
    expect(pane.get_by_test_id("action-success")).not_to_be_empty()
    assert [row["source"] for row in trial_rows()] == [sample]
    expect(saved_records.get_by_text("Timed a locked-off reveal.", exact=True)).to_be_visible()
    expect(saved_records.get_by_role("heading", name="2026-11-18", exact=True)).to_be_visible()
    pane.get_by_label("What I practiced", exact=False).fill("Changed the reveal to a lateral move.")
    pane.get_by_label("Next experiment", exact=False).fill("Compare a slower dolly.")
    source.fill("")
    with page.expect_response(lambda r: command_response(r, "save-form")) as saved:
        pane.get_by_test_id("form-submit").press("Enter")
    assert saved.value.status == 200, saved.value.text()
    expect(pane.get_by_test_id("action-success")).not_to_be_empty()
    body = saved.value.request.post_data_json
    assert body["command"]["previewId"] == activate

    samples = trial_rows()
    assert len(samples) == 2 and samples[0]["source"] == sample and "source" not in samples[1]
    expect(saved_records.get_by_text("Changed the reveal to a lateral move.", exact=True)).to_be_visible()
    count = saved_records.get_by_role("listitem").filter(has_text="Distinct dates")
    latest = saved_records.get_by_role("listitem").filter(has_text="Next experiment").filter(has_text="Compare a slower dolly.").first
    expect(count).to_have_text("Distinct dates — 1")
    expect(latest).to_have_text("Next experiment — Compare a slower dolly.")
    expect(saved_records.get_by_role("heading", name="2026-11-18", exact=True)).to_have_count(1)
    with page.expect_response(lambda r: command_response(r, "read-records")) as older:
        saved_records.get_by_role("button", name="Next records", exact=True).press("Enter")
    assert older.value.status == 200
    assert older.value.request.post_data_json["command"]["cursor"]
    assert set(older.value.json()) == {"ok", "projection"}
    expect(saved_records.get_by_text("Timed a locked-off reveal.", exact=True)).to_be_visible()
    expect(count).to_have_text("Distinct dates — 1")
    expect(latest).to_have_text("Next experiment — Compare a slower dolly.")
    saved_records.get_by_role("button", name="Previous records", exact=True).press("Enter")
    expect(saved_records.get_by_text("Changed the reveal to a lateral move.", exact=True)).to_be_visible()
    expect(pane.get_by_label("Next experiment", exact=False)).to_have_value("Compare a slower dolly.")

    def note_submission(request):
        if request.url == endpoint and request.method == "POST":
            attempts.append(request)
    attempts = []
    page.on("request", note_submission)
    page.clock.set_fixed_time(datetime.fromtimestamp((trial["expiresAt"] + 1000) / 1000, timezone.utc))
    source.fill("https://notes.example.invalid/held-draft")
    save_button.press("Enter")
    expect(pane.get_by_test_id("action-error")).to_contain_text("This test form expired.")
    expect(source).to_have_value("https://notes.example.invalid/held-draft")
    expect(pane.get_by_label("What I practiced", exact=False)).to_have_value("Changed the reveal to a lateral move.")
    expect(saved_records).not_to_be_visible()
    assert not attempts and trial_rows() == samples
    page.remove_listener("request", note_submission)
    page.clock.set_fixed_time(datetime.now(timezone.utc))

    def post(payload):
        return page.context.request.post(endpoint, headers={"origin": cfg["origin"]}, data=payload)
    assert post(body).status == 409
    forged = {**body, "command": {**body["command"], "actionId": "other.save"}}
    assert post(forged).status == 404
    bad_scope = {**body, "command": {**body["command"], "candidateId": "f" * 32}}
    assert post(bad_scope).status == 404
    new_browser_context = browser.new_context()
    assert new_browser_context.request.post(endpoint, headers={"origin": cfg["origin"]}, data=body).status == 401
    new_browser_context.close()
    with page.expect_response(lambda r: command_response(r, "close-form")) as closed:
        pane.get_by_role("button", name="Close test form", exact=True).press("Enter")
    assert closed.value.status == 200
    assert post(body).status == 409
    assert post(older.value.request.post_data_json).status == 409
    with page.expect_response(lambda r: command_response(r, "try-form")) as restarted:
        page.get_by_role("button", name="Try form", exact=True).press("Enter")
    assert restarted.value.json()["previewId"] != activate
    expect(saved_records.get_by_text("No saved records yet.", exact=True)).to_be_visible()
    expect(page.get_by_role("region", name="Interactive isolated form").get_by_label("What worked", exact=False)).to_have_value("")
    review_link = page.get_by_role("link", name="Open installation review in Settings", exact=True)
    expect(review_link).to_be_visible(timeout=15000)
    assert review_link.get_attribute("href") == "#extensions-review/" + projection["reviewId"]
    state = page.context.request.get(cfg["origin"] + "/api/environment/extensions").json()
    assert not any(row["state"] == "enabled" and "film-practice-log" in row["id"] for row in state["entries"])
    with page.expect_response(lambda r: "/api/environment/extension-review?id=" in r.url and r.request.method == "GET") as selected:
        review_link.press("Enter")
    exact = selected.value.json()["review"]
    assert exact["id"] == projection["reviewId"] and exact["candidateId"] == projection["candidateId"]
    wrong = page.context.request.get(cfg["origin"] + "/api/environment/extension-review?id=00000000-0000-0000-0000-000000000000")
    assert wrong.status == 200 and wrong.json()["review"] is None
    expect(page.get_by_role("heading", name="Built extension review", exact=True)).to_be_visible()
    approve = page.get_by_role("button", name="Approve installation", exact=True)
    expect(approve).to_be_visible()
    with page.expect_response(lambda r: r.url.endswith("/api/environment/extension-review") and r.request.method == "POST") as decision:
        approve.press("Enter")
    assert decision.value.status == 200, decision.value.text()
    assert decision.value.json()["status"] == "ready"
    assert decision.value.json()["occurrence"] > projection["base"]["occurrence"]
    expect(page.get_by_text("Extension installed.", exact=True)).to_be_visible()
    # The explicit selection invalidates the old Builder activation/preview.
    assert post(body).status in (404, 409)
    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    page.get_by_label("Open extension workspace").press("Enter")
    page.get_by_role("option", name="Film Practice Log", exact=True).click()
    expect(page.get_by_role("region", name="Saved records").get_by_text("No saved records yet.", exact=True)).to_be_visible()
    browser.close()
