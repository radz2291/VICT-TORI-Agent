---
name: tori-extension-builder
description: Build, revise, or verify an extension for VICT-TORI-Agent. Use for extension manifests, native declarations, typed bindings, installation, activation, Settings and chat contributions, workflows, and schedules.
---

# Build an extension for Tori

Start at this repo's [AGENTS.md](../../../AGENTS.md), [STATE.md](../../../STATE.md), and active stage. Load [VICT App Foundry at the maintained R0 revision `69fe05b`](https://github.com/radz2291/vict-02/tree/69fe05b84f03ceeb038df54e47dc30ebb43ecee2/.agents/skills/vict-app-foundry) alongside this skill. The [R0 framework intake](../../../docs/evidence/R0/framework-intake.md) maps that source to the opt-in alpha build and Tori's installed package set. If the stage selects a different pin, follow its matching Foundry source and update affected guidance with the contract change. Do not assume an installed local skill or moving VICT main matches this application.

1. **Write the user proof first.** In the [Foundry stage brief](../../../docs/architecture/FOUNDRY-STAGE-GATE.md), identify where the user finds the feature, what it does, what happens when authority is missing, and what must survive a restart. Trace the proposed stock VICT control or trigger to the declared typed action, admitted native run and durable result. Use installed discovery, scaffolder and inspector against the exact checkout; record commands and what each can prove. If a seam is missing, record the unsupported export, proper ownership and required proof before implementing. Do not hide the gap with a private hook, custom look-alike, or second runtime.
2. **Author the package.** Use [the intake contract](../../../src/extensions/README.md) and [master spec](../../../docs/architecture/MASTER-SPEC.md#tori-owned-extension-builder-skill). A trusted local package under `extensions/` includes a namespaced `extension.yaml`, modular native YAML, schema/revisions, named secret slots where needed, and narrowly scoped requested grants. Author modules with pinned Foundry. Put domain code and UI composition in the package; put generic shell, settings, identity, authority and lifecycle in Tori; leave agent execution to VICT–Mastra. A model or client must not supply executable markup, an implementation path, or its own authority.
3. **Wire through the trusted host.** Load immutable package bytes using `loadExtensionPackage`. Resolve with `resolveExtensionCandidate`, exact kit and explicitly registered typed bindings. Use the public composite compiler and bind the checked candidate to its release/occurrence. Inspect installed description and App Map against that exact selection. A request or manifest does not grant permission. The browser sends typed intents and reads scoped projections. Handle enable/disable through Settings → Extensions and the shared host, not package-local toggle state. A disabled extension cannot run or expose interactive UI; retain authorized data and normal chat. Show a recoverable failure without pretending the toggle succeeded. Never treat re-enable as approval to replay old work.
4. **Verify a clean installed path and a refusal.** Start from the commands below. Adapt the actual browser walkthrough to the new user journey. Check applicable install, upgrade, removal, enable/disable, permission, stale/retry and restart paths, preserving saved work and draft/focus where applicable. Capture receipts and sanitized evidence with exact revisions; label fixtures, real browser checks and real provider proof separately. No live test on owner data or with unapproved credentials. Submit for independent Foundry review, not unilateral activation.

## Register an outside-authored package for normal Tori

- For the ordinary local host, use the installed framework release and package hashes
  in [the active R0 manifest](../../../vendor/r0/manifest.json) and `package-lock.json`.
  Earlier Stage 02 overlays are historical evidence, not the ordinary installation pin.
- Author, typecheck and prove the package outside the running app. In a reviewed
  application source candidate, register its trusted typed definition with a static
  import in extensions/workspace-registry.ts. Write only the necessary stock VICT
  bindings. For a specialist renderer leaf, separately review the matching declaration
  and typed browser registration in extensions/browser-registry.ts.
- Build and run the ordinary host with separate fictional data first. Registration
  makes a version available; it does not activate it or grant privileges. In Settings
  → Extensions, use the normal prepare and approval of that exact release, then
  exercise its declared action or read surface. Use the ordinary disable, re-enable,
  and versioned remove commands; repeat across a cold restart. Refuse the previous
  activation or stale action, and verify that regular chat still opens. Verify the
  selected declaration through the existing authenticated read-only inspection.
- Do not add a runtime module path, dynamic user uploads, generated in-chat code, or
  an internal Builder. Nothing in the workspace settings or an extension manifest
  can add a trusted import. Preserve the owner workspace until separately authorized.

## Runnable references

- [Daily Brief package](../../../extensions/daily-brief/README.md) shows Settings and intended chat dispatch, native schedule, workflow and immutable upgrade. The [Stage 02 browser and guarded proof](../../../docs/evidence/02/installed-stage02-candidate.md) is historical. Check [current closure evidence](../../../docs/evidence/R0/closure.md) for exact ordinary-host and live provider scope before claiming chat entitlement.
- [Scheduled Job Check](../../../extensions/scheduled-job-check/README.md) shows narrow typed workspace metadata and a distinct native schedule.
- [UI contribution authoring](references/ui-contributions.md) covers a workspace surface and a typed card in ordinary chat, including activation epochs.
- [Stage 3 UI gate](../../../docs/stages/03-scene-review.md#gate-3-real-ui-extension-and-agent-turn-ui-required-for-stage-03-closure) defines standalone and agent-turn UI acceptance; the earlier built-in preview does not qualify as a package. Check current stage evidence before claiming those surfaces are supported.

From the repository root with the Node version in the active evidence:

```sh
npm ci --ignore-scripts
npm run verify:r0-packages
npm run build
node --disable-warning=ExperimentalWarning --test test/extensions/resolver.test.ts test/extensions/scheduled-job-check.test.mts extensions/daily-brief/test/daily-brief.test.ts
npm run start:local -- <absolute-isolated-settings-file>
```

The last command is interactive; replace the placeholder with an absolute file path and use the fresh workspace and local vault prerequisites in the [R0 intake](../../../docs/evidence/R0/framework-intake.md). The first three commands are the current install, pin verification, and build sequence. If you use a custom npm cache, keep the same absolute `npm_config_cache` for both `npm ci` and `npm run verify:r0-packages`; the verifier checks the official registry archive there. Do not restore retired Stage 02 archives or use its preview runner as evidence of the ordinary launched app. This is trusted explicit registration, not automatic discovery, arbitrary ZIP installation, or permission to execute third-party packages. Maintain this skill, runnable references, and affected tests with extension contract or pin changes. Qualification requires two fresh extension builds with real installed proof, plus an unsupported request reported without a bypass; the existence of this file is not that verdict.
