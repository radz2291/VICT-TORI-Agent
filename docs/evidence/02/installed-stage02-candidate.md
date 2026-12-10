# Stage 02 installed candidate evidence

Stage 01 base: `15db3545f2a90a426b870ca5830197d58f105e45`. Scope follows the [stage brief](../../stages/02-extensions.md) and TORIS2-001. This document records the builder pass; independent TORIS2-009 is a distinct gate.

- Exact scope: 19 [archives](../../../vendor/stage02/manifest.json); 3 changed overlays with [source and pack receipts](../../../vendor/stage02/README.md), other 16 unchanged. Upstream native source `74147c3cd4a771ea4b1c102ba6a82d97b1092d8b` adds scoped multiple graph/agent/schedule bindings and phased UTC occurrences. Prior control/renderer/VICT–Mastra package seams are preserved. Independent upstream worker reported 1,108 source unit passes and 2 skips; on packed clean consumer, 13 native checks and 116 Stage 1 passing plus one Windows-only skip.
- [Native installed test](../../../test/host/stage02-installed-extensions.proof.mts): one exact loaded Daily Brief, generated inputs, owner-role ChangeSet checks, readback, exact 08:30 MYT action and stored occurrence, source-matched inspection, denial, and duplicate refusal after reopening the journal.
- [Product endpoint test](../../../test/host/stage02-product-integration.proof.mts): Tori's actual browser transport endpoints, two programs selected and inspectable in the same native app, one Daily Brief action from Settings and chat, both declared clock times, no duplicate after cold restart, two separate outputs, scope refusal after removal and retained session history. Deterministic generated provider goes through VICT–Mastra; no real data, credential, or network model. Clock advances are injected for occurrence testing, not wall-clock evidence.
- [Installed Chromium walkthrough](../../../scripts/verify-stage02-browser.py): real compiled desktop and 390 px product surfaces, owner reviews exact pin and enables both packages, pauses schedule while retaining manual access, invokes Daily Brief from Settings and chat, cold restarts, sees the same chat and durable Activity, removes one extension while the other remains. This is separate from the leaf UI fixture. No runtime or data bypass.
- [Owner lifecycle proof](../../../test/host/stage02-environment.test.mts): native SQLite ChangeSet handles stale revision, setup, pause, guarded upgrade, removal and preserved Activity with generated mount choices. A second product package version is not exposed in the preview; the upgrade check uses fixture versions. Absent, unregistered and incompatible dependencies refuse in the resolver tests. A→B→A cannot reuse old approvals.
- [Schedule journal](../../../test/host/stage02-schedule-journal.test.mts): durable explicit paused vs enabled/missed vs missing policy vs claimed-uncertain, metadata-only receipts and no autonomous replay.

## Scoped gaps
The deliverable is a local generated Stage 02 review candidate. Live subscriptions/providers and the migration of an existing guarded Stage 01 owner workspace are not claimed. In particular the existing deletion guard binds fences and grants to the prior release identity; switching a guarded existing workspace requires a separately qualified release transition, not rewriting those records or launching against owner data. The old Stage 01 launcher still requires exact guarded authority and remains separate. No broader MCP, App Map redesign, marketplace, deployment or Stage 03. Timing supports the verified scheduled examples (08:30/08:35 MYT); no arbitrary recurrence editor. This status must stay visible in owner handoff.

## Review commands
From a clean local clone with Node 24.22.3:

```sh
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
npm ci
npm run build
node scripts/verify-stage02-composer.mjs candidate
node --disable-warning=ExperimentalWarning --test test/host/stage02-installed-extensions.proof.mts test/host/stage02-product-integration.proof.mts
python scripts/verify-stage02-browser.py
```

If using a specific installed Chromium executable, pass `--chromium`.
