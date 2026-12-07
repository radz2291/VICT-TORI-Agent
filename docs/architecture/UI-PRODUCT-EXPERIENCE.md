# Tori — UI & Product Experience

**Version 1.0 · 7 December 2026 · Proposed cross-stage acceptance specification for owner review**

Read the [Shell & Interaction Constitution](UI-SHELL-CONSTITUTION.md) for where a control belongs and the [UI Contribution Contract](UI-CONTRIBUTION-CONTRACT.md) for how a contribution enters the installed shell. This document defines what the owner must actually receive, not additional backend features.

## 1. Experience direction

A small, finished personal environment for thinking and working with intelligence. Quiet, spacious, refined, warm and direct. Not an administration dashboard, a developer trace console, or a clone of another product. Make complexity available without occupying the default view.

Use VICT-native components, theme tokens, typography, layout and states. Favor neutral surfaces, restrained accent, comfortable reading width, clear hierarchy, consistent spacing and purposeful motion. Provide a coherent light and dark appearance with accessible contrast; exact palette, fonts and dimensions are implementation choices to demonstrate in the actual product, not rigid pixels in the architecture. A visual-only prototype does not satisfy implementation gates. Use stock components wherever they express the requirement; generalize verified gaps in VICT rather than introduce parallel product primitives.

## 2. Stage 01 reference experience

These wireframes express hierarchy, not a mandatory pixel layout or permanent shell. Do not add nonfunctional controls for later stages.

```text
┌────────────────────┬────────────────────────────────────────────┐
│ tori     [collapse]│ Personal Agent ▾                    [···] │
│                    │                                            │
│ + New session      │                                            │
│                    │      How can we work together today?      │
│ Recent sessions    │                                            │
│   Research notes   │                                            │
│   Planning         │                                            │
│                    │  ┌──────────────────────────────────────┐  │
│                    │  │ Message your agent…                 │  │
│                    │  │ Model ▾    Thinking ▾          Send │  │
│ Environment        │  └──────────────────────────────────────┘  │
└────────────────────┴────────────────────────────────────────────┘
```

Use the collapsible session sidebar to navigate actual persisted sessions. New session opens a useful empty state with the eligible agent and effective model. The main conversation maintains readable message hierarchy, streaming, scrolling and selectable text. Support multiline input, keyboard submission with an accessible alternative, preserve unsent drafts during normal navigation and recoverable errors, and avoid stealing focus or forced scrolling when the user reads older messages. Attach or tool selection appears only when the installed contract supports it. No decorative fake controls.

The session header identifies the current agent and session with object actions where implemented. The composer shows eligible model and model-supported thinking options; separate behavior modes from thinking controls and tool permission. Show current effective choice, next-turn scope and any explicit save-default action. If changing provider changes the destination of context, make the selection clear. Do not require source editing, restart or hidden developer controls to change owner settings.

### Running state

```text
You
  Help me work through this problem.

Personal Agent
  ▾ Thinking / provider summary · running
      Approved text arrives incrementally, if supported.
  [Activity] Actual status and tool decisions
  Answer begins here…

  ┌─────────────────────────────────────────────────┐
  │ Draft / next task                            Stop│
  └─────────────────────────────────────────────────┘
```

Use the existing VICT Reasoning component with A9. Only show display-approved content or summaries, labelled accurately; live-only in Stage 01. Do not simulate thought, expose private provider data or persist text contrary to A9. Show actual tools, activity, answer and pending decisions separately. Use visible and accurate running, waiting, completed, cancelled, interrupted and failed states. Stop targets the active run; switching sessions does not cancel unrelated work. Pending decisions and material failures have a clear path back to their subject. Evidence for live reasoning may record update counts/timing and redacted UI state, not retained reasoning text.

### Environment

Environment is a manageable settings destination, not a dashboard. Only ship settings for actual supported functionality.

| Area | Initial or later scope |
| --- | --- |
| Agents | Stage 01: initial agent identity/instructions, permitted model choices, behavior defaults and supported execution policies. Second-profile qualification need not introduce a complex agent-builder UI. |
| Providers | Stage 01: add/test/enable/rotate/disable/revoke/remove supported connections and manage eligible models. Secret values entered through the authorized host; never redisplay raw secrets, including in diagnostics. Explain provider failure and preserve history. |
| Appearance | Coherent light/dark theme, user preference where supported. |
| Application | Reachable source-backed installed description / App Map, with stale or unavailable coverage clearly marked. |
| Extensions | Stage 02 onward: import, configure, preview, approve/select, disable, upgrade, remove and compatible rollback using actual native release state. |
| Storage and recovery | Expose actual supported retention, export, deletion and backup/restore through the relevant stages; full qualification at Stage 06. Do not ship empty future management pages. |

### Responsive behavior

Desktop: collapse navigation and optional inspector to give the work surface room. Narrow viewport: navigation, settings and inspector can become drawers/sheets or their own reachable views. Keep Send/Stop and the required decision reachable with the on-screen keyboard, scrolling and long content. Menus retain labels, target and scope. Test desktop and a representative phone viewport, keyboard-only operation, theme contrast, focus restoration, reflow and scrolling with long content; report any limitations. No arbitrary UI truncation of actual content or records. Use progressive rendering, wrapping, scrolling, virtualized collections/pagination or other appropriate native mechanisms; explicit previews must link to full authorized content. Avoid using performance mitigations as permanent product ceilings.

## 3. Interaction state completeness

For each user-facing action or surface, account for loading, empty, ready, unavailable, in progress, success, error and cancelled/interrupted states as applicable. Explain validation and denied actions without leaking sensitive context. Preserve input on recoverable errors. Long-running work stays inspectable from the appropriate task/activity view. Use a real state source and native binding, not a simulated animation. Do not mark an operation successful until its authoritative outcome permits that claim.

All visible controls must work or be truthfully disabled for a meaningful current reason. No placeholder pages, prototype badges, hardcoded example sessions or fake data in the delivered ordinary product; fixture data belongs in isolated verification. Diagnostics and inspection are reachable on request, not the default working view. Protected destructive actions and approvals obey VICT semantics.

## 4. Required output and cross-stage gates

These acceptance IDs supplement rather than replace every existing engineering requirement. They apply to each stage's actual installed candidate and accumulate across stages. No new feature is demanded before its roadmap stage.

| Gate | Stage-specific visible output and observable acceptance |
| --- | --- |
| UI01 · Minimal agent product | Stage 01 delivers a complete-within-scope, usable app: real session navigation, chat and streaming, distinct reasoning/activity/tools/answer, visible Send/Stop, owner-editable agent instructions, provider lifecycle and effective model/behavior controls. Verify the native component/binding map, scope of defaults vs next turn, object menu vs local overflow, desktop and phone layout and keyboard, draft/error recovery and independent running sessions. Test native A9 only with eligible live models and existing privacy constraints. No extension placeholders. |
| UI02 · Extensions | Stage 02 presents a comprehensible install/configure/preview/enable/upgrade/disable/remove experience with actual dependency, grant and release state; no automatic destination for action-only extensions. Exercise the contribution contract's two extension fixtures, deterministic layout and preserved history on removal/restart. Show meaningful errors and eligible recovery. |
| UI03 · Replaceable workspace | Stage 03 delivers a usable alternative primary surface with Conversation unmounted, actual task-local controls, a persisted typed question, artifact editing/observation and scoped inspector. Demonstrate conflict/recovery, pending interaction and independent activity, responsive drawer behavior and continuity back to Conversation. |
| UI04 · Evolution | Stage 04 lets the owner request a new feature from ordinary work, see the proposed placement, readable diff, real preview, permissions, test outcomes and exact approval, activate it, use it and disable/rollback. A failed candidate remains separate from live UI. Demonstrate the Foundry-based loop, not a manually seeded illusion. |
| UI05 · Extensibility | Stage 05 shows representative disposable scenario fixtures without bloating shipped navigation. Challenge high-density menus, many objects, long content, multiple independent actions, contextual visibility and both integration directions; demonstrate no UI authority bypass and retained access to full authorized content. |
| UI06 · Daily use | Stage 06 delivers a reproducible private installation and owner walkthrough of the accumulated experience. Verify recovery, backup/export/restore, accessible navigation, supported appearance, native declarations matching observed product, and no fixture/admin artifacts in the default environment. |

## 5. Deliverables for each implementation stage (01–06)

Each stage must present the actual running candidate, not merely source, screenshots or a report. Provide an owner-accessible private browser entry or a reproducible owner launch procedure on the supported host (do not make the private app public for convenience). Give the exact revision, package pins, setup/launch/restart instructions and known host/provider dependencies. Never imply a deployment or accessibility from another device that was not verified.

Retain the following proportionate evidence in the stage evidence record:

- Sanitized desktop and narrow screenshots of the real app, including important empty/active/settings/error states and the stage's new surfaces. Include theme evidence; redact credentials, protected content and transient reasoning. Do not use design mockups as runtime evidence.
- A browser walkthrough, recording or reproducible browser trace with concrete actions and outcomes at normal entry points. Demonstrate core journeys, including negative and recovery paths required by the stage. Mark synthetic, live and unproven evidence separately.
- Native component/authoring/binding inventory, installed description or relevant App Map/Trace evidence with honest coverage, and any narrowly justified VICT amendment.
- Shell placement review for changed contributions, accessibility and responsive checks, open UI issues, and the independent engineering verification linked to the same candidate.

The owner retains final product judgment on usability and appearance; the engineering reviewer verifies behavior and authority. Record the actual owner walkthrough/disposition or pending review in the stage closure; do not claim owner acceptance that did not occur. Follow existing stage authorization in STATE.md, not an invented parallel delivery process. A required UI or engineering failure remains open. Passing automated tests alone cannot establish the product's experience.

## 6. Non-goals

No permanent dashboard of all possible extensions, generic admin UI, clone of another app, marketplace, arbitrary drag-and-drop shell editor, custom rendering system, or early implementation of the future scenario fixtures. The visual design and region roles form a coherent starting language; the native contribution contract permits future authorized evolution.

**Minimal initial functionality. Finished experience. Capacity to evolve.**
