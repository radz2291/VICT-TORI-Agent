# Independent Windows review for the guarded cumulative follow-up

## Cumulative streaming candidate

**Controlled browser lifecycle passed on `d9e8b60d7a7897d9e46f9dbadeb5037b283b166c`.** A separate Windows consumer reproduced the build from a clean detached checkout. Its package manifest, npm lock and archived dependencies matched the independently installed `99906558ed349f82f95024a6a2d9b4f0f38a85e8` byte for byte. The 19 archives verified at `sha256:225e26f11d632741ac6f368faa29661f8c46acfb0a560192aa72cb1f7213e895`. VICT Foundry is pinned at `4bfac02691539cb9f02aef3b7753a1030e99b2cf`, the VICT–Mastra overlay at `1dc0153b383a3c59b0816cebfbd88c9abe04a660` and Mastra Core at `1.88.0-alpha.10`. [Previous independent consumer proof](cumulative-independent-review.md) · [Installed pin evidence](native-builder-skill.md)

Node 24.22.3 and Vite 6.4.3 produced the same 22 browser assets at `sha256:f2aff06d83dc401b3161de85697cd588892e38eb42c7d4f81bc1f8a1b4086952`. The manifest hashes the files using lowercase SHA-256, two spaces and their forward-slash relative paths, sorted by path with LF line endings. The native supervisor source SHA-256 was `a379e29606dd402a66f96ca7f8060abe791f86d47005d7550ada7bb57d3eeda1`. The helper was `407fc0020234daf0364c9539431ab4a9c6818e1c9ac468550ffe65fde7e05761`. The worker manifest was `47b1af1cd4a5c5b5d04103c7559229a23212f08dfe3d9c27fcbcf3a30c276f95`. [Native Windows worker evidence](mytingkap-native-preview.md)

- The six focused projection and ordered trace tests passed. The coalescing change defers the view read by one event-loop turn. It retains invalidations received during that read, suppresses superseded snapshots and cancels queued work on unsubscribe. Native publication, diagnostic settlement, actor and turn binding, authorization and durable writes use their existing paths.
- The intercepted Coding Plan comparison passed. The tool-free native path emitted two display-qualified deltas. The tool-bearing replies had the same normalized reasoning and first text before one issued a tool call. The native same-turn continuation preserved the provider's exact required reasoning. The fixture found no chat-only raw reasoning forwarded to the app. [Coding Plan wire boundary](coding-plan-tool-thinking-boundary.md)
- The actual cumulative Windows CLI passed the browser lifecycle with intercepted provider calls and fictional Daily Reset data. Add connection exposed 316 API choices and the separate ChatGPT sign-in. The custom endpoint form was available. Ordinary replies, approved native Builder skill steps, the invalid field correction, keyboard Prepare and ordered diagnostics passed. The 390 px and 1200 px contrast and focus checks passed.
- The same browser trial saved two fictional entries on one date, showed one distinct date and the latest next step, and retained them after reload. Separate Settings installation started with an empty installed store. The browser saved through the installed form and separately approved a chat record. Disable, re-enable, exact rollback and warm chat with Builder disabled passed. The browser assertions and launcher process both exited successfully.
- The first run exited 1 after the terminal response appeared without the expected completed Builder milestone in the details. That disposable fixture had already closed by the time it was reviewed. Its native invocation outcome was unavailable. One quiet rerun added failure-only capture of typed invocation and approval outcomes to an ignored copy of the test harness. It used the same assertions and executable and exited 0 with the chronological completion present. No approvals or product code changed between runs.

Reproduce from the exact Windows checkout after preparing the verified worker and the controlled browser fixture environment.

```powershell
& $toriNode scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
& $toriNode node_modules/vite/bin/vite.js build
& $toriNode --disable-warning=ExperimentalWarning --test test/host/workspace-projection.test.ts test/host/ordered-turn-trace.test.ts
& $toriNode --disable-warning=ExperimentalWarning test/host/coding-plan-thinking-wire.proof.mjs
& $toriNode --disable-warning=ExperimentalWarning test/host/stage04-provider-route-parity.proof.mts integrated browser-lifecycle var/browser-build $toriWorker --owner-catalog
```

This run used a disposable workspace, an intercepted provider and no user credentials. Fresh live Film Practice Log acceptance, owner approval and cumulative permanent Delete are separate gates.

## Accepted archived tree reference

**Controlled native process-restart proof passed on `774cb6d450dc18925ce76427e289c49d07be0798`.** The separate accepted checkout installed 408 packages with `npm ci`. Its 19 archives verified at `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`. Node 24.22.3 ran the named installed guarded tree fixture, 1/1, exit 0.

The fixture used an owner-created fictional target with root, later, nested and inherited edits, plus an unrelated fictional sibling. Named Cancel preserved the target. A separate exact confirmation recorded Pending. A second launcher process recovered the fence, reported terminal deletion and retained the sibling transcript exactly. All six target canaries were absent from the closed guarded Mastra database and its available WAL and SHM files. The check also verified the selected source-backed permanent Delete action. [Accepted guarded archive proof](../01/guarded-archive-tree-delete.md)

```powershell
& $toriNode --disable-warning=ExperimentalWarning --experimental-strip-types --test '--test-name-pattern=declared guarded archived tree' test/host/disposable-branch-tree-launcher.proof.mts
```

This is the accepted standalone branch-tree reference. The cumulative Windows launcher uses a separate composition and needs its own release, recovery and raw-storage qualification.
