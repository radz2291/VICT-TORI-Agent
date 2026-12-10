# TORIS4-012 · Installed stock form qualification

## Foundry brief

In a disposable installed Tori instance, enable the fictional form package through normal Settings, open its route, submit date and note with stock VICT form controls and see accurate feedback. Missing or invalid inputs, unavailable selections and mismatched actions must not write. Disabling and re-enabling must make the original intent stale while leaving the accepted record intact.

Native lane: installed composite YAML route → stock VitApp form role and FormField → occurrence-bound Tori surface transport → selected VICT capability workflow → fixture's typed record adapter. Use only the scoped public compiled plan; retain the passive DocumentHost lane. Start from ccd8138d86514d4b40f87c4f21cf1b08c6709344; Foundry source 4bfac02691539cb9f02aef3b7753a1030e99b2cf and exact repo archives/lock. No provider call, production data, upload or deployment.

## Selected public seam

- The pinned `@victframework/ui-svelte` installed package publicly exports `VitApp`, `Form` and `FormField`. The native `form` role within `VitApp` uses VICT's own FormSurface, typed field conversion, required-field errors/focus, submit control and ActionFeedback. `DocumentHost` does not export a stock form ABI. Its pre-existing passive policy stays in force. This proof does not add an HTML/Svelte renderer to an extension.
- The runtime uses the public compiled `ApplicationPlan` for the current native generation, with one scoped namespaced route and screen, one stock form, and one graph-backed action projected to the browser. The existing authenticated surface HTTP lane admits the selected release/occurrence and policy epoch, owner workspace/session, exact route, action, capability, workflow and input contract. The form transports only action ID, opaque per-attempt request ID and typed fields. No browser-provided actor, session binding, grant, executable UI, special package URL, or application plan is accepted. Only fixtures wired by the trusted local registration may opt in.
- The YAML resource is the pinned FormBinding compiler's required typed presentation association, not a hidden mutation or parallel store. The action remains a capability with a selected native graph and registered input/output contracts. The proof's SQLite insert is inside that graph's registered capability, after a final scope and activation check. It stores the actual native run ID and enforces one accepted record per workspace/request ID. No write happens from a GET, render, reload, disable or re-enable.
- The selected native result, not an extension-supplied claim, must identify the exact action/release/generation and carry a completed graph run ID. Installed native capability graph receipts leave the separate `effect` member as `uncertain` even for a valid, completed graph (see installed `application/dist/native-binding.js`). The synthetic persistence readback confirms the particular domain outcome, not general exactly-once effects or the Stage 4 broker.

## Reproduction

Node v24.22.3, Chromium 131.0.6778.0, Linux. Exact 19 package pin digest `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`. Form module SHA-256 `657c55d6cbf40e63e3e5ec9a465b987b1b21c2fff223d61ed31e112c3d0e2eca`. Source: [form fixture](../../../test/fixtures/stage04-form-proof/declarations/form.yaml).

```sh
npm ci
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
node node_modules/@victframework/scaffolder/dist/cli.js catalog
npm run build
node --disable-warning=ExperimentalWarning --test test/browser/stage04-form-proof-inspection.mts test/host/stage03-second-ui-extension.test.mts
python test/browser/stage04-form-proof.py --assets var/browser-build --chromium /path/to/chromium
```

The installed Scaffold catalog's routed-workspace playbook is declaration-only and cannot author a governed write. The fixture's checked native composite lane is based on the pinned CF03 Shift Desk typed form, attached to an explicit capability graph rather than its resource mutation. Briefing, action trace and source-backed relation assertions use the installed App Inspector APIs, not a hand-authored diagram. Chromium exercises the ordinary installed Settings review/approval and native navigation/submit. No claim to have independently requalified all six instruments, live provider, or visual Designer App Map.

## Evidence boundary

This qualifies a fixture-only stock create form and existing selected-native host path for one workspace-scoped graph. It does **not** qualify TORIS4-005's isolated worker/broker, TORIS4-006's generated Film Practice Log, stage-wide worker containment, multi-form/list/detail routes, editable prefills, multiline plain-text notes, unknown save recovery, Windows, or rollout. VitApp uses its stock screen shell inside the Tori workspace for this narrow proof; an embed-only renderer/public native form controller and complete production accessibility/layout still require review. Form inputs accept full values of the proven date and single-line note type within existing HTTP limits; no new length cap or silent truncation. Generic document interactions remain denied.

## Observed result

- **PASS, bounded:** exact build, native Briefing/Trace and map relation, two existing passive extension tests, and Chromium at 1200×820 and 390×780. Selected release `v1_91ebf283598e9a9a49f674ec29285fe0d399e10a74fb1191f4ba77f0e8b57ffc`, occurrence 1. Epoch 1 → disabled → epoch 3. Browser-native form rendered declared date and note; blank keyboard submission focused the invalid date and produced zero writes. Both widths accepted valid values and announced stock success. 390px used ordinary stock extension Select, without document horizontal overflow.
- Exactly two synthetic writes persisted, first `run_ffd6201c-24b9-4a46-9f8c-f6abdedb57fe` and then `run_482d9054-ea78-4735-8539-182ce0f5b4e8`. Reusing the first request returned 409 without another write; forged action/grants refused (404), invalid calendar date rejected by native contract (422), unauthenticated fetch refused (401). Disabled submit refused (404); after re-enable both old endpoint and old activation sent to the current endpoint refused (409). First accepted row remained unchanged through toggle and narrow reopening; page reload produced no third write.
