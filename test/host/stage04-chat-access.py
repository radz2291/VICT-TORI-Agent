import json
import sys
from playwright.sync_api import expect, sync_playwright


fixture = json.load(sys.stdin)
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=fixture["chromium"])
    page = browser.new_page(viewport={"width": 390, "height": 820})
    page.goto(fixture["bootstrap"])
    page.get_by_role("button", name="Open settings", exact=True).click()
    tabs = page.get_by_role("tablist", name="Settings sections")
    tools_tab = tabs.get_by_role("tab", name="Tools", exact=True)
    skills_tab = tabs.get_by_role("tab", name="Skills", exact=True)
    tools_tab.click()
    tools = page.get_by_role("tabpanel", name="Tools")
    builder = tools.get_by_role("button", name="Allow Prepare extension candidate")
    expect(builder).to_have_attribute("aria-pressed", "true")
    expect(tools.get_by_text("Requires approval before it runs.", exact=True)).to_be_visible()
    agent_picker = tools.locator("#access-agent-tool")
    expect(agent_picker).to_have_attribute("aria-label", "Agent")
    agent_picker.click()
    page.get_by_role("option", name="Reviewer", exact=True).click()
    expect(builder).to_have_count(0)
    expect(tools.get_by_text("Unavailable for this agent.", exact=True).first).to_be_visible()

    skills_tab.click()
    skills = page.get_by_role("tabpanel", name="Skills")
    guidance = skills.get_by_role("button", name="Allow tori-extension-builder")
    expect(guidance).to_have_attribute("aria-pressed", "true")
    guidance.click()
    expect(guidance).to_have_attribute("aria-pressed", "false")
    tools_tab.click()
    agent_picker.click()
    page.get_by_role("option", name="Tori", exact=True).click()
    expect(builder).to_have_attribute("aria-pressed", "true")
    skills_tab.click()
    expect(guidance).to_have_attribute("aria-pressed", "false")
    guidance.click()
    expect(guidance).to_have_attribute("aria-pressed", "true")

    page.set_viewport_size({"width": 1200, "height": 820})
    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    composer = page.locator(".chat-page textarea").last
    draft = "Fictional unsent draft for the Scene Review transition."
    composer.fill(draft)
    workspace = page.get_by_role("navigation", name="Workspace extensions")
    scene = workspace.get_by_role("button", name="Scene Review", exact=True)
    scene.press("Enter")
    expect(page.get_by_role("heading", name="Scene Review", exact=True)).to_be_visible()

    def open_scene_settings():
        page.get_by_role("button", name="Settings", exact=True).press("Enter")
        tabs.get_by_role("tab", name="Extensions", exact=True).press("Enter")
        entries = page.get_by_role("list", name="Extensions", exact=True)
        back = page.get_by_role("button", name="Back to extensions", exact=True)
        expect(entries.or_(back)).to_be_visible()
        if back.is_visible():
            back.press("Enter")
        page.locator("[data-extension]").filter(
            has=page.get_by_text("Scene Review", exact=True)
        ).press("Enter")

    open_scene_settings()
    page.get_by_role("button", name="Disable Scene Review", exact=True).press("Enter")
    expect(scene).to_have_count(0, timeout=20_000)
    expect(composer).to_have_value(draft)
    expect(page.locator("[data-extension-surface]")).to_have_count(0)
    expect(workspace.get_by_role("button", name="Extension Builder", exact=True)).to_be_visible()

    open_scene_settings()
    page.get_by_role("button", name="Enable Scene Review", exact=True).press("Enter")
    expect(scene).to_be_visible(timeout=20_000)
    expect(page.locator("[data-extension-surface]")).to_have_count(0)
    page.get_by_role("button", name="Back to chat", exact=True).press("Enter")
    expect(composer).to_have_value(draft)
    scene.press("Enter")
    expect(page.get_by_role("textbox", name="Scene note", exact=True)).to_be_visible()

    browser.close()
print(json.dumps({"toolsAndSkills": "passed", "width": 390, "separateAssignments": True,
                  "sceneReviewDisableReenable": "passed", "sceneReviewWidth": 1200}))
