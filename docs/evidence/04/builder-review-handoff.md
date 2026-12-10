# Builder chat to exact owner review

**Bounded offline passage, not Stage 4 closure.** Tested handoff delta on exact integration `f5460339efc03d330aa488ec4d77672c98236032`. Pinned Node 24.22.3 and the unchanged 19-package lock; Chromium 131.0.6778.0 at 390×820. Earlier WIP was recovered after a managed environment restart.

1. `startStage04BuilderWorkspace` creates a new isolated offline workspace. It loads the trusted Builder extension, never the generated log. The actual Chromium chat composer sent the typed build request. A different synthetic native approver authorized the exact Builder write. No real provider or user credentials were used.
2. The native Builder workflow produced a new checked candidate and earned a completed VICT receipt. The Builder handoff binds that exact digest/revision and run to the same authenticated actor/workspace/chat. Its normal chat-linked item opens the Builder's scoped read-only extension surface. The preview renders the generated stock VICT form and shows its actual declaration, requested access and base. A preview read cannot save entries, select a release or prepare an approval.
3. Separately, the trusted launcher runs the exact newly generated package in a fresh, disposable native detached workspace, invokes its actual stock form action with fictional values, checks its one broker receipt and duplicate refusal, seals detached evidence, and prepares an exact VICT Operator review only if the local trusted policy authorizes preparation. This does not select anything in the Builder workspace. There is no browser bootstrap/session URL in the Builder output.
4. Chromium clicked the exact Settings review for that candidate. A wrong review ID returned no review. The extension was not enabled before the explicit synthetic-owner click. **Approve installation** used the existing authenticated Settings native owner port, returned `ready` and advanced the release occurrence. Receipt remained visible in Settings after the deliberate selection change. An earlier run installed correctly but incorrectly left Settings and hid the receipt due to an old Builder activation; this build detaches that prior view when entering exact owner review.

The displayed candidate preview before approval is read-only. The launcher verifies actual interactivity through a separately disposable native form action; users can use the actual generated form after explicit approval within this isolated workspace. For the separate interactive pre-install Chromium walkthrough, run the generated detached form/history test. This launcher intentionally deletes its temporary workspace when closed; owner-selected restart/rollback proof is separate. No production, live GLM or main merge is implied.

```sh
npm ci
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
npm run build
TORI_BUILDER_PROJECTION_PROOF=1 TORI_BUILDER_PROOF_CHROMIUM=<verified-Chromium-131> \
  node --test test/stage04/builder-review-ui.test.mts test/stage04/builder.test.mts \
  test/stage04/worker-broker.test.mjs test/host/stage04-operator-mounted.test.mts
```

**Result: 8/8 passed** in the combined bounded lane. Stage 4 live-provider verification remains separate.
