# Windows host streaming spans

The Stage 4 guarded follow-up compares the accepted owner-local source `774cb6d450dc18925ce76427e289c49d07be0798` with the cumulative source `b26ac4ddec693528572c5de767106cd666631de9`. Both instrumented runs used the existing paced browser fixture, Node 24.22.3, a 1200 × 900 test browser, a fresh local workspace and the same intercepted GLM Coding Plan model. Each emitted six fictional text fragments in each of three fresh ordinary turns. The exact compiled browser and worker were copied read-only into the isolated follow-up checkout. Both tests exited 0. No actual model request left the fixture.

The measurement preload wraps named awaits, observes fictional markers reaching native hub delivery and records workspace JSON serialization time and byte length. It never stores a request, credential or real response. The same preload and browser observer ran on both variants. Span durations include child awaits and can overlap. They describe the instrumented runs and should not be added together or substituted for the earlier uninstrumented [cadence comparison](cumulative-windows-cadence.md).

## Baseline profile

| Measurement | Accepted owner-local | Cumulative |
| --- | --- | --- |
| Send to provider transport, ms, per run | 223 / 135 / 152 | 581 / 387 / 695 |
| Send to first browser text, ms, per run | 581 / 506 / 532 | 1058 / 848 / 1314 |
| Synthetic provider pacing, median ms | 166 | 174 |
| Provider fragment to native hub delivery, median ms | 3.55 | 4.21 |
| Native hub delivery to workspace SSE write, median ms | 28.88 | 133.45 |
| Workspace serialization per fragment, median ms | 0.11 | 0.24 |
| Workspace serialization size, bytes | 12,466–13,151 | 13,089–13,774 |
| Workspace write to later DOM update, median ms | 4 | 8 |
| Full workspace reads per six native deltas | 12 / 12 / 12 | 12 / 12 / 12 |
| Full workspace read median, ms, per run | 10.23 / 14.97 / 17.73 | 54.87 / 65.95 / 95.11 |
| Extension projection median, ms, per run | Unmounted in this owner-local reference | 15.75 / 14.27 / 18.20 |

Both variants actually wrote all six fragments. The two workspace reads per native delta reflect two invalidations for the same accepted event. The hub updates the run's public answer and marks the view changed. The accepted ordered-trace slot later notifies its subscribers. The current `subscribe` starts reading immediately and re-reads if the view is marked dirty while that read is in progress. An invalidated first read is discarded before SSE publication. The baseline also did this duplicate work. The cumulative features make each duplicated read materially more expensive.

On the cumulative run, each six-delta window made 24 explicit release validations and 24 scoped session reads inside its 12 extension projections. Each projection had two artifact-reference slots, including optional no-op slots. The chat-card lookup added a median 4.41 / 4.88 / 5.44 ms per read. Even together those measurements explain only part of the full read time. The profile rules out JSON serialization and initial provider-to-hub delay as dominant contributors in these runs.

Before provider transport, the accepted path resolved the selection three times, route 11 times and tool eligibility six times per Send. Cumulative resolved them eight, 13 and 11 times and made five skill eligibility passes. Cumulative selection spans, which include route and authority work, totalled 86.39 / 52.28 / 87.10 ms per initial request, compared with 5.71 / 3.04 / 2.41 ms. The cumulative host additionally ran three full view reads in each pre-provider window. These sums overlap across tasks and do not constitute a causal decomposition of elapsed time. A dispatch optimization still needs its own controlled comparison and proof that all current actor, roster, release, settings, tool and skill checks run at execution boundaries.

## Narrow experiment under test

Coalesce notifications due within one event-loop turn before constructing the existing workspace projection. Keep state revisions synchronous, the existing projection authority reads, active subscriber checks and ordered native event storage. Use the same six paced deltas to verify one fewer redundant view read per fragment without losing a publication. Separately exercise Builder decision replay, Stop, activation revocation and automatic Preview through the ordinary browser. No fixed batching interval or dropped stream event is needed.

Combining durable projection reads is less direct for the measured configuration. The active surface set has two entries. A defensible shared proof needs selected release and scoped session at the start plus a fresh check after asynchronous reference reads, which also makes four checks. Profile projection calls again after eliminating discarded views before changing that access boundary.

## Matched notification coalescing

The follow-up uses the current guarded cumulative launcher in each arm. The diagnostic preload gives the control the prior b26ac4d subscription scheduler. Both arms otherwise load the same executable sources, compiled browser, pinned worker and installed provider stack. The frozen executable diff fingerprint against b26ac4d was `4d712dc58711768284e0704884096abc5d5fc987b3abea644ceee2358ed2d6ac`. It was unchanged at both ends of both runs. The guarded host used working projection source SHA-256 `e365fbb7b7894faa2957c2075198b01c2a3f92f9e1ac6ad9e6c716c087db09cc`. Both controlled arms exited 0.

| Measurement | Prior subscription | Coalesced subscription |
| --- | --- | --- |
| Full workspace reads per six fragments | 12 / 12 / 12 | 6 / 6 / 6 |
| Extension projections per six fragments | 12 / 12 / 12 | 6 / 6 / 6 |
| Workspace SSE writes / distinct DOM updates per turn | 6 / 5 each run | 6 / 5 each run |
| Send to provider transport, ms | 543 / 422 / 464 | 460 / 154 / 130 |
| Provider fragment to workspace publication, median ms | 108.5 | 18.5 |
| Native hub delivery to workspace publication, median ms | 88.55 | 14.50 |
| Send to first visible text, ms | 1059 / 836 / 999 | 824 / 508 / 520 |
| Send to first double-frame proxy, ms | 1070 / 840 / 1001 | 833 / 522 / 522 |
| Workspace write to later visible text, median ms | 9 | 4 |

A double `requestAnimationFrame` callback gives a window in which the browser could present the first observed text. It does not measure physical display output. Provider pacing medians were 173 and 166 ms. With three repetitions and different local scheduling around each turn, the elapsed times describe this sample. The strongest effect is halving projection work while retaining all six publications and the same visible cadence. Selection, tool and skill eligibility call counts before provider transport stayed at 8, 11 and 5, respectively. The test therefore supports retaining the projection change. Further admission deduplication needs its own measured case.

Node's focused workspace and ordered trace checks passed 6/6. The new test delivered the native and ordered-trace invalidations for one pending Builder approval, observed one rebuilt view, refused a decision for a different chat, accepted the current decision and observed no read for a scheduled notification after unsubscribe. The older checks retained large replies, preserved exact overlapping Stop scope and verified public and private trace ordering.

To repeat, use the existing paced fixture with `--ordinary-only` and preload `test/host/stage04-host-spans.mjs` using Node's `--import` from the intended checkout. The preload specifier on Windows can be constructed with `([Uri] (Resolve-Path 'test/host/stage04-host-spans.mjs')).AbsoluteUri`. Pass `baseline var/browser-build --ordinary-only` on the accepted checkout. On the cumulative checkout pass `cumulative var/browser-build <worker> --ordinary-only`, first with `TORI_CADENCE_PROJECTION_ARM=control` and then with `TORI_CADENCE_PROJECTION_ARM=working`. Compare the resulting executable fingerprints and the `executableUnchanged` flags. The control only substitutes the earlier subscription for timing. No production renderer, approval or tool path is replaced.

## Governed browser regression

The guarded cumulative browser fixture completed the ordinary live-shaped chat journey with intercepted responses. It observed field-name refusal before staging, keyboard Prepare, ordered diagnostic details, a separate Settings installation decision, Try save and reload, installed form and approved chat writes, disable/re-enable, exact rollback and the earlier reply in the warm chat after Builder was disabled. Prepare and its explanatory text passed the fixture's contrast checks on desktop and at 390 px. The browser reported its installed entry as `index-h7zBTSvj.js`.

The separate chat-access fixture passed the visible Tools and Skills settings at 390 px and their matching native exposure. Tools-only advertised Builder and Scene Review. Skills-only advertised the native search and load operations. The other agent had neither. The earlier reply remained in the conversation.

Both guarded fixture processes stalled after their Stop marker. I interrupted those test processes after their behavior results were captured. Their disposable roots retained only the guarded Mastra database, shared-memory file and WAL under the Mastra directory, along with the fixture markers. Process-level teardown remains open. The matched ordinary timing arms closed cleanly. These are provider-intercepted engineering tests.
