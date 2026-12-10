# Stage 03 revision: hide and restore extension UI

The extension toggle changes availability, not transcript data. The generic Tori projection authorizes visibility against the current enabled extension and registered contribution identity. It reconstructs committed cards from the original typed payload and turn. It does not load an old document or attach an answer action to a historical card. Only a current, valid binding can execute an action.

Verified on the Stage 03 owner-repair base 20e62c4 using Node 24.22.3 and standalone Chromium. The installed app showed the same answered card, in the original reply, after disable and re-enable without prompting again. The old action stayed rejected. A second in-flight offer across the toggle never appeared; a new turn produced an ordinary interactive card. A previously committed unanswered card returned inactive; both hide and restore survived browser reload. The shared host tests used two independent extension IDs, proved a wrong session cannot read the record, and reopened the SQLite store under a compatible new contribution revision, preserving original wording. An unsupported replacement ID did not render the old record. No provider key or production data used. The earlier live GLM qualification covers original card generation, not this deterministic lifecycle recheck.

Reproduce:
`npm ci && npm run build`
`node --disable-warning=ExperimentalWarning --test test/host/chat-extension-cards.test.mts test/host/chat-extension-tool-epoch.test.mts test/host/stage03-second-ui-extension.test.mts`
`python test/browser/stage03-host/test_chat_card.py --assets var/browser-build --chromium <chromium>`
