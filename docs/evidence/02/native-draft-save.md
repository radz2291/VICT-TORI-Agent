# Native Save draft: installed proof

See [approved scope](../../architecture/NATIVE-DRAFT-SAVE.md) and [Foundry authoring proof](native-draft-authoring.md). The opt-in shared app mounts the existing Save button as a stock VICT DocumentHost component; the other Settings controls and old non-shared manifest are unchanged. This uses the public native resource mutation, not a workflow or agent-turn capability.

The authenticated same-origin owner request pins the selected generation and must match the agent in both the path and typed input. VICT resolves the host-owned grant, validates the contract and routes the resource to the adapter. The adapter rechecks the resource, effect, actor, permission and profile scope and uses the existing optimistic revision and SQLite writer. Old direct requests, unauthorized requests, wrong scope, stale generation, invalid values and stale revisions cannot overwrite the draft. Apply is still separate. Nothing reaches a provider.

The selected host returns a content-free acknowledgement containing only action ID, generation, release version and effect. This host does not persist an action-receipt ledger or use a workflow journal; only the domain draft persists. Authenticated installed Trace on the selected host shows Save node invokes action, action writes resource, with matched source and native-binding edge provenance. It is structural proof for one fragment, not a new App Map design or proof that all Settings is declared.

The fixture checks the actual receipt, previous applied revision, denied writes, restart and the unmodified other agent. A unique private canary is absent from inspection, receipt and all workspace files except the existing app-owned settings database. This is not a live provider qualification.

## Reproduce from the exact lock

    node --experimental-strip-types scripts/author-agent-draft.mts --verify
    node node_modules/vite/bin/vite.js build --outDir var/browser-build
    node --experimental-strip-types --test test/host/native-draft-save.test.mts
    node --experimental-strip-types scripts/preview-shared-conversation.ts --synthetic-shared-conversation

In the isolated preview, open Settings > Agents > Tori. Type instructions, select Save draft, and confirm the previous applied version remains. Apply is separate. The one-use local bootstrap URL is private; never use real provider credentials for this proof.
