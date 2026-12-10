# Cold trial B · Desk Pulse

**Result:** installed browser journey passed, with an unscheduled Settings action
requiring a narrow generic shell change. This is disposable qualification work,
not a proposal to ship Desk Pulse or a declaration-only extension lane.

- Exact Tori base: `3e126b25e1086cf80ab55fbde26aa822d4956c9b`. Started from
  the repo-owned extension-builder skill and its linked AGENTS, state, active
  stage, intake contract, Foundry gate, pins and examples. Foundry source:
  `4bfac02691539cb9f02aef3b7753a1030e99b2cf` with installed Stage 02 overlays
  from the checked-in archive receipt. Verified 19 archives: package set
  `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`.
- Clean Linux Node 24.22.3 consumer: `npm ci` installed 408 packages;
  `npm run build` passed; `node scripts/verify-stage02-composer.mjs candidate`
  passed 6 native composition assertions. No lockfile or dependency changes.
- `node scripts/author-desk-pulse.mjs` uses the installed public Foundry
  `addModule` against a scratch copy of the actual fixture declaration; it
  generated the native workflow, preserving both base modules. `checked`
  accepted the registered capability and rejected its absence.
- `python scripts/verify-desk-pulse.py --chromium <standalone Chromium>` used
  Chromium 158.0.8127.0 and the normal compiled Tori browser. At desktop width
  it rejected an authenticated uninstalled run, approved the pinned candidate
  in Settings, pressed Run now, and showed Completed in Activity: “Fictional
  desk: ready; no handoff pending.” The Activity projection had run ID
  `run_fb065ed2-5d32-4e31-9f55-c7bc8aaa4baf`. There was no schedule control.
  Disable removed Run now; a same-origin authenticated run command with the
  **current** revision was refused 403 DENIED (not just a stale-revision
  refusal), and the same Activity row remained. A fresh process on the same
  generated workspace retained disabled policy and the same Activity at
  390px. Re-enable restored Run now without redispatch or overflow.
- `node --disable-warning=ExperimentalWarning --test test/host/desk-pulse.proof.mts test/extensions/resolver.test.ts test/extensions/scheduled-job-check.test.mts`:
  13/13. The separate installed inspection harness matched source and assembly,
  found the action, workflow and capability without a trigger, and saw a
  native completed run ID in Activity. The generated Stage 02 browser
  launcher does not mount the general HTTP inspection endpoint (404); this
  harness used the supported preview inspection callback. No missing App
  Map edge was inferred.
- Friction: the documented runnable examples both use schedules. Before this
  trial, the ordinary Settings template only displayed Run now if a schedule
  label was present. A trusted generic `manualRun` metadata field now allows
  the same existing native button without inventing a schedule. Registration
  still requires explicit built-in catalog, typed contracts, dispatch and
  Activity presentation wiring; the manifest is not executable.
- Unsupported request: Settings cannot import and directly execute an
  arbitrary untrusted ZIP. See the builder skill's closing boundary and
  `src/extensions/README.md`: immutable allowlisted local package data,
  registry-supplied implementation, selected occurrence and separate approval.
  No ZIP was installed, read or executed. No bypass implemented.
- Infrastructure only: MyTingkap wasn't suitable for another clean install.
  The Linux system Chromium wrapper lacked its executable; standalone
  Chromium worked. No Windows, production, credentials, owner data or live
  provider proof; no chat or schedule behavior is claimed for Desk Pulse.
