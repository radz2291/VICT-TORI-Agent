# TORIS4-009 · Owner Settings handoff for isolated GLM

**Cold-start preflight PASS; live GLM HELD.** Built and rerun against the integrated Builder browser handoff base `53700b9` (first verified on `f546033`). The launcher adds no
browser endpoint, provider implementation, credential input flag, synthetic
model, synthetic approver, release operator, activation or installer capability.

`scripts/preview-stage04-live-glm.mts` creates a new disposable Linux directory
and transient vault key; checks the exact 19 archive set and a real isolated
typed worker execution; and serves the existing Tori owner Settings on
loopback. It does not seed a connection. Only the installed **Builder**
extension can be selected in this host, through ordinary authenticated
Settings and its existing native release approval. This is not approval
to install its generated candidate. The candidate is never an available
extension in this launcher; no Stage 4 activation port is supplied.

The one-time bootstrap URL stays in the returned in-process server object for
an approved owner browser handoff, not standard output or evidence. The owner
enters a development credential directly into **Environment → Connections**
on this same isolated instance, chooses Z.AI Coding Plan / GLM 5.3 Flash,
enables it, and selects it. There is no secret-file option and no connection
probe button operation on this launcher: the ordinary local Add, Enable,
and Select APIs do not make a model request. Configured connection metadata
is shown as Booleans, not credentials or credential references. The CLI is check-only: the live mode is an exported in-process launcher,
not a shell flag that prints its browser bearer. A managed browser takeover
must receive the local URL directly from an authorized host wrapper. That
managed handoff has not been verified; if unavailable, stop.

The trusted launcher operator passes the same dedicated, launcher-owned
persistent one-shot consent ledger across launches. It is not a credential
store and does not travel with the disposable app; never use a fresh ledger
to rearm the same consent. The default cold/preflight path cannot arm at all.
The operator calls in-process `arm` after the scoped owner
handoff and existing approval, with an opaque consent reference and expiry.
It uses scoped Tori reads to bind the exact installed Builder release, selected
package closure, owner/session/thread, Settings revision, enabled connection,
and empty chat. The final three activation facts are read and frozen from the
private native executor, not from browser/model input. The supplied ordinary
chat prompt has one exact fictional typed brief and permits one proposal
only. Protected local bridge and worker-broker fences remain authoritative.
Closing revokes the lease, stops the host and disposes the temporary directory.
No automatic model send is implemented.

```sh
npm ci
npm run build
node --disable-warning=ExperimentalWarning scripts/preview-stage04-live-glm.mts --check-offline var/browser-build
```

The offline check validates the real Linux worker setup; rejects an
unauthenticated Settings read and a non-Builder selection; exposes only the
pinned GLM Settings route; exercises exact native Settings approval of the
disposable Builder itself and its installed action/effect source match; observes zero provider connections; and checks
ordinary Send returns HTTP 409 with no active run. Arming an unconfigured
instance is refused. No owner credential, authenticated provider request or
actual live staged result was observed. A reached 401 on the renewed Linux
runner proved official-provider reachability only.
