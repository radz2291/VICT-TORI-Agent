# MyTingkap Stage 4 engineering closeout

**13 December 2026 MYT · Windows regression and build pass. Fresh live one-tab acceptance pending isolated GLM setup.**

The corrected executable code is [`fb2fd9d`](https://github.com/radz2291/VICT-TORI-Agent/commit/fb2fd9df73a9fe9536a8f867b1aadc97d0566d22). The new process started from [`588dd9e`](https://github.com/radz2291/VICT-TORI-Agent/commit/588dd9ed204dc0ca6a3da5d24adb82dcae15774b), which adds evidence only over that repair. PR #7 targets Stage 04 integration `3c4c18d1b33e55cabde221a4cbde691ba7de43d8`. GitHub main `774cb6d450dc18925ce76427e289c49d07be0798` and the integration revision are ancestors of the Windows candidate. The pinned VICT CF03 source is `4bfac02691539cb9f02aef3b7753a1030e99b2cf`. Node 24.22.3 verified 19 archives against the lock at package-set digest `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`.

Vite rebuilt the consumer in a separate output directory. All 19 compiled JavaScript, CSS and HTML files matched the files served by the active launcher by name and SHA-256.

## Preserved Foundry evidence

| Instrument | Evidence carried forward |
| --- | --- |
| Briefing | Exact installed selection and source-backed describe/briefing, with unsupported portions explicitly identified. [Native first path](native-first.md#evidence-and-instrument-boundaries) |
| Trace | Ordinary chat → installed native Builder → typed worker and broker → sealed staging, correlated with the prior real Windows provider turn. Trace and durable execution evidence jointly support this claim. [Windows live receipts](mytingkap-live-glm.md#13-december-2026-myt--live-build-and-detached-save) |
| Scaffold | Pinned composite author created real modular YAML for the generated package. [Builder preview](builder-preview.md) |
| Playbooks | The pinned routed-workspace playbook produced two distinct checked packages for distinct fictional briefs in the installed Builder proof. [Builder preview](builder-preview.md) · [Independent Stage 4 rerun](independent-stage4.md) |
| Operator | Exact proposal, simulation, owner review, selected occurrence, stale release refusal and retry/rollback in the disposable installed fixture. [Generated Operator](generated-operator.md) |
| Healer | A real dependency failure preserved the serving selection and records. Separately reviewed compatible rollback restored a new deliberate write. [Healer recovery](healer-recovery.md) |

The earlier 45-test integration proof and focused GLM proposal remain valid at their recorded revisions. The prior native Windows host built the exact log from live GLM, and the exact sealed candidate saved through a separate detached stock form. That old live tab's Try failure and the reviewed callback repair remain in the record. The six-instrument proof is source and execution evidence. Visual Designer App Map coverage remains open.

The Windows worker limits protect the boundary at 8 seconds wall time, 3 seconds CPU, a 256 MiB process commitment cap, 64 MiB guest memory and 256 KiB messages. The Windows proof showed intact accepted text and explicit refusal, cancellation and cleanup. A single exact consent-bound model turn limits external live proof. Ordinary conversation capacity and provider-route protections are inherited. [Windows limits and pins](mytingkap-native-preview.md#windows-worker-and-package-pins) · [D11](../../architecture/DECISIONS.md#d11--justified-limits-and-full-content)

## Scoped Stage 1–3 regression

All **29 passed, zero skipped** on MyTingkap. The initial run reached 28 passing assertions and one Stage 2 fixture teardown error, `EPERM`. The fixture's cleanup hook had attempted removal before its workspace and journal hooks closed. Test-only commit `5ce51e944abc1020ab4eadb97c12eb1489a13388` closes both before awaiting bounded removal. The affected test passed alone, then the complete scope passed. Application runtime code and browser assets are identical to the prepared live executable.

```powershell
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
node node_modules/vite/bin/vite.js build --outDir var/stage04-closeout-build
node --disable-warning=ExperimentalWarning --test --test-concurrency=2 `
  test/host/connected-workspace.test.ts test/host/provider-drop-recovery.test.mts `
  test/host/ordered-turn-trace.test.ts test/host/reasoning-browser-bridge.test.ts `
  test/host/reasoning-view.test.ts test/host/provider-connections-http.test.mts `
  test/host/stage02-native-mount.test.mts test/host/stage02-environment.test.mts `
  test/host/stage02-schedule-journal.test.mts test/host/stage03-unselected-preview.test.mts `
  test/host/stage03-second-ui-extension.test.mts test/host/stage03-scene-review-gate2.test.mts `
  test/host/stage03-live-route-preflight.test.mts test/host/chat-extension-tool-epoch.test.mts
```

## Final live and release gates

The new isolated process exposes the authenticated Settings form in the Codex in-app browser and shows the existing Extension Builder as its only selected extension. Z.AI Coding Plan and `glm-5.3-flash` are selected in the unsaved form. The earlier approved development connection belongs to the earlier process's transient vault. The owner enters the existing approved development API key into the new form and saves it. The new process has made zero provider requests so far. The prior conversation and detached record remain available.

PR #7 stays draft pending the corrected-launcher one-tab proof and its exact receipt. Owner acceptance of the generated extension and authorized integration/main decisions remain separate. The closeout scope ends before a lasting install or deployment.
