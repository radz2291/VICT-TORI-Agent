# Ordinary Thinking retention regression

Exact parent dd2a495a4427de59e7f269a49ba86777c8ece9cd, Windows Node 24.24.0, active 19-archive app digest 4074fb997e39752b1907cd1796f6d8fe513c5e680813605b2b4e72d09ed5c40d. Run node --test test/host/r04-ordinary-thinking.proof.mts test/host/r04-approved-reasoning.test.ts. No browser window, live network, owner workspace, or real credential.

On parent, the ordinary locally authenticated chat completed the mocked provider turn but returned no saved Thinking. With the correction it retained the exact approved provider display with ordered Thinking/text scoped to the successful reply, restored it after host close/reopen, and kept it absent from the sibling chat, public transcript, next provider request, and raw SQLite plaintext. The second mocked reply was attached independently. The five existing exact route, revocation, cancellation, transient-vs-retained, and owner scope tests passed unchanged.

The ordinary host joins the existing owner-only diagnostic eligibility fence, including encrypted storage, exact provider route/display provenance, scope and revision checks, and settled-reply correspondence. No qualification mode, broad provider display, diagnostic injection, or Delete authorization is enabled. This does not establish live-provider or rendered browser behavior.

## Ordinary local transport regression

Run test/host/r04-ordinary-thinking.proof.mts with Node 24.22.3 and
the installed candidate packages.

The normal authenticated workspace Send delivered 9,202 UTF-16 units / 15,382
UTF-8 bytes unchanged to the intercepted fictional provider. The fixture sent
a 144,031-byte Unicode response across several chunks; the ordinary model
turn completed and both long records were exactly equal after closing and
reopening the host. Reopen alone did not dispatch another request. An
oversized JSON Send was refused with HTTP 413 and no provider dispatch.
This checks app transport and same-process cold host reopen, not a real
provider, observed browser streaming latency, or a new-process restart.
