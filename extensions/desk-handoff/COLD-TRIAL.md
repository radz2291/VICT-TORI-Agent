# Desk Handoff: cold trial A

A fictional library desk worker opens Desk Handoff from Tori's workspace navigation and can immediately see what the next shift must check, followed by secondary notes. In the narrow Tori shell the same document should remain readable without a separate layout or scroll direction. Follow the existing Scene Review navigation and native document path, not a separate dashboard. Shift information is authored sample text, not writable or live data.

| Journey | Declaration and effect | Refusal/recovery |
|---|---|---|
| Open Desk Handoff | Stock VICT document section, headings, paragraphs and lists; exact route and document in trusted package; scoped host reads installed plan. No custom renderer, mutation, native run, model, grants or data store. | Only selected and enabled package can expose the surface; reject methods other than GET. |
| Disable or enable | Existing Settings → Extensions, shared Tori host and durable activation epoch. | Disabled route disappears, old activation link stays stale after re-enable, and chat draft stays in the original chat. New page mount keeps same fictional text; no user-editable data to persist. Restart should retain the shared disabled setting. |

Base Tori 3e126b25e1086cf80ab55fbde26aa822d4956c9b; pinned VICT Foundry CF03 4bfac02691539cb9f02aef3b7753a1030e99b2cf. Lock check matched 19 archives, sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d. Selection version and occurrence to be measured from the installed trial. No owner workspace, merge or deployment.

## Result: PASS for this scoped cold trial

Clean managed Linux x64; Node 24.22.3, npm 11.21.3, Chromium 158.0.8127.0. Run from the checkout root with Python Playwright and a working Chromium binary:

```sh
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
npm ci
npm run build
# ../vict-cf03 is a separate exact checkout of the Foundry source pinned above.
node_modules/.bin/vict-scaffold composite discover declaration ../vict-cf03 "read-only handoff summary"
node_modules/.bin/vict-scaffold composite discover declaration ../vict-cf03 text
node extensions/desk-handoff/author.mts
node scripts/verify-stage02-composer.mjs candidate
node --disable-warning=ExperimentalWarning --test test/host/stage03-second-ui-extension.test.mts test/host/chat-extension-tool-epoch.test.mts test/host/stage02-product-integration.proof.mts
python extensions/desk-handoff/verify-trial.py --chromium <binary> --assets var/browser-build --evidence <output-dir>
```

- Public VICT composite scaffolder authored the packaged YAML and cross-checked the revision and source evidence. Tool discovery was treated as a lead, not runtime eligibility. The unchanged shared browser rendered the selected stock passive document. The isolated launcher is the sole trusted registration: no changes to core, VICT packages, shared registry, shell, Settings, or product release.
- Opening from normal desktop workspace navigation focused the workspace heading and rendered fictional content. The opened document also fit 390 px without clipping the priority paragraph. [Desktop](evidence/desktop.png) · [390 px](evidence/narrow.png). The narrow proof is viewport resize of the opened workspace, not independent phone navigation.
- An actual authenticated POST to the selected read-only surface returned 405. Disabling in Settings removed workspace navigation, restored original chat focus and unsent text, and returned 404 for the prior surface endpoint. The run then stopped the entire host and opened the same disposable data from a new process: disabled persisted. Re-enabled from Settings without automatically mounting the workspace. Opening again rendered the same content; old activation endpoint returned 409. [Disabled](evidence/disabled.png).
- Initial selection: extension release `v1_d948e981a375cd9ec60660ef780044a1256d9aa63ee57fca6fe28ad700b58975`, occurrence 1, epoch 1. Installed document application version `v1_f95075115cd32eefcf457e040987fceea9312f24a0d53c9c655f273352fd5033` agreed exactly with the preview's native structural inspection. That description contained the installed route and document and reported structure digest `sha256:8753607d4156ebafa4112a568bbb29fd178b9f6b9da422b5cc901fdc889f7683`. This is not full map or runtime tracing coverage. The fixture has no agent action, so authoring and visibility do not assert VICT run/receipt or external provider activity.
- Existing regressions: 6 native composer assertions; 4/4 Node tests on installed Stage 2 integration and restart, second-UI lifecycle and registration refusal, and held chat-offer epoch fence.

## Cold-path friction

1. Tori's skill links the declarative fixture but not its adjacent trusted adapter, isolated launcher, or restart test at the step that asks for registration. Those examples are in the repo and removed the ambiguity once found. Link the three runnable files directly in the workspace-contribution recipe.
2. Public `addModule` refused a fresh manifest with an empty module list. For an extension authored in its own staging directory, start with the documented `scaffold` request containing one module, then run `checked` and package the emitted bytes. Include that tiny command recipe; it avoids making authors guess how to bootstrap the VICT compiler for a read-only extension.
3. The generated Stage 2 preview returns an `inspect()` handle, but does not mount `/api/inspection/native`. The guarded/other launchers expose an HTTP inspector, so guidance should name the correct inspection entry point for this preview. A restart of an already selected generated preview must reuse its data without `bootstrapGeneratedExtensions`; the cold boot selection list is for a new data directory.
4. The shell doesn't pad generic documents. Stock VICT `localStyle` handles normal page gutters without a specialist UI wrapper. Generic workspace mounting is deliberately passive; a registered interactive control is not equivalent to a passive document.
5. Infrastructure only: the Windows system disk was too small for a fresh install; the test ran in a clean isolated cloud checkout. The cloud `chromium` wrapper had no local binary behind it; a working standalone browser resolved that. No live accounts, keys, owner data, deploy, or main merge.
