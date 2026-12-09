# Tori: Three blind UI review passes

**In progress.** UI-only review on a local branch based on Stage 01 handoff 9ee9d37. No changes to the signed-in workspace. The review path uses the actual app rendered against isolated local test data; it does not sign in to any provider.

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