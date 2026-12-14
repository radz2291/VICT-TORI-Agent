# Windows cumulative chat timing diagnosis

14 December 2026 MYT. The controlled Windows comparison used Node 24.22.3, the same 1200 × 900 Chromium viewport, the accepted owner-local app at `774cb6d450dc18925ce76427e289c49d07be0798`, and the cumulative Windows app at `749152bab9caa926ae3f8246d52ab6510f1c98ac`. Both started fresh disposable workspaces, used the same approved-route shape with a synthetic Z.AI Coding Plan `glm-5.3-flash` connection, and ran three ordinary chats. Every provider response was intercepted. The fixture released six text fragments per response, paced at 160 ms. It measured the local server's workspace SSE write and the text appearing in the stock chat feed. There were no external provider requests, persisted owner credentials, or owner data.

| Ordinary chat measurement | Accepted baseline | Cumulative app |
| --- | --- | --- |
| Send to provider request, ms | 136 / 305 / 211 | 411 / 328 / 625 |
| Send to first visible text, ms | 498 / 706 / 597 | 818 / 776 / 1200 |
| Median provider fragment gap, ms | 167 | 168 |
| Median fragment delivery to host publication, ms | 34.5 | 111 |
| Median host publication to visible text after the initial batch, ms | 5 | 5 |
| Host publications / different visible update times | 6 / 5 on each run | 6 / 5 on each run |
| Send to observed settled reply, ms | 1921 / 1943 / 1929 | 1918 / 2090 / 2291 |

The test found two differences on the host path: time before a provider request and time between a fragment and the host's publication. It did not identify a single source-level cause for either. Both builds published all six paced chunks, and both rendered the first two together. Timing of later DOM updates was similar. This test excludes internet timing and provider variance for this fixture only.

Three cumulative Scene Review turns showed the registered card. Three Builder turns produced durable candidates and automatic Preview links. Builder's first visible text took 615 / 755 / 784 ms. The test clicked Prepare 149 / 53 / 958 ms after the host published the decision control. The next model request arrived 12.341 / 11.798 / 10.416 s after the click, which includes the real candidate worker and detached verification. The six later content chunks appeared separately in each run. The accepted app had no Builder lane for a like-for-like comparison. The existing scene path is available in its dedicated Stage 03 launch and needs separate timing if used as an analogous tool comparison.

## Source paths to test

- `createWorkspacePorts.read` reads model choices, authorization for the disabled Send button, extension surfaces and artifact references, chat cards and any pending Builder decision before publishing the view. At `749152b` it calls the durable Builder approval reader on every running view. That ordinary path executes the approval list query before discovering there are no decisions for the turn.
- The extension projection is absent on the matching accepted owner-local Settings and chat launch. In the cumulative app it walks the active extensions. Each surface can read the same selected release through both lifecycle and authenticated session reads. Builder's artifact reference revalidates the session and activation and looks up the staged handoff. These checks matter when a selection or extension state changes. The number of checks is a source finding. This comparison does not time their individual cost.
- `readSelection`, `derive` and the dispatch path perform repeated route/profile and mount checks. Some of those calls already exist at `774cb6d`. In the cumulative app, eligible tool checks add current extension authority, and the native skill lane adds an eligible-skill pass and a fresh choice check before provider dispatch. The governed skill callbacks continue checking the current activation at their own boundaries. The extra pre-dispatch work is compatible with the observed delay. It remains a hypothesis about how much time each call contributes.

The first controlled source experiment keeps the installed browser assets and worker fixed. It avoids recomputing idle provider availability while Send is disabled and consults the durable approval projection only after a native approval milestone. Replay and live events use the same approval state, and the decision endpoint continues to validate the durable approval and current authority. This tests two display-projection costs together and cannot attribute changes to either in isolation. Further profiling should time concrete spans without dropping execution fences.

## Projection experiment

The only executable source delta from `749152b` during the experiment was `src/host/workspace-projection.ts`, with SHA-256 `beabb1e9dfcaa629e3ded63ad7fb1d0e73970b444fe99ef0c25100947f56c95f` for the file used on Windows. The compiled browser and native worker were unchanged. The same three-repeat fixture exited 0.

| Ordinary chat measurement | Before projection change | With projection change | Accepted baseline |
| --- | --- | --- | --- |
| Send to provider request, ms | 411 / 328 / 625 | 217 / 277 / 351 | 136 / 305 / 211 |
| Send to first visible text, ms | 818 / 776 / 1200 | 624 / 688 / 813 | 498 / 706 / 597 |
| Median fragment delivery to host publication, ms | 111 | 72.5 | 34.5 |
| Median host publication to later visible text, ms | 5 | 5 | 5 |
| Send to observed settled reply, ms | 1918 / 2090 / 2291 | 1884 / 1889 / 1925 | 1921 / 1943 / 1929 |

All three Scene Review cards, all three real Builder decisions and automatic previews, and all three broker Prepare commits were observed. Each ordinary run still published six fragments and rendered five distinct updates. Hosted approval publication to the automated click took 184 / 57 / 931 ms. From that exact click to the next provider request took 12.131 / 10.980 / 10.814 s, within the same range as before. The provider catalog projection kept fingerprint `1622b360fad8baa96bb9797e6aaccc95f20cb4793838807f6c0fd1df428a1e25` and the same Settings and chat selection outcomes. The cumulative archived-chat surface offered Restore with no Delete control. The accepted archived-chat surface offered both. No record was deleted.

The bundled projection changes removed measured time in this repeat, with no observed loss of publication cadence or the Builder decision. They do not isolate the relative cost of Settings eligibility and approval queries. The median time to first visible text is still 91 ms higher than the accepted baseline, and host fragment publication still has a 38 ms gap. The cumulative app and accepted app mount different extension sets, and these three runs characterize the tested controlled condition.

A narrow follow-up is to measure the awaits inside `extensionUi.project` and the pre-dispatch route/skill preparation chain separately. If duplicate selection reads dominate the projection, the read-only surface snapshot can share a session authorization and release selection across its current extension captures. Recheck selection, scope and epochs before publishing after async reference reads. Keep every invocation, approval, skill grant, and effect fence at its existing trusted operation. On Send, retain revalidation after genuinely asynchronous credential, model and authority operations. Avoid sharing any snapshot across a policy, settings, activation, or occurrence change. Repeat the paced ordinary and governed tool fixture and verify disable, stale receipt and replay while measuring.

To reproduce, run `test/host/stage04-cumulative-parity.proof.mts` from the exact worktree with the matched browser executable and Windows worker. Use `baseline var/browser-build` in the accepted tree and `cumulative var/browser-build <worker>` for the cumulative workspace. Set `TORI_BUILDER_PROOF_CHROMIUM` and the Python Playwright environment to the project's local test binaries. The accepted browser was rebuilt in a separate checkout using a dependency copy with an identical lock and verified archives after clean extraction stalled. This is installed controlled timing, separate from a fresh-install independent authority review and a live-provider result.

The projection change measured above is committed as 99906558ed349f82f95024a6a2d9b4f0f38a85e8. The committed source preserves the independently rebuilt browser assets and package pins.
