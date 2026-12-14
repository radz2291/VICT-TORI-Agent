# Cumulative Windows provider catalog

## Foundry brief · 14 December 2026 MYT

The owner found a product regression in the review handoff. Drafts #9 and #10 were provider qualification fixtures. Their launchers restricted the actual Settings catalog to one GLM route. The provider catalog, model descriptors, custom connection rules and sign-in adapter themselves match canonical accepted main `774cb6d450dc18925ce76427e289c49d07be0798`. Inspection of its owner-local launcher and the installed VICT Mastra exports found 316 published Mastra providers, 315 eligible named API routes, and 317 Settings routes after adding the accepted custom endpoint and ChatGPT consent routes. The ordered provider, model and setup descriptor digest is `sha256:a9f4109fe81755ff44d7f9b52663fc70b10f3e2b2227c9c59430fb6839c13a7a`. VICT CF03 `4bfac02691539cb9f02aef3b7753a1030e99b2cf` and the exact 19-archive lock remain the authority.

| Owner journey | Existing control and trusted authority | Verification |
| --- | --- | --- |
| Open Settings and add a connection | Stock Models & providers uses the same VICT–Mastra catalog and accepted custom endpoint and ChatGPT consent adapters | Match every exposed provider ID, available model and auth method to accepted main. An unknown provider and a manual credential for the sign-in route are refused. |
| Enable an eligible model and send ordinary chat | The selected provider binding admits the installed VICT Session Setup and Mastra turn | Verify the model picker lists only enabled choices. Confirm a non-Builder route streams ordinary chat with Builder excluded. |
| Prepare and try an extension | Existing chat tool admission, typed worker and explicit preparation approval continue to use the two previously qualified route/model combinations | Keep this restriction in Builder. Verify native installation approval, trial isolation and recovery with a controlled provider response. |

Use the normal cumulative Windows entry point in a fresh disposable workspace. Earlier fixture launchers keep their explicit purpose. Same-window accepted account consent uses its existing callback implementation and binds the attempt to the current browser session and mounted Settings port. The owner can inspect the full UI without configuring a provider. All model and account transport checks use controlled fixtures.

## MyTingkap verification · 14 December 2026 MYT

The exact executable is `605bfca674c29c24ec0758201ab279f5f64c5f9f` on Node 24.22.3, Vite 6.4.3 and the pinned native Windows worker. The 19 VICT archives and package lock verify at `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`. The 22 compiled browser assets have manifest digest `sha256:4696158a53999d148809a75ae9433e05347b39a8d603914ef5ec434b923b44f4`. The manifest uses lowercase file SHA-256, two spaces, a forward-slash relative path and LF per line, sorted by relative path. The prepared Windows supervisor receipt binds its exact source bytes. [Windows worker preparation](mytingkap-native-preview.md#windows-worker-and-package-pins)

- **Provider and setup parity.** The canonical owner-local HTTP Settings projection and the cumulative projection matched all 317 routes and their ordered model descriptors, setup method, custom endpoint and validation flags at `sha256:1622b360fad8baa96bb9797e6aaccc95f20cb4793838807f6c0fd1df428a1e25`. The actual Add connection screen showed all 316 API-key options, the custom HTTPS endpoint and model fields, and account sign-in with an enabled ChatGPT choice. An unknown provider disappeared from search. Settings refused an unknown provider, an unavailable model, a manual key for the consent route, and a default on a disabled connection.
- **Ordinary chat and tool admission.** The enabled Groq fixture streamed an ordinary reply from `llama-3.3-70b-versatile` with zero tools exposed. The test then selected the supported `glm-5.3-flash` setup. Builder and Scene Review tool admission uses the two qualified Z.AI routes in this review. The Builder surface explains its model requirement independently of provider setup.
- **Native and browser lifecycle.** A scripted standard Z.AI stream admitted a Daily Reset proposal in ordinary chat and waited for preparation approval. The compiled stock Try form saved two fictional entries on one date and showed the latest next step. Installation needed a separate Settings decision. The installed fixture accepted both form and approved chat writes, retained both at read-back, preserved them across disable and re-enable, and restored the previous selection on compatible rollback. Native selection occurrences were 2 → 3 → 4. Desktop and narrow browser checks passed. The test ran on a disposable workspace with intercepted provider requests.
- **Inherited paths.** Thirteen scoped tests passed across Settings, consent, isolated development preflight, the exact one-shot permit, trial expiry, Scene Review and scheduled extensions. A consent started against an old Settings port refused a callback before exchange and discarded a grant after an in-flight mount change. The accepted guarded owner-local launch still started with 317 routes and zero connections, blocked writes before setup and reloaded the same release.
- **Independent source review.** PASS on the executable commit for accepted provider assembly, directory-bound cumulative startup, ordinary model admission, and the unchanged trial, installation, rollback and one-shot boundaries. Consent remains tied to the initiating browser session and captured Settings port. A remount after the original persistence operation begins was outside the fixture, and there is no write path to a replacement port.
- **Cold start and owner tab.** A separate native process served the exact 22 compiled assets and the accepted Settings digest with zero connections. It opened in the Codex in-app browser at **Add connection**. The account page showed ChatGPT, and its API picker exposed all 316 options. A separate fresh process verified the stop marker and ready-file cleanup while the owner review stayed running.

The first compiled browser fixture passed every UI assertion, then exited with a Windows SQLite shared-memory file lock during disposable teardown. Its temporary workspace was removed by the fixture's final cleanup. A traced follow-up and a direct rerun against the same executable completed the browser flow and cleanup successfully. The file lock did not recur in the separate cold start and stop check.

## Owner review and reproduction

Open **Settings → Models & providers → Add connection** in the cumulative Tori tab. **Sign in with an account** shows ChatGPT. **Use an API key → Browse providers** opens the full accepted API catalog. This workspace has its own settings and vault. Review of the catalog works without a credential. Live chat and a fresh live Builder run on this exact cumulative assembly remain open. The earlier live Film Practice Log proof is recorded separately. [Live proof](mytingkap-closeout.md)

The source is in [draft PR #11](https://github.com/radz2291/VICT-TORI-Agent/pull/11), stacked on the earlier standard API fixture. The accepted app and older review sessions did not supply any credentials or data to this workspace.

With the pinned Node executable and matching prepared Windows worker, build with the locked dependencies from this review checkout. Launch the cumulative app with a fresh private ready path. Use its one-use browser address locally in Codex. Ctrl+C or a file at the ready path plus `.stop` stops and removes this disposable workspace.

```powershell
$reviewReady = Join-Path (Get-Location).Path ('var/cumulative-owner-review-' + [guid]::NewGuid().ToString('N') + '.json')
& $toriReviewNode scripts/launch-tori-windows.mts $toriReviewWorker $reviewReady
```

To repeat qualification with intercepted provider traffic, use the pinned browser test environment and run:

```powershell
$fixture = 'test/host/stage04-provider-route-parity.proof.mts'
& $toriReviewNode $fixture integrated lifecycle var/browser-build $toriReviewWorker --owner-catalog
& $toriReviewNode $fixture integrated browser-lifecycle var/browser-build $toriReviewWorker --owner-catalog
& $toriReviewNode test/host/fresh-guarded-owner-local.proof.mts var/browser-build
```
