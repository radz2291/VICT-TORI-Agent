# MyTingkap native Film Practice Log preview

**11 December 2026 MYT · Native Windows preview PASS · Owner acceptance open.** Reviewed source [e7c74c1](https://github.com/radz2291/VICT-TORI-Agent/commit/e7c74c1941af3656a727b93748b83d79831babcb) on `codex/stage04-mytingkap-native-preview`. It extends the Windows review base `5f71d98687ad5c82a565f4bc82a98142d2b18932`, which descends from Stage 04 integration `3c4c18d1b33e55cabde221a4cbde691ba7de43d8`. The ordinary Tori checkout and its edits were excluded. The separate [Stage 04 integration record](independent-stage4.md) covers its earlier independent checks and focused live GLM evidence. This Windows run used the disclosed deterministic provider and a new disposable workspace.

## Windows worker and package pins

The earlier [loader investigation](windows-worker-backend-plan.md) observed the failure before any isolated worker response. A detached, suspended Windows process loaded a native canary inside the verified job and LPAC. Node still failed its WSA startup with zero capabilities. The Windows transport therefore runs the shared typed program interpreter with pinned QuickJS-NG in Wasmtime's precompiled Pulley interpreter. The normal Tori host, VICT declarations, native runs, candidate staging, approval workflow and broker remain in use. No framework package changed.

| Installed input | Exact value |
| --- | --- |
| Host | MyTingkap, Windows NT 10.0.26300.0 x64 |
| Tori build | Node 24.22.3, npm 11.19.1, Vite 6.4.3. Verified lock installed 408 packages |
| Node executable / official ZIP SHA-256 | `86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6` / `e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f` |
| VICT Foundry source | CF03 `4bfac02691539cb9f02aef3b7753a1030e99b2cf`; overlay `74147c3cd4a771ea4b1c102ba6a82d97b1092d8b`; Mastra `1ec3127287d139f6d1448a6c89d1bb0790e6bd5d` |
| App package receipt | 19 names, versions and archive integrities in [consumer manifest](../../../vendor/stage02/manifest.json), matched to [lock](../../../package-lock.json). Package set `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d` |
| [Wasmtime 48.0.11](https://github.com/bytecodealliance/wasmtime/releases/tag/v48.0.11) Windows x64 exe / ZIP SHA-256 | `dd471c8fb59a8c9e8161c62c5a1ec1128b1edf3fef2d1166148e1f37110d84b4` / `b4bc72cdbf04e8feee4ea0c16f4bd83fc46ce2136b7c77c99a7c6534b771d12a` |
| [QuickJS-NG 0.18.0](https://github.com/quickjs-ng/quickjs/releases/tag/v0.18.0) WASI / precompiled guest SHA-256 | `2c218412cb8b17e46ee91bea7556ec38f5b9b6bd6312fddd3ceeed14aa71eaaa` / `33dcc7a9558c6433aa46a4c24dd8c70b54e75f0d4e44489f78fbb3ffa11d3980` |
| Native supervisor source / installed helper / build compiler SHA-256 | `304975459d4f8e895d09b95fa203e48d926a9a25c4de073dc0c43af713e27ea4` / `575bd68635a5ba3680356ba208af41bb173d7c1f299863e16adabaccdea3f93d` / `eca02e6b15cde93009a59a3d129d5a77fb5008f2e1cf62cf573b6737c747ecc3`. Build receipt records actual outputs |
| Browser driver | Chrome 158.0.8127.109, 390 × 820 keyboard walkthrough, Python 3.12.10 and Playwright 1.56.0. Separate desktop Chrome Guest handoff |

The supervisor verifies the exact Job, low integrity, exact fresh profile SID, zero capabilities, and the effective LPAC DACL before resume. It allows the pinned engine to read the staged runtime only. WASI exposes no directory preopens, inherited environment, network or stderr. The process receives only two pipe handles. The Job enforces one process, 3 seconds CPU, 256 MiB process commit, and kill on close. The guest has 64 MiB linear memory. The existing 8-second wall and 256 KiB message limits bound the worker. These limits protect process resources and transport. Rejection returns an error without clipping the input. The host recomputes the result and binds it to the program and exact input before the broker may use it.

## Observed results

- **Ordinary browser journey.** The exact chat prompt in the [Stage 04 record](../../stages/04-film-practice-log.md#product-acceptance-what-radzi-does) triggered the installed Builder. The synthetic VICT write approval used a different actor and bound the exact pending invocation. The generated candidate was durably staged. The originating chat opened **Preview Film Practice Log**, and **Try form** saved a fictional locked-off reveal, observation, reason and next experiment through the stock VICT form. Replay returned 409, forged action and candidate returned 404, and a fresh unauthenticated browser context returned 401. Close refused the stale form token and reopening showed a blank trial. A separate explicit Settings decision installed the exact disposable selection and showed zero preview rows in the installed log.
- **Worker and recovery.** The native tests round-tripped exact UTF-8, including a newline, emoji and 13,000 non-ASCII characters. The typed broker accepted the original receipt, refused a copied result and stale authority, and concealed the foreign workspace. The wrong guest digest and invalid URL were refused. A WASI canary could not read the adjacent fictional file or the runtime file, create a file, see the fictional environment credential, or access the networking and subprocess helpers. A positive 8 MiB allocation worked while 96 MiB failed. Request-channel cancellation and wall expiry returned without an intent and released the staged executable. Exact guest PID observation was outside the canary. Job close remains the hard fallback if a supervisor hangs. Profile cleanup in a forcibly killed supervisor remains unverified.
- **Independent review.** A separate reviewer ran the four native worker tests at `81ffce75ccc9fab07ea63c940da7535e11a0d1b3` (4/4) and reviewed the final delta at [e7c74c1](https://github.com/radz2291/VICT-TORI-Agent/commit/e7c74c1941af3656a727b93748b83d79831babcb). The reviewer verified the preview-scope test and reproduced 200 Close, a fired scope AbortSignal and 409 for the held submit in a synthetic concurrency check. The stock browser walkthrough covered Close and replay. It did not time Close against an active native guest. The final delta threads the host's abort signal through detached dispatch, the worker and the broker. It also keeps the launcher available if Stop invalidates a pending synthetic approval.
- **Handoff.** The finished app opened at its clean local address in a Chrome Guest window with the full prompt ready to send. The Codex in-app browser was unavailable to the Windows tool session. The walkthrough uses fictional data and the deterministic provider. Owner acceptance, Linux rerun of the refactored transport, and deployment remain outside this evidence.

An additional headless Chrome run drove the same full prompt and stock form against a separate instance of the standalone Windows launcher. The launcher provided the exact synthetic write approval, the browser completed its explicit disposable Settings decision, and the stop-file shutdown removed the private ready file.

## Reproduce from an isolated checkout


Install the locked packages with `npm ci` and build assets with `npm run build`. Use the official Wasmtime Windows x64 ZIP and QuickJS-NG WASI module above. Set `TORI_BUILDER_PROOF_CHROMIUM` and use a Python environment containing Playwright 1.56.0 for the browser drives.

```powershell
node scripts/verify-stage02-package-pins.mjs vendor/stage02/manifest.json package-lock.json
pwsh -File scripts/prepare-stage04-windows-worker.ps1 -Wasmtime <verified-exe> -QuickJsWasi <verified-wasm> -OutputDirectory var/windows-worker
$env:TORI_STAGE04_WINDOWS_WORKER=(Resolve-Path var/windows-worker).Path
node --disable-warning=ExperimentalWarning --test test/stage04/windows-worker.test.mjs test/stage04/builder-review-ui.test.mts test/stage04/builder.test.mts test/stage04/interactive-preview.test.mts test/stage04/live-proposal-permit.test.mts test/host/stage04-operator.test.mts test/host/stage04-operator-mounted.test.mts test/host/stage04-form-write-token.test.mts
```

The full command passed 18/18 with zero skips, including the mounted native selection, disable/reopen and governed rollback test. For an interactive walkthrough, pass the prepared worker directory and a fresh ready-file path inside a private local directory to `node scripts/preview-stage04-windows.mts`. The ready file carries the one-use bootstrap address. Open it locally and use fictional input. Creating a file at the ready path followed by `.stop` shuts down the preview. The launcher also handles Ctrl+C.
