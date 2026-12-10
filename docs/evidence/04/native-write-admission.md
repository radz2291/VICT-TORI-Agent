# TORIS4-011 · Native chat write admission

**Verdict:** bounded installed offline write PASS. Real owner tool approval surface,
the generated Film Practice Log, its live model proof and out-of-process builder
qualification are not delivered by this ticket.

## Pinned inputs

- Integration baseline `ccd8138d86514d4b40f87c4f21cf1b08c6709344`; canonical
  Stage 4 spec `a2ed8af16270882936f10cc1c7612b00c1b1810e`.
- Tori's extension-builder skill and the VICT App Foundry at
  `4bfac02691539cb9f02aef3b7753a1030e99b2cf`; package overlay base recorded in
  `vendor/stage02/overlay-receipt.json`. Verified 19 archives, package-set
  digest `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`.
  No dependency or package-pin changes.
- Node v24.22.3, Linux x64, deterministic offline Mastra model. Chromium
  131.0.6778.0 from the first-proof test dependency `@sparticuz/chromium@131.0.1`,
  outside Tori dependencies. Browser executable SHA-256
  `3b8ba7e7ed7d10820b3c721047ed31c285b7d62f239bd074665bf501903464e6`,
  verified against its pinned compressed package member.

## Boundary

Reads keep the existing eligibility and pure/read binding requirement. A write is
a separate trusted registration and explicit `write` manifest contribution. Its
installed capability, revision, action, typed input/output contracts, configured
permissions, exact selected graph activation, and extension policy epoch must agree.
That is a scope for a typed effect, not a global approval setting. The typed
action can include read/pure work; qualifications for irreversible effects or
more than one protected effect must bind those distinctly, not reuse this write.

VICT–Mastra records the actual `write` intent under the default approval policy.
Tori polls the native approval store against the running selection; the exact
capability, actor, arguments, turn, tool call and invocation must match one
approved native record. The authenticated decision actor is separate from the
requester. There is no `quietWriteApprovals` override and no workspace/browser route
to provision or act as the test approver. The opt-in in-process test operator is
denied on live and guarded launch paths. It uses VICT's service and the same
authenticated actor directory as the runtime. Without the trusted exact decision
the tool never executes the write.

The pinned native workflow port does not forward host session or tool authority.
Tori instead carries a server-derived, request-local envelope separately to the
registered adapter. The envelope expires after the exact invocation, verifies
live actor/session, occurrence, policy epoch, execution fence, durable cancellation
and signal, and exposes the native durable replay key. The registered fixture
rechecks authority at dispatch and immediately before its synchronous keyed
transaction. The test package lives under `test/fixtures/stage04-write-proof`
and was enabled by native Settings ChangeSet/release selection, not baked into Tori.

## Reproduce and inspect

```sh
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
npm ci
npm run build
node --disable-warning=ExperimentalWarning --test test/host/stage04-chat-write.proof.mts test/host/chat-extension-cards.test.mts test/host/chat-extension-tool-epoch.test.mts test/host/native-governed-tool.test.ts
TORI_WRITE_PROOF_CHROMIUM=<verified-chromium-executable> node --disable-warning=ExperimentalWarning --test test/host/stage04-chat-write.proof.mts
```

- **7/7** focused proof/regressions and **1/1** actual Chromium run. The 390×820
  stock Conversation was keyboard-driven and rendered its ordinary reply;
  the independent durable records, not synthetic reply text, establish the effect.
- Positive installed release
  `v1_138c0c4aa84503e5131c17d31acba02402de01106a65de2c0b97a9a90f7c376f`,
  selection occurrence `1`, activation
  `v1_73036db2e130875005b5696986874052e2f8b20ff08aa6509c7df903c9dc7453`,
  Chromium run `run_d0ba1f62-db1b-4cf8-bb36-72fd1ec75a38`. The selected
  inspector layer was current. The native workflow receipt truthfully keeps
  `effect: uncertain` even when `runStatus: completed`. The separate broker
  row and completed bridge invocation establish this bounded durable write.
- Mismatched manifest revision refused before serving; installation alone did
  not save. Wrong argument digest, decline and unbound native dispatch saved
  nothing. Stop after approval and before transaction saved nothing. Disable
  refused a late approval for the withdrawn epoch and did not expose the write
  to the next chat turn. Exact replay key produced zero extra rows, and reopening
  retained the one original accepted record and completed invocation.

This is a local single-host effect/broker check, not a cross-store transaction or
multiprocess guarantee. No provider credential, production/owner data, deploy,
release activation outside the disposable instance, or main merge was used.
