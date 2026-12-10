# Q03 same-chat agent handoff — bounded review candidate

Status: opt-in local candidate. This does not reopen Stage 01, advance unrelated stages, migrate an existing account, or activate anything.

## Install and reproduce

- Tori base: `8d4413c`. Native VICT/Mastra source base: `17312d0384ee05de97fa618b1791915b62ca2a3c`.
- Replacement Mastra adapter source: `e0b8c0e48fe1dbb0d551e162a90a29cc3d5d7011`; archive in the local pack directory named in the checked lock.
- Archive SHA-512: `7e8409713cecc82d20c508f60582e4d16c69248a32655e3f68a35131869dc624276484e74e850791034ed53831fca5d80dac0bbf0e06e6e087fbb92ec540e09d`. All other app dependency pins carry forward.
- Node 24.22.3 and npm 11.19.1. Build with `node node_modules/vite/bin/vite.js build`. Run the canonical declaration check and `node --experimental-strip-types --test test/host/same-chat-agent-handoff.test.mts`.
- Start a fresh no-network browser review with `node --experimental-strip-types scripts/preview-shared-conversation.ts --synthetic-shared-conversation`. Use its one-use local bootstrap only in the intended browser, never in a message, commit or report.

## What was observed

- Exact adapter archive in the local Tori consumer passed the package-backed native input and output boundary. Native Mastra sent the authorized earlier assistant text to Reviewer, excluded an unmarked private-row canary and Tori's system instructions, exported actor-scoped turn/profile/activation identities, and rejected opt-in with implicit history enabled. Ordinary exports do not include these identities.
- Tori ties each displayed shared reply to one native receipt: verify the actual actor/thread, settled status and exact admitted activation/profile versions, then render the agent from the participant attached to that exact activation. No inferred legacy reply label. Agents get a host-validated user/assistant text projection only; private memory/recall is not enabled in this slice. Provider calls remain in VICT/Mastra.
- The installed app test took Tori → Reviewer → Tori on one stable conversation ID. It observed the previous answer in the real Reviewer model input, separate applied instructions, rejection of a stale or unknown responder, no send just for changing responder, and restart-safe history and selection. A dedicated workspace mode prevents silently importing old un-attributed history.
- An isolated browser at 1440×1000 rendered the actual compiled app. It kept the unsent message when switching to Reviewer, showed the three replies in the same conversation, used the earlier answer in the simulated Reviewer response, and saved/applied Reviewer instructions without touching Tori's. Local (untracked) screenshots are `var/handoff-browser-IqKEDu`. The personal in-app browser was not used. No live provider, new credential, or account state was exercised.

## Boundaries and follow-up

- New isolated shared workspaces are deliberate. The original local and signed-in workspaces still use their prior build and data. Migration needs a separately reviewed source-backed history/attribution plan; do not manufacture old authorship or copy the old global override into every profile. Private working memory, delegated tools, group exchange, real external provider proof and production approval are not part of this bounded candidate.
- The stage still needs its independent review. Treat the executable run receipts and raw compiled screenshots as concrete evidence, not a claim that the inspection surface already models every app-local handoff control. No upstream publication, GitHub push, merge or production activation was done.

## Integrated UI revision

The same opt-in app now carries the unified provider chooser (local cherry-pick of `8c41f35`), same-chat agent switching and per-agent instructions, and a saved model per conversation. The installed model-scope test picks model 2, runs Tori/Reviewer/Tori, checks the exact provider model input, opens another chat to verify the default is unchanged, then reopens the host and verifies the first conversation's model is retained. Removing that model leaves the stored choice visible as unavailable and blocks Send; explicitly following the workspace default recovers without changing it. New chats start with Tori and follow workspace default. Preferences use the existing per-session model slot and the mounted VICT admission/provider route.

Synthetic preview replies vary by prompt, chosen model and authorized history; the transcript explicitly labels the preview. The chooser shows both account and API paths. Account authorization is disabled in the synthetic host and guarded by matching UI guidance; the ordinary unmodified provider UI and exact sign-in driver still run in the actual application lane. No real provider was contacted. The API catalog is populated with ordinary route metadata but resolves only simulated models in the preview.

The exact candidate lock passed `npm ci --offline --ignore-scripts` (426 installed packages, existing peer warning). The integrated browser proof passed. The seven local captures are in `var/handoff-integrated-browser-uTngzK`; 02 shows three visually verified stock transcript labels (Tori, Reviewer, Tori), 05 shows the unified chooser, 06 and 07 show the account/API paths, and 03 and 04 prove instruction scope. The browser also asserted per-chat model persistence on reload and isolation from a new conversation. Rerun the local checkout if independently verifying.
