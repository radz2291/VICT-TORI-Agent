# Stage 04 owner review · Source-link feedback

## MyTingkap, 13 December 2026 MYT

Review base [`059da43`](https://github.com/radz2291/VICT-TORI-Agent/commit/059da43db824f03f6f1b4bc6bb7a0dfce78c749f), repair [`cc7f0d8`](https://github.com/radz2291/VICT-TORI-Agent/commit/cc7f0d82de398d0181887c9fba7bc78bf6eb6f75). The owner reported a generic save failure with an optional Source link lacking a scheme delimiter. The original response status and cause remain unverified. The owner tab and draft were left alone. The reproducible baseline used an unrelated fictional record and `http.notes.example.invalid`. The real stock Try form preserved the draft, returned HTTP 422 `CONTRACT_REJECTED` without field errors, and displayed “Check your details and try again.” The wording differs from the owner's reported message.

The generated form supplies the existing VICT `fieldErrors` result after the actor, workspace, session, and capability checks. The workspace endpoint projects only feedback for declared fields from the pre-dispatch result. The detached relay forwards that map while the exact trial remains authorized. The stock form focuses Source link and says “Use an https:// link or leave this blank.” A known expired trial shows separate recovery guidance without remounting the form. Other save failures can use the generic recovery message. The worker, broker, generated package, lease length, VICT dependency pins and activation authority are unchanged.

Node 24.22.3, Vite 6.4.3, Chromium 158.0.8127.109 and the pinned [native Windows worker](mytingkap-native-preview.md) ran in a separate disposable checkout. VICT [CF03](https://github.com/radz2291/vict-02/commit/4bfac02691539cb9f02aef3b7753a1030e99b2cf) verified 19 archives against the lock at `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`, including `@victframework/ui-svelte@0.4.0-rc.1`. The browser used the ordinary deterministic chat Build → saved candidate → Preview → Try form journey. It used no live provider and submitted only fictional practice text and inert URLs.

| Check | Observed result |
| --- | --- |
| Malformed and plain HTTP links | Both returned 422 with only the declared Source link error. The stock field focused and marked the error, the input and remaining draft stayed populated, and the detached broker had zero append rows. |
| Correction and blank field | An HTTPS link saved and appeared in the exact detached row. Clearing the optional field saved a second row with the link absent. |
| Expired form | The browser fixture advanced its clock past the trial deadline and verified distinct expiry feedback, preserved draft, no save request and unchanged rows. The server test separately advanced its lease clock, refused the expired token, and opened a new trial. |
| Authority | Server test verified separate chat/actor scope, action and token binding, revoked trial denial and cleanup. Existing native mounted form, owner-decision/rollback and Windows worker checks also passed in their disposable fixtures. |

Run `npm run build` and `node --test test/stage04/builder-review-ui.test.mts test/stage04/interactive-preview.test.mts` with the prepared Windows worker, local Chromium and Playwright bindings. The companion checks are `node --test test/host/stage04-operator-mounted.test.mts test/stage04/windows-worker.test.mjs`. Vite built and the seven distinct checks passed without skips.

## Stage 4 step 2 · History before owner approval

**Open.** In this review build the detached Try resolver supplies only the stock form and write action. Its detached extension omits a history grant. The Builder has no pre-approval history/record-view route. The separate [stock List fixture](generated-history.md) explicitly supplies a scoped history grant and selects its synthetic candidate through the disposable Settings approval flow. It demonstrates stock rendering, grouped practice days and next-experiment details after that fixture selection. Owner review of recent entries, distinct practice days and next-experiment detail before approval remains unmet on the saved candidate. No approval or activation in the owner workspace was performed.

Independent source and authority review of `cc7f0d82de398d0181887c9fba7bc78bf6eb6f75` passed. The separate reviewer checked the fixed declared-field messages, grant and lease rechecks, untouched worker and lock, stock Try versus the approved fixture List, and fixture assertions. The reviewer reran `interactive-preview.test.mts` on native Windows Node 22.13.1 with one pass and zero skips. The browser and native worker evidence above came from the primary run on the pinned Node.
