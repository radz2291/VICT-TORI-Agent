# Pending Thinking revocation on ordinary provider changes

Fixture base 416c6c787f788eb97a0974ecda88f0dcf4bf95bd, Windows Node 24.24.0, exact app package set 4074fb997e39752b1907cd1796f6d8fe513c5e680813605b2b4e72d09ed5c40d. Run node --test test/host/r04-ordinary-thinking-connection-revocation.proof.mts test/host/r04-approved-reasoning.test.ts.

Prior behavior reproduced: the ordinary host retained the full Thinking after rotating the active provider's fictional key while its mocked response was held in flight. The global settings revision and connection revision changed, but the connection ID and default model selection stayed identical.

The updated display fence checks the already-admitted settings revision before sideband registration, includes the durable revision in each authorization snapshot, and rechecks it for live projection and before/after reply settlement. Its owner-scoped query reads one SQLite integer, never any provider secret or payload. A committed Settings change conservatively invalidates a pending display, even on a different connection; this does not cancel already-admitted public chat replies or erase previously authorized reply-bound history. Unauthorized stale display cannot be retained as an ordered trace fallback.

The same-selection fixture passes: prior reply Thinking survives, late display never appears in the saved reply, the in-flight fictional public reply still completes, and the next model request contains no previous diagnostic text. The five existing authority tests also pass. No actual provider calls, sign-in, user files, experimental mode, or Delete permission.
