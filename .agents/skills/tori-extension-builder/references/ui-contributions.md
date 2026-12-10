# UI contributions in the Stage 3 candidate

Check the current [stage verdict](../../../../STATE.md) before claiming support. The isolated development launchers do not activate extensions in the owner's existing Tori workspace.

## Standalone workspace surface

1. Declare `kind: route` and `kind: ui` entries with IDs namespaced under the package and exact document revisions, plus the native VICT screen/module. Author the document against the installed catalog. Register its module, ID and revision in the package's trusted `WorkspaceExtensionRuntime.documents`, and the matching route and handler in `surfaces`. Refer to the [public package contract](../../../../src/extensions/ui-contract.ts) and [minimal second fixture](../../../../test/fixtures/ui-extension/extension.yaml).
2. Plug the trusted definition into approved application composition. Use the generic shell and Settings → Extensions; do not add package-specific cases to Tori core. A simple read-only VICT document needs no specialist browser hook. If a nontrivial workspace needs a package UI adapter, put that adapter in the package and register it explicitly through [application composition](../../../../extensions/browser-registry.ts), not a conditional route in the shell.
3. Use the captured `ExtensionActivation` for all scopes (exact package, release, selection occurrence and durable enablement epoch). The generic transport and scoped runtime must reject old activations. Retain the originating epoch in pending durable work, re-check just before committing, and refuse revive-on-reenable, including after a restart. Keep saved work distinct from unsaved text. Preserve the user's composer draft and meaningful focus when the active surface is disabled.

## Contribution from an agent turn

1. Declare a narrow typed offer action with schema metadata and an explicit model route, and a separate native owner answer action. The model may request a configured offer, but must not provide a renderer identifier, component code, markup, an account credential or authority to answer.
2. [Scene Review's package-owned card](../../../../extensions/scene-review/declaration/scene-review-card.yaml) declares the stock VICT radio group and button, plus the approved scope of both actions. The [registered adapter](../../../../extensions/scene-review/server/chat-card.ts) validates exact typed data and calls through the governed VICT action. The ordinary transcript mounts the selected plan; the owner answer is bound to the originating conversation and can settle once. Leave earlier reply text readable after disabling interactive UI.
3. Test the same user message with the feature on and off, and a fresh new turn after re-enable. Deliberately hold a native tool result across off→on and check that the old card or command cannot appear. Do not let deterministic proof substitute for live-provider qualification. For Stage 3 use only a separately approved isolated live connection and fictional data.

After `npm ci && npm run build`, run the applicable linkable proofs in [Gate 3 evidence](../../../../docs/evidence/03/gate3-candidate.md). Re-run the previous stage regressions, record versions and archive digests, and request independent product and Foundry review. Do not record bootstrap URLs or raw provider data.
