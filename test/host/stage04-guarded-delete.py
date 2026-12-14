"""Exercise the real cumulative archived-chat controls inside a disposable lease."""
import json
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


config = json.load(sys.stdin)
endpoint = "/api/conversation-deletion"
target = config["target"]
keeper = config["keeper"]


def control(page, label):
    return page.get_by_role("button", name=label, exact=True).filter(visible=True)


def new_named_chat(page, title):
    active = page.locator('.conversation-row button[aria-current="page"]')
    before = active.inner_text()
    control(page, "New chat").click()
    expect(active).not_to_have_text(before)
    row = page.locator(".conversation-row").filter(has=page.locator('button[aria-current="page"]'))
    row.get_by_role("button", name="Actions for " + active.inner_text(), exact=True).click()
    page.get_by_role("menuitem", name="Rename", exact=True).click()
    dialog = page.get_by_role("dialog", name="Rename chat", exact=True)
    dialog.get_by_label("Chat name", exact=True).fill(title)
    control(dialog, "Save name").press("Enter")
    expect(row.get_by_role("button", name=title, exact=True)).to_be_visible()


def send(page, fixture):
    page.get_by_role("textbox").last.fill(fixture["prompt"])
    control(page, "Send").press("Enter")
    reply(page, fixture)


def reply(page, fixture):
    feed = page.get_by_test_id("conversation-feed")
    expect(feed.get_by_text(fixture["reply"], exact=True)).to_be_visible(timeout=20_000)
    expect(page.get_by_text("Response complete", exact=True)).to_be_visible(timeout=20_000)


def archive(page, title):
    control(page, "Actions for " + title).click()
    page.get_by_role("menuitem", name="Archive", exact=True).click()
    expect(page.locator(".conversation-row").get_by_role("button", name=title, exact=True)).to_have_count(0)


def open_archives(page):
    control(page, "Archived chats").click()
    dialog = page.get_by_role("dialog", name="Archived chats", exact=True)
    expect(dialog).to_be_visible()
    return dialog


def delete_response(response, operation):
    request = response.request
    return (
        urlsplit(response.url).path == endpoint
        and request.method == "POST"
        and request.post_data_json.get("operation") == operation
    )


def prepare_delete(page, archive_dialog, title):
    with page.expect_response(lambda response: delete_response(response, "prepare")) as prepared:
        control(archive_dialog, "Delete " + title).press("Enter")
    response = prepared.value
    assert response.ok
    receipt = response.json()
    assert receipt["status"] == "confirmation-required"
    assert receipt["title"] == title
    dialog = page.get_by_role("alertdialog", name="Delete " + title + "?", exact=True)
    expect(dialog).to_be_visible()
    expect(dialog.get_by_text("This permanently deletes this chat and its messages. You cannot restore it.")).to_be_visible()
    return dialog, receipt, response.request.post_data_json


def confirm_delete(page, dialog, expected_status):
    with page.expect_response(lambda response: delete_response(response, "confirm")) as confirmed:
        control(dialog, "Delete permanently").press("Enter")
    assert confirmed.value.ok
    assert confirmed.value.json()["status"] == expected_status
    expect(dialog).to_have_count(0)


def archive_eligibility(page):
    response = page.request.get(config["origin"] + endpoint)
    assert response.ok
    return response.json()["eligible"]


def workspace(page):
    response = page.request.get(config["origin"] + "/api/workspace")
    assert response.ok
    return response.json()


def archived_selection(page, title):
    row = next(row for row in workspace(page)["chatManagement"] if row["title"] == title)
    assert row["archived"] is True
    return {"chatId": row["id"], "archiveRevision": row["revision"]}


def selected_release(page):
    return workspace(page)["nativeConversation"]["release"]


def select_fixture_release(page):
    before = selected_release(page)
    daily_reset = page.get_by_role("navigation", name="Workspace extensions", exact=True).get_by_role(
        "button", name="Daily Reset", exact=True
    )
    expect(daily_reset).to_have_count(0)
    new_named_chat(page, "Fictional Builder review")
    page.get_by_role("textbox").last.fill(config["builderPrompt"])
    control(page, "Send").press("Enter")
    approval = page.get_by_role("region", name="Extension Builder approval", exact=True)
    expect(approval).to_be_visible(timeout=25_000)
    control(approval, "Prepare candidate").press("Enter")
    expect(approval).to_have_count(0, timeout=35_000)
    feed = page.get_by_test_id("conversation-feed")
    expect(feed.get_by_text(config["builderReply"], exact=True)).to_be_visible(timeout=35_000)
    expect(page.get_by_text("Response complete", exact=True)).to_be_visible()
    control(page, "Preview Daily Reset").press("Enter")
    expect(page.get_by_role("heading", name="Stock preview", exact=True)).to_be_visible()
    control(page, "Try form").press("Enter")
    expect(page.get_by_role("region", name="Interactive isolated form", exact=True)).to_be_visible(timeout=20_000)
    review = page.get_by_role("link", name="Open installation review in Settings", exact=True)
    expect(review).to_be_visible()
    review.press("Enter")
    expect(page.get_by_role("heading", name="Built extension review", exact=True)).to_be_visible()
    expect(daily_reset).to_have_count(0)
    control(page, "Approve installation").press("Enter")
    expect(page.get_by_text("Extension installed.", exact=True)).to_be_visible(timeout=30_000)
    expect(daily_reset).to_be_visible()
    assert selected_release(page) != before
    control(page, "Back to chat").press("Enter")



def warm(context, page):
    if config["afterGeneratedSelection"]:
        select_fixture_release(page)
    release = selected_release(page)
    new_named_chat(page, keeper["title"])
    send(page, keeper["original"])
    archive(page, keeper["title"])
    new_named_chat(page, target["title"])
    send(page, target["original"])
    control(page, "Edit message").last.click()
    page.get_by_role("textbox", name="Edit message", exact=True).fill(target["revision"]["prompt"])
    control(page, "Save").press("Enter")
    reply(page, target["revision"])
    expect(control(page, "Previous version")).to_be_enabled()
    archive(page, target["title"])

    archived = open_archives(page)
    expect(control(archived, "Restore " + keeper["title"])).to_be_visible()
    expect(control(archived, "Delete " + target["title"])).to_be_visible(timeout=15_000)
    keeper_archive = archived_selection(page, keeper["title"])
    target_archive = archived_selection(page, target["title"])
    assert keeper_archive in archive_eligibility(page)
    assert target_archive in archive_eligibility(page)

    if not config["afterGeneratedSelection"]:
        # The two named records are legitimate choices in this fixture. A
        # confirmation issued for the target cannot authorize the keeper.
        confirmation, receipt, prepared = prepare_delete(page, archived, target["title"])
        assert {k: prepared[k] for k in target_archive} == target_archive
        wrong_selection = page.request.post(
            config["origin"] + endpoint,
            headers={"Origin": config["origin"]},
            data={"operation": "confirm", "receiptId": receipt["receiptId"], **keeper_archive},
        )
        assert wrong_selection.ok
        assert wrong_selection.json() == {"status": "refused"}
        with page.expect_response(lambda response: delete_response(response, "cancel")) as cancelled:
            control(confirmation, "Cancel").press("Enter")
        assert cancelled.value.ok and cancelled.value.json() == {"status": "cancelled"}
        expect(confirmation).to_have_count(0)
        expect(control(archived, "Restore " + target["title"])).to_be_visible()
        expect(control(archived, "Restore " + keeper["title"])).to_be_visible()

        confirmation, _, _ = prepare_delete(page, archived, target["title"])
        peer = context.new_page()
        peer.goto(config["origin"] + "/")
        peer_archive = open_archives(peer)
        control(peer_archive, "Restore " + target["title"]).press("Enter")
        expect(control(peer_archive, "Restore " + target["title"])).to_have_count(0)
        control(peer_archive, "Done").press("Enter")
        control(peer, target["title"]).press("Enter")
        feed = peer.get_by_test_id("conversation-feed")
        expect(feed.get_by_text(target["revision"]["reply"], exact=True)).to_be_visible()
        archive(peer, target["title"])
        new_archive = archived_selection(peer, target["title"])
        assert new_archive["chatId"] == target_archive["chatId"]
        assert new_archive["archiveRevision"] > target_archive["archiveRevision"]
        peer.close()

        confirm_delete(page, confirmation, "refused")
        expect(archived.get_by_role("alert")).to_have_text("This chat changed. Deletion was refused.")
        expect(control(archived, "Restore " + target["title"])).to_be_visible()
        expect(control(archived, "Restore " + keeper["title"])).to_be_visible()
        expect(control(archived, "Delete " + target["title"])).to_be_visible(timeout=15_000)

    page.set_viewport_size({"width": 390, "height": 820})
    confirmation, _, _ = prepare_delete(page, archived, target["title"])
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    confirm_delete(page, confirmation, "deleting")
    expect(archived.get_by_text("Deletion started. Restart this workspace to finish.", exact=True)).to_be_visible()
    expect(control(archived, "Restore " + target["title"])).to_have_count(0)
    expect(control(archived, "Restore " + keeper["title"])).to_be_visible()
    assert selected_release(page) == release
    evidence = {"targetId": target_archive["chatId"], "keeperId": keeper_archive["chatId"],
                "release": release, "warmDeletePending": True, "widths": [1200, 390]}
    if not config["afterGeneratedSelection"]:
        evidence.update(namedCancel=True, wrongReceiptRefused=True, staleArchiveRefused=True)
    return evidence


def cold(page):
    archived = open_archives(page)
    expect(archived.get_by_text("Chat deleted after restart.", exact=True)).to_be_visible()
    expect(control(archived, "Restore " + target["title"])).to_have_count(0)
    expect(control(archived, "Delete " + target["title"])).to_have_count(0)
    control(archived, "Restore " + keeper["title"]).press("Enter")
    expect(control(archived, "Restore " + keeper["title"])).to_have_count(0)
    control(archived, "Done").press("Enter")
    control(page, keeper["title"]).press("Enter")
    feed = page.get_by_test_id("conversation-feed")
    expect(feed.get_by_text(keeper["original"]["prompt"], exact=True)).to_be_visible()
    expect(feed.get_by_text(keeper["original"]["reply"], exact=True)).to_be_visible()
    expect(page.get_by_text(target["title"], exact=True)).to_have_count(0)
    if config["afterGeneratedSelection"]:
        nav = page.get_by_role("navigation", name="Workspace extensions", exact=True)
        control(nav, "Daily Reset").press("Enter")
        expect(page.get_by_role("region", name="Daily Reset", exact=True)).to_be_visible()
    return {"recoveredAfterRestart": True, "keeperTranscriptRetained": True, "release": selected_release(page)}


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=config["chromium"])
    context = browser.new_context(viewport={"width": 1200, "height": 900}, service_workers="block")
    context.route("**/*", lambda route: route.continue_()
                  if route.request.url.startswith(config["origin"] + "/") else route.abort())
    page = context.new_page()
    page.goto(config["bootstrap"])
    expect(control(page, "New chat")).to_be_visible(timeout=20_000)
    extensions = page.get_by_role("navigation", name="Workspace extensions", exact=True)
    expect(control(extensions, "Scene Review")).to_be_visible(timeout=15_000)
    expect(control(extensions, "Extension Builder")).to_be_visible(timeout=15_000)
    evidence = warm(context, page) if config["phase"] == "warm" else cold(page)
    browser.close()
print(json.dumps(evidence))
