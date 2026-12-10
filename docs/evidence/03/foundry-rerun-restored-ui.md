# TORIS3-006 rerun · restored UI and whole-app Foundry audit

**Verdict: Stage 3 passed; whole-app verification passed for the installed paths listed below. Full App Map coverage is not certified.**

Exact reviewed runtime: `b2833bdbb1e355d23ec04e2cdeff95259229c3af`, tree `57cbf71a452930fa6201844cfde7908fffc79ce1`. Node 24.22.3 with the pinned VICT Foundry source and 19 installed archive checks; package set digest `sha256:cc6fa2e07cd9a608fd0501a4c5e7f49b207aeb4b6f3594eaa9468d2e6187bd4d`. Reviewers worked from independent, disposable Linux installs. No production data, keys, deployment, main merge, or new live model request.

## Stage 3 independent reviewer

- Fresh pinned `npm ci` and build; **20/20 scoped host checks**.
- **Five Chromium walkthroughs**: `test_chat_card.py`, `test_restart.py`, `test_scene_toggle_draft.py`, `test_second_extension.py`, `test_brief_and_stop.py`. Answered and unanswered committed cards hide on Disable and return to original turns on Enable or reload, without a second message or a new effect. Old actions and a held uncommitted offer are refused. The note and same session survive restart; brief revisions preserve history and refuse stale saves; Stop reaches the deterministic provider adapter. Transcript and composer did not overlap at 763×678, 390×680 and 1200×800.
- Separately verified on **MyTingkap**: exact built candidate, original selected “Widen the composition” disappears on Disable and returns in the original response on Enable, with no second chat message. Prior owner review tab was left intact. This was the isolated simulated provider; prior live GLM proof is separate.

## Whole-app Foundry reviewer

- Clean installed package check and build; six composite assertions, native Conversation declaration verification, and seven focused integration checks passed. Covered the installed native Conversation Send path through VICT–Mastra, native inspector, Stage 2 guarded transition, and Daily Brief and Scheduled Job Check manual/chat/scheduled and cold-restart behavior. Stage 3 UI lifecycle and scope were checked separately above.
- With Daily Brief, Scheduled Job Check, and Scene Review selected together (occurrence 3), `app.inspect()` reported matched source and assembly and current installed state. It agreed with authenticated Conversation app version and the Scene Review surface’s selected release. App version `v1_139192dc62b927f73a4738e877cb20039771b498f530883149cbf215e870ad12`; release `v1_d8340777037227d970ca3eb205f2670eac3137e58f5d7b706c52fdf3fc863127`; structure `sha256:572fbf43c6fe8f58f1b56731aa76c735261f26f56499e3fef13013ce52d986b1`.
- The graph returned 19 actions, 5 screens, 4 routes, 4 documents, 8 workflows, 2 agent entities and 2 trigger edges. The graph's own coverage marks routes/actions/resources declared, UI/contracts/capabilities/workflows partial, agents/triggers without source backing despite listed entities, and the action-host boundary opaque. The complete Tori shell, Settings/Activity presentation, extension authorization and restoration internals are not fully described. Those limits are not bypassed, and UI or host tests are not represented as App Map proof. No complete provider/model, Windows, or product deployment qualification is claimed.
