# Tori: Three blind UI review passes

**Complete locally on MyTingkap.** UI-only review on a local branch based on Stage 01 handoff 9ee9d37. No changes to the signed-in workspace. The review path uses the actual app rendered against isolated local test data; it does not sign in to any provider.

## Method

Each pass uses a fresh reviewer with no prior conversation. The reviewer's only source is that pass's PNGs. Reviewers do not inspect code, the live browser, implementation notes or previous feedback. The implementation team separately tests interactions. Changes are built and recaptured before inviting the next reviewer.

Coverage: first-use and configured chat, populated chat, model choice, provider catalog and model picker, ChatGPT sign-in entry, named and custom API setup, saved provider list/detail, positive model check, credential replacement/removal, agent instruction draft/save/apply, and compact-width chat and Settings.

## Pass 1: Baseline

The reviewer inspected 23 actual screenshots. Preserve the calm shell, readable transcript, distinct Settings tabs, inline model-check result, charge warning and named confirmation for removal.

| Issue in baseline | Review decision |
| --- | --- |
| The model bar is far from Send and appears to change the default. Response details sit below the composer. | Put the one-message choice in the stock composer footer when supported. Keep transcript details visually tied to the answer, without claiming a model if it is not available in the run projection. |
| First-use setup competes with an ordinary empty greeting and composer. | Make the setup action primary and accessible without discarding the draft. |
| Provider and model lists are clipped in the Add dialog, with two scroll areas. | Use searchable VICT controls, preserve catalog entries, put provider choice first and keep dialog actions reachable. |
| A new user may not know which model to test or whether actions have taken effect. | Keep the inline positive result, choose a reasonable visible test model and keep the charge warning. Distinguish current default from connection management. |
| Instruction save and apply look alike; a toast is the only difference. | Make edit/saved/active states persistent on screen, without saying a draft is active unless it is known to be the applied version. |

## Pass 2: After workflow polish

A different reviewer saw 27 newly rendered screenshots, not the baseline or its findings. The updated build uses the VICT Prompt Input footer and stock VICT Model Selector in the compiled Conversation, not a floating imitation. The browser used a different one-message model and confirmed that the saved default returned after Send. The installed package's plain-Node metadata convenience entry lacks the stock selector descriptor; a narrow pinned compatibility descriptor is digest-checked against the browser registry. The model catalog and execution authority remain unchanged.

The reviewer confirmed clearer instruction states and inline connection feedback. Priorities for the next polish: prevent mobile model-label clipping and desktop menu wrapping, prefer exact provider search results, make API-key and ChatGPT sign-in choices explicit, bring effective default controls above maintenance, and align credential/removal dialog actions. Model IDs remain available unless actual provider metadata establishes that an entry cannot be used for a chat task.

The browser also exercised provider/model search, keyboard menu focus and provider connection testing. The exact package Windows regression passed 99/99 after the first polish, separately from the screenshot critique.
## Pass 3: Independent visual verdict

A third fresh reviewer inspected all 29 screenshots and recommended two targeted fixes before handoff, not a redesign. The composer is now in the right place, and its mobile trigger keeps the model visible while shortening only the end of long labels. The menu itself remained narrow on desktop. Provider search ranking, distinct connection methods and default-first Settings worked visually, but floating catalog panels could cover dialog actions. The reviewer also asked to label the simulated connection check beside its outcome.

Final polish targets that menu width and scope wording, a lower-risk in-flow catalog that never covers the dialog footer, and the preview-only simulation label. Per-answer historical metadata and provider-specific capability filtering must not be invented from a screenshot or a raw model name; keep the existing latest-response disclosure and catalog authority.
## Final browser verification after pass 3

This is a verification capture, not a fourth independent critique. The final snapshot has 31 PNGs under the local project's var/ui-reviews/pass-3-final directory:

- 18 and 29 show the menu inside the standard composer. Desktop width measured 352 px and the open menu fit within a 390 px viewport. The saved default returned after a keyboard/pointer-selected one-message override was sent. Long connection labels in the closed narrow control can be shortened; the model and scope stay visible.
- 04, 06, 30 and 31 show that both searchable lists stay inside the Add dialog without covering Save or Cancel. The first static implementation moved during pointer-down and could select an unintended item. The final anchored dialog was retested with trusted pointer clicks and keyboard navigation. The OpenAI search result ranked first, and an unmatched query showed an empty result state.
- 08–11 show the instructions editor and the unsaved, saved, and active states. 14 and 23 show a clearly labeled simulated connection check, not a live credential check. The replacement dialog could not save a blank key.
- The final Windows production build, native conversation declaration check, and full installed-dependency suite passed (99/99). Actual visual tests used an isolated provider simulator; no live provider login, billing, or signed-in workspace changes occurred.

The original Stage 01 qualification branch remains at 9ee9d37. UI polish was committed separately on codex/tori-ui-polish-three-pass. No dependency change, push, merge or deployment.