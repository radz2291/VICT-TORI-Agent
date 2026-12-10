# TORIS4-009 · One-shot proposal permit preflight

**Preflight PASS; live qualification HELD.** This branch adds a launcher-side
primitive and a bridge test. No provider, credential, owner data, approval
grant, registration, deployment, or actual candidate transition was tested here.
Nothing imports the primitive into the app. The new tests are not a substitute
for TORIS4-006 and the installed real-model walkthrough.

Base: `f8b27db6a6c04bf6e477b996a974a5066d7d4100`, pinned VICT/Mastra archives
unchanged, Node 24.22.3. Builder's reported candidate action is
`tori.builder.prepare@1`, with graph capability `tori.builder.prepare.effect@1`
and input contract `tori.builder.prepare.input@1` (006 checkpoint `5537a01`).
The integrated package, exact recipe and broker digest must still be verified.

## Safe wiring only after that verification

1. Keep the existing loopback-only isolated development GLM route. Default and
   ChatGPT-plan text-only paths are unchanged. The trusted operator selects
   exactly `mastra-api:zai-coding-plan` / `zai-coding-plan` / `glm-5.3-flash`
   on the isolated app via its existing provider setup; do not source, export,
   paste, log or read a credential from another workspace or through the worker.
2. Build the disposable host from the exact combined source tree. An authenticated
   owner authorization must cover this Stage 4 provider test and one exact
   fictional, preview-only proposal, not a standing policy or activation grant.
   Pin the actual installed package, worker program/mapped input and typed
   request digest, workspace/owner/session, release occurrence, extension epoch,
   settings/model identity, and a short owner-authorized expiry. Only trusted
   in-process launcher code can construct a permit; never accept approval,
   actor, scope, provider or arguments from an untrusted bootstrap/HTTP field.
   Keep its spent/leased consent ledger launcher-owned, outside worker/candidate
   access; a fresh database must not be used to rearm the same consent.
3. Inject its exact native `quietWriteApprovals` into the **one** proposed
   executor only, not a global bridge. Only that capability may be admitted;
   native VICT also rejects unresolved/unmatched capabilities in its full
   envelope. Existing 011 approval is unchanged unless this separately
   verified qualification-only authority is present. Never create a fake
   VICT approval/approver or claim a quiet-write row is an individual approval.
4. Use actual VICT store records and bridge context, not model data, to claim
   the permit once under the native running invocation fence. Recheck durable
   release/grant/cancel state after every asynchronous boundary. Immediately
   before the worker broker's synchronous transaction, freeze/check the local
   selection, scope and AbortSignal, and bind the actual native graph run ID,
   logical idempotency key, worker program and mapped input, and
   `candidate.prepare` destination. Consume no second logical invocation.
   A release/epoch change, revoke, stop, close, expiry or lost grant leaves
   no further write authority. Multi-process fence behavior is not claimed.
5. Successful tool output must correspond to an actual staged candidate and
   durable broker receipt, not assistant text. Check state before/after and
   record the same native turn, tool invocation, unchanged VICT workflow receipt,
   candidate ID/revision and scope. Keep the serving release, selection,
   installed package list, settings and practice-log data unchanged. Candidate
   registration, install, selection, activation, rollback, other record writes
   and secrets are outside this approval. No second live attempt, fallback route
   or alternative actual tool if the one-shot authorization is already spent.

The named VICT policy identity identifies framework semantics, not the owner's
permission. Carry the redacted consent/permit digest separately and link it to
the real native invocation evidence. Native ordinary per-invocation approval is
a separate alternative requiring a genuinely distinct authenticated actor plus
reviewable actual typed input, not 011's offline fixture approver.

## Offline result

```sh
node --disable-warning=ExperimentalWarning --test test/stage04/live-proposal-permit.test.mts
```

**3/3 passed**. Tests cover mismatched recipe, version, workspace, route,
selection/epoch, run, idempotency and worker bindings; duplicate/rearmed claim;
revocation, Stop and expiry; and real installed VICT tool bridge and control
records for one quiet write disposition and no second effect. The bridge
exercise uses a synthetic tool context (no model) and checks the synchronous
proposal authority; it does not claim actual persisted candidate bytes. Future
end-to-end evidence must separately prove stock chat → live provider → native
candidate workflow → validated staged Film Practice Log readback.
