# Stage 03 — Scene Review

Status: Gates 1–3 technically qualified on the reviewed candidate, including the installed extension lifecycle, isolated live GLM chat card, independent VICT Foundry check, and the [builder skill's two cold qualification trials](../evidence/03/extension-builder-qualification.md). See [Gate 3 evidence](../evidence/03/gate3-candidate.md#final-independent-foundry-delta-pass) and [Gates 1–2 verification](../evidence/03/qualification.md) for the scope and Windows limitations. Ready for owner review; not merged or deployed. This execution brief implements Master Specification §5 and Stage 03, not a replacement for those contracts.

## What Radzi should be able to do

1. Open Scene Review, paste a fictional scene note and select Review scene. The VICT task form and run panel work with Conversation actually unmounted.
2. See “Keep the current shot” or “Propose a new angle.” Refresh or restart with the request pending. Answer once and continue in the same durable work session. A linked run is valid; do not claim the original process survives.
3. Open the revision brief in an artifact panel. Edit from its current revision, inspect earlier versions and see an honest conflict if saving from a stale copy.
4. Reopen Conversation and recover the original session/history and authorized link to that same artifact. Verify Stop via the task panel in a separate disposable run.

## Gate 1: installed native question

From the exact installed Stage 02 baseline and pinned Foundry, inspect VICT tooling, catalog, admission, native wait/signal and store contracts. Document control → typed intent → admitted run → request → authenticated answer → continuation, with exact sources and receipts. Document any upstream gap before adding code that would duplicate VICT authority.

The request carries stable ID, originating run, audience, revision, options and expiry. Answer exactly once; reject stale, duplicate, expired, canceled and unauthorized answers. A question answer never authorizes an effect. If signal and answer live in different stores, persist the decision before signaling and deduplicate recovery. Test same-owner cross-workspace denial and original session identity. No artifact implementation until the smallest installed question path passes.

## Gate 2: integrated workspace and artifact

Authorize reads, edits and observation by workspace; compare base revision before immutable commit; expose prior revisions, a visible stale conflict and an opt-in post-commit notification. Test pause/revocation. Inspect the actual browser desktop and at 390px, including resize narrow → wide → narrow while the question is pending, keyboard focus and no duplicate request. Verify mount/unmount, not just hidden CSS. Use known-safe fictional content and isolated preview data. Verify task-panel Stop on MyTingkap before claiming Windows support.

## Gate 3: real UI extension and agent-turn UI (required for Stage 03 closure)

The built-in preview passed Gates 1–2 and remains evidence for those shared primitives only. It is not the normal delivery path. Package Scene Review as a real Tori extension using the repo-owned extension-builder skill and pinned VICT Foundry. The same contract must work for later UI extensions; no Scene Review-specific registration, renderer hook, toggle, route, or fallback in Tori core. Keep shared session, admission, permissions, cancellation and versioned artifact services in Tori/VICT/Mastra. If a generic host surface or transcript contribution seam is missing, add it at the correct boundary with tests and document it.

### Test A — enabled and disabled in the running app

- With its extension enabled in **Settings → Extensions**, open Scene Review from the app and complete the same question and versioned-brief journey as Gates 1–2. Enable/disable uses Tori's shared controls, not extension-specific settings. Turning it on makes its available UI appear without stealing focus, navigating away, or reviving an old run.
- Disable while its screen is open and while a chat containing its response UI is open. After the configuration is applied, remove its navigation, routes, actions and interactive chat UI without a reload or restart. If its screen was active, return to the originating conversation when accessible (otherwise the normal workspace landing), restore meaningful keyboard focus, keep the chat draft, and say briefly that the extension was turned off. Other UI stays in place. During a toggle, show pending state and prevent duplicate toggles; if the change fails, keep the previous state and show a recoverable error.
- Treat a chat composer draft and unsaved edits in a brief as two separate cases. Preserve the chat draft. For an edited brief, keep unsaved text as a recoverable draft if supported; otherwise warn before disabling and give the user a chance to cancel and save or explicitly discard. Do not silently save a new revision. Test each case independently.
- Old deep links and stale UI actions fail closed on the server. Do not delete saved briefs or transcript text; older responses retain ordinary readable text or an accessible fallback, but not the disabled extension's interactive controls. No further extension-owned UI or actions can arrive from an in-flight turn after disable. Settle already-running work safely with the established host lifecycle; do not silently commit a new extension-side effect. Re-enable without restarting: restore the surface and eligible, authorized saved work, but do not replay an action or restart work automatically. Verify the selected state also persists across reload/restart.

### Test B — real agent turn renders extension UI in chat

- Leave Scene Review's standalone screen unopened. In an ordinary conversation, send “Review this fictional scene: a lantern lights an empty pier. Let me choose the direction.” An authorized Tori agent on one separately approved live model route requests an allowlisted, typed extension UI contribution through the supported VICT–Mastra path. Chat visibly renders the Scene Review choice card in that assistant turn. Select an option; the governed run records the answer once, and the same conversation can continue. Record the real agent/tool handoff and mounted component, not just final prose.
- A stock VICT renderer selected from the enabled extension's registered contributions receives validated structured data. A model cannot inject arbitrary markup, scripts, or components, mint authority, or run a disabled extension. Reject unknown or malformed contributions without breaking the turn; render an ordinary readable fallback when applicable. Repeat the chat request with the extension disabled: no card or extension-owned action. Re-enable and verify committed cards return to their original turns with their original prompt and recorded selection, without sending another message. Then prove a new turn can render a fresh interactive card.
- In a deterministic lifecycle test, hold an admitted card result, disable and re-enable the extension, then release the old result. The held, uncommitted offer and its actions must not be admitted after re-enable. Restoring already committed UI must not make its old action binding executable. Keep this distinct from the live-provider proof.
- A deterministic model may prove wiring during development; it does not satisfy the final live-agent test. Use fictional data, no recorded credentials and no production mutation. If access to an approved live route is unavailable, record Test B as blocked rather than passing it with a simulation.

### Tori core rule: visibility is not data retention

For any registered UI extension, disabling hides its navigation, screens, and transcript contributions, and revokes effect authority. It does not sweep, edit, or delete the underlying data. Re-enabling restores eligible, previously saved UI in its original context without needing a new message, automatically opening a screen, or replaying a run. This is a Tori host rule; Scene Review is one test case.

For a committed chat contribution, Tori shows the original content and any recorded answer from its scoped saved payload. A previous activation's unanswered card returns read-only; old commands, in-flight uncommitted offers, stale links and runs never regain authority. New interactions use the current activation and its normal authorization. A compatible extension upgrade with the same stable contribution ID can show the saved content without relabeling the original answer. If the contribution is no longer supported or the viewer lacks access, do not render it. Disabled, uninstalled, or unselected extensions cannot contribute UI. Verify hide and restore across refresh, multiple extensions, and release/activation changes without rewriting history.

### Evidence and handoff

Use a clean install of the exact candidate. Exercise a minimal second fixture through the same generic host contract, without adding another product feature; show that enable, disable and contribution validation do not special-case Scene Review. Capture the browser walkthrough on MyTingkap with both toggle directions, graceful fallback, visible card from an actual agent turn, and no card when disabled. Preserve earlier Gate 1–2 recovery, history, scope and Stop proofs. Get a fresh independent Foundry review of the exact integrated revision. No merge, deployment or Stage 04 under this amendment.

## Ownership and delivery

Rolladice Work TORIS3-001 owns integration, TORIS3-002 runtime, TORIS3-003 workspace UI, TORIS3-004 installed question gate, TORIS3-005 artifact and observation, TORIS3-006 independent Foundry verification, TORIS3-007 host-surface/extension decision. Feature workers push disjoint branches and link exact commits, test scope and sanitized evidence. Independent verification runs against the exact candidate from a clean install. Reuse stock VICT controls and genuine typed seams; do not assume a catalog name is available in the archive. Gate 3 requires a real Tori extension and the repo-owned builder skill prerequisite. Preserve Stage 01 and 02 behaviors. No deployment, owner data migration, credential storage in Git or evidence, or Stage 04. A separately approved isolated live model route is required for Gate 3 Test B.
