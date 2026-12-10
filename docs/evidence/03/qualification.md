# Stage 03 Scene Review verification

Candidate: `9ac7c6cafe9693ce9ffd2d814f013f940dd1fc83` (tree `9970dd4f9554f540e8ffe3f719be287a41f80b46`). The following proofs exercised that exact runtime tree. This evidence update does not change the runtime.

## Independent Linux qualification

A separate reviewer built from a clean install and ran both real Chromium gates. Pending questions survived host restart and preserved session identity. The Chromium review also exercised narrow → wide → narrow focus. The artifact gate exercised immutable history, a stale editor refusal, opt-in committed observation and revocation, and denial across workspaces. The held provider reached native Stop without writing a brief. Linux integration regression: 156 passed, zero failed, one expected Windows-only skip. The separate reviewer also confirmed the installed inspector matched the selected release. Rolladice Work TORIS3-006 records the independent result.

## Windows x64 qualification

On MyTingkap, a fresh checkout built using Node 24.22.3 and npm 11.19.1. The package verifier matched 19 vendored archives at `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`.

- In the actual ChatGPT in-app browser with fictional data, Scene Review replaced Conversation. A pending question survived both browser refresh and a separate actual host-process restart against the same generated workspace. The resumed form accepted one answer and offered Draft brief.
- In a separate held generated run, Stop stopped the real admitted VICT/Mastra provider stream. The host emitted one stream-entered marker and one stream-aborted marker. The UI read Draft stopped and did not offer an artifact. Retrying generated a brief, which was reachable from the original chat. Saving revision 2 kept revision 1 visible and unchanged.
- Windows Stage 03 scoped suite: 13 passed, zero failed or skipped. This includes mounted host cancellation, unselected-release refusal, contention/immutable revisions, workspace scoping, and observation. The broader Windows regression was not certified: an unchanged Stage 02 fixture in `test/extensions/resolver.test.ts` reached an OS-level `EPERM` creating its file symlink, before checking the application on that fixture; this also reproduced in a targeted run. The broad run was stopped when it no longer produced progress. No Windows security settings were changed. The comparable Linux regression passed.

Reproduce the archive check with `node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json`. Run the Stage 03 Node proofs in `test/host/stage03-*.test.mts` and `test/browser/stage03-ui/*.test.*`. The disposable browser launchers are `scripts/preview-stage03-scene-review.mts` and `test/browser/stage03-host/hold-preview.mts`; never record their bootstrap URL or key. Rolladice Work TORIS3-001 records the handoff.

Review candidate only. This does not qualify live provider accounts or production data. No activation, deployment, merge, or Stage 04.

