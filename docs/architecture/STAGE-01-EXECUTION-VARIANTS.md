# Stage 01 implementation note: immutable next-turn choices

Status: implementation proposal under the accepted A1/A2 proof; not an acceptance record. This note does not expand approved provider routes or change the held App Map UX.

## Problem in the pinned install

The native assembly mounts one matching activation per declared profile. Tori admission selects that activation and the native executor matches its provider/model pin. Mastra reads the activation's instructions artifact. Saving an Environment draft does not change an active or future pin today. Do not layer a new model, credentials or instructions behind the existing activation and report the old identity.

## Proposed framework slice

1. Preserve the mounted declaration and exact release occurrence as the parent of a supported, immutable execution variant. A trusted owner configuration revision may choose only eligible provider/connection/model, allowed behavior and a restrictive subset of the release's tools. Client input never supplies a credential reference or executable instruction artifact.
2. Pin the exact connection revision including its protected credential reference, resolved model, selected behavior/tool restriction and immutable instructions artifact in the standard registry-backed activation. Reopening resolves the original bytes; identity reuse with amended instructions is invalid. Secrets and instruction bytes stay out of public binding metadata.
3. Resolve and persist the selection once in VICT admission, with the existing admission fence and standard Mastra executor and stream. Concurrent changes do not mutate a running turn. Disabled, stale, forged or disallowed choices must fail before provider credential access, tool execution or dispatch. Preserve the unchanged one-executor lane and historic receipts.
4. Show the declared parent in supported VICT inspection and the effective variant in the authorized turn receipt. Do not silently revise the mounted declaration or infer unwired UI, workflows or live provider fidelity from the variant.
5. Bind Environment only after the native seam exists. Distinguish a saved draft from the applied revision; applying a draft is an owner action. Report a stale choice with a recovery path. Provider-specific qualification must use approved credentials and truthful two-model receipts; no aliases, hidden replacement engine or pay-as-you-go fallback.

## Proof required before advancing

- Two genuinely different exact model and instruction identities on the same private VICT thread. Operation on a second profile does not substitute for a same-session change.
- Start A, commit B while A is running, then admit B. A's prompt, credential revision, allowed tools and receipt stay bound. Reopen A and B without another dispatch. Fault stale parent release and settings choices and assert zero credential/provider/tool accesses.
- Rotation yields a new permitted variant, not an alias. Test disallowed mode, added tool, revoked connection, stale/tampered parent, swapped artifact bytes and restart.
- Reproduce single-profile compatibility in VICT, then record package digest, Tori clean-consumer proof and real browser evidence separately. Reasoning remains independently gated by display eligibility and approved native events.

## Source anchors for the implementation

- VICT native assembly: packages/application/src/native-application-assembly.ts; public registry: packages/runtime/src/agent-registry.ts.
- Native admission and freeze: packages/control/src/agent-turns.ts; provider and prompt materialization: packages/mastra/src/provider-model.ts and packages/mastra/src/adapter.ts.
- Tori caller: src/host/native-executor.ts, current admission resolver, Environment settings and the accepted Stage 01 spec.

Do not pick a VICT-wide public schema shape until the exact package contracts and compatibility tests show the smallest safe seam.
