# Tori workspace UI review

**Scope:** Tori on MyTingkap, Stage 01. Review the existing working application, not a new visual prototype. Keep the live provider test workspace unchanged.

## Findings and design

- The inherited screen presented product branding, qualification labels, agent and conversation selectors, and Environment as peers. The conversation looked like one admin panel among several instead of the primary work.
- The renewed shell opens directly into the current conversation, with a quiet desktop conversation list and a compact chat switcher on narrow screens. A first-use action leads to Settings when the first chat cannot send. Provider connections and agent instructions are separate settings sections, and closing Settings does not unmount the draft. OAuth returns directly to visible Settings.
- Keep the actual VICT conversation, composer (Send becomes Stop), Buttons, Selects, ControlScope, Reasoning and Tool displays. No VICT release, release binding, provider runtime, modeled tools, or live test data was changed by this UI review. Detailed response activity is secondary and remains inspectable. Do not add a working-looking New Chat or attachment control until its action is supported.
- Design references: [ChatGPT release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes) for workspace navigation and controls near their work; [WCAG 2.2](https://www.w3.org/TR/WCAG22/) for reflow and visible focus. Applied the VICT skill's Product Experience and UI Discovery guidance and the owner's preference for quiet controls and preserving context.

## Verification and handoff

- The actual rendered MyTingkap preview was reviewed at desktop and 390px. It used an isolated synthetic provider, not the owner's active provider connection or stored chat. The visible journey exercised first-use setup, adding/enabling a connection, selecting the default, preserving a typed draft through Settings, sending it, visible Stop while responding and rendering the settled reply. Narrow Settings and Conversation remained reachable. The visual pass identified a full-width agent control and faint response-details disclosure; the refined styling addresses both.
- Build checked with the installed packages. Use the usual pinned runtime and `vite build --outDir var/browser-product-review`. Launch `scripts/preview-stage01.ts --synthetic-local-product-review` for synthetic UI review or `scripts/launch-stage01-environment-plan.ts --local-owner-consent-qualification` for a fresh owner-controlled test. This is not a live provider test or Stage 01 closure.

Final revision: the preview reload retained the chat and showed the compact agent picker and legible details. The 390px viewport showed the composer without horizontal document overflow. The rebuilt package passed all seven targeted Conversation, Stop, sign-in and API-key tests.

## Settings refinement

Split Settings into Models & providers and Agent instructions using the installed VICT Tabs. Use the installed VICT Dialog and Select for adding a provider, and labeled icon buttons for refresh, close, and mobile Settings. Keep status separate from actions. [Vercel Geist Tabs](https://vercel.com/geist/tabs) and [Geist Button](https://vercel.com/geist/button) informed this presentation; no Geist or external component dependency was added. Settings continue to use Tori's existing authenticated provider and instructions ports.

Verified pointer selection of provider and model within the dialog, saving, automatic focus return, the new row's Disabled then Enabled state, keyboard tab navigation, and preservation of an unsaved instructions draft between tabs in the isolated MyTingkap preview. At 390px the document had no horizontal overflow. Five provider/instructions regressions and the browser build passed. No live provider, account or test data was changed.

## Owner review follow-up

Each provider row opens a focused view in place of the list; no secondary disclosures hide its connection settings. All connections returns to the list and focuses the same row. The heading scale and redundant copy were reduced. Replaced generic inline success banners with shared accessible feedback for provider and instruction changes. Successful outcomes dismiss automatically or by button; warnings and contextual errors remain readable. The pinned catalog did not ship a toast system, so this is a small app-level presentation primitive using a VICT Button and a live status region, not a new framework dependency.

On MyTingkap the synthetic review verified direct navigation, focus restoration, visible controls without nested disclosure, enable/disable feedback, notification dismissal, and narrow reflow. The temporary test connection was returned to its prior disabled state. Four focused offline regression tests and the browser build passed. No provider credentials or live workspace changes.

## Rendered connection settings review

Reviewed screenshots of the running preview and used the actual controls on MyTingkap. The long settings form was replaced with standard label/action rows, a separate credential replacement dialog, and a VICT confirmation for removal. Status and model access are distinct: Test connection can check a disabled connection without sending a chat message. The result is tied to the tested model and credential revision and is shown next to the action. Save controls stay disabled when there is nothing to change.

Browser checks used one seeded synthetic connection in an isolated preview: verified model access before enabling, opened and cancelled removal without changing the connection, enabled and saved a default, confirmed unchanged Save is disabled, navigated back and reopened, and checked 390px reflow. Captured the actual desktop screen and removal dialog. Five provider/instructions regressions and the production browser build passed. No live account, credentials or conversation data were used.
