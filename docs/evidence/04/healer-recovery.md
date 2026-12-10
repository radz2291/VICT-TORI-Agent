# TORIS4-008 — Installed Healer

**Bounded diagnosis and dependency recovery: PASS. Generated candidate Healer and separately reviewed replacement selection: HELD pending composition with TORIS4-006/007.** This fixture does not implement Film Practice Log.

Pinned Healer reference: VICT CF03 `4bfac02691539cb9f02aef3b7753a1030e99b2cf`, `examples/cf03-instruments/healer.md`. Tori integration base `f8b27db6a6c04bf6e477b996a974a5066d7d4100`. Exact 19-tarball archive set `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`, Node 24.22.3, managed Linux. No changed dependencies.

## Authority boundary

Healer is a workflow across native VICT tools, not a standalone CLI command. On host-authenticated ports, `readAppInspectorTrace` binds the selected source-backed native action to the graph; `inspectAppAttempt` separately authorizes and validates the actual attempt against exact action, graph activation, release, generation and structure. `ExecutionStore.getRun` and `listEvents` read the same durable run and its native `node.failed` event. A trace alone, a success receipt, a blocked policy, or a failed result without the matching event is not diagnosed as this dependency fault. The sanitized diagnosis exposes stable IDs and the native fault code, not private payloads or thrown messages. The host is responsible for authenticating and scoping those trusted ports; no HTTP bypass or new authority is introduced.

`createInstalledHealer.prepareRepair` accepts only an issued diagnosis at the current selection and delegates preparation to the existing Stage 4 Operator. The changing selection is rechecked after preparation; the Operator still owns the base fence and its independent checks. No approve, commit, select, replay or store mutation is exposed. The composed app still needs a durable scoped native attempt lookup (the fixture records the authentic native receipt in memory) and exact 007 wiring.

## What ran

```sh
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
npm ci
node --disable-warning=ExperimentalWarning --test test/stage04/healer-installed.test.mts
```

The trusted 012 extension fixture is installed via actual Tori Settings prepare/approve and has a registered test-only local dependency. Its ordinary authenticated stock-form HTTP transport first writes one fictional record. Removing the fixture dependency then fails the *same selected* VICT capability run before persistence. Tori returns stock action unavailable. The native receipt is `not-completed` with `effect: uncertain`; the durable native run and event establish `VICT_RUNTIME_CAPABILITY_THREW`. The first record remains unchanged. Independently denied lookup and attempted diagnosis of the success both return no diagnosis. Restoring the dependency in place and deliberately submitting again yields a new valid record, not replay. Both records survive restart; the old mounted generation's receipt does not diagnose a current failure.

Sanitized run: `run_6a4cf5c7-89a1-4cac-97a2-40f517f707b3`, capability `tori.form-proof.effect`, release `v1_cf1779b587a493e24b8955abcce6da24631e9cf2ef501c9b33dc0c1d708ef9e3`, occurrence 1. Browser use is not claimed for this particular Healer test; the HTTP path is the one used by the already separately qualified stock VICT form.

## Remaining composed gate

Run the failure against the generated, selected extension's registered worker dependency or real unresolved candidate binding. Preserve serving selection, chat history and accepted broker rows across a deliberately failed repair simulation. Prepare a genuine repaired candidate or compatible prior release via 007; prove simulation actually reruns the exact journey in separate storage. Require separately authenticated owner approval of exact bytes, then use only native Operator commit. Validate new selection read-back, repeat the user journey, and reopen; old invocation and UI bindings must remain stale, prior immutable records and conversation unchanged. The currently verified restoration of a disposable file is not a reviewed new selection. No product/provider data, merge, deploy or live activation.
