# Tori local extension packages

The extension resolver is a **read-only intake boundary**, not a VICT runtime, installer, or authority. The trusted Tori host selects a local directory from an allowlisted package source, obtains the exact installed kit and implementation catalog, and calls `loadExtensionPackage` and `resolveExtensionCandidate` from `index.ts`. Never accept a package directory, registry or kit identity from chat/browser request content. Treat intake directories as immutable snapshots during loading; extension manifests and source are untrusted data. No code is loaded from these directories.

## Package format

Use `extension.yaml` at the root and separate native VICT YAML module files. Match `vict` and `renderer` to the target Tori checkout’s locked application and UI renderer versions. The example uses the [active R0 pins](../../vendor/r0/manifest.json):

```yaml
format: tori.extension@1
id: tori.daily-brief
version: 1.0.0
requires:
  extensionApi: "^1.0"
  vict: "0.4.0-r0.alpha.3ab4301a"
  renderer: "0.4.0-r0.alpha.3ab4301a"
  extensions: {}
configSchema: config.schema.json
modules: [declaration/daily.yaml]
contributions:
  - id: tori.daily-brief.run
    kind: capability
    revision: "1"
    contract: tori.daily-brief.input-output@1
    implementation: tori.daily-brief.native@1
    effect: read
    scope: workspace
    module: declaration/daily.yaml
grants: [workspace.activity.read:tori.daily-brief]
secretSlots: []
```

This is illustrative registration data, not a runnable VICT action. The trusted catalog supplies the exact contribution ID, revision, kind, contract, implementation, effect and scope, plus extension owner and implementation SHA-256. A package cannot choose its binding by supplying an implementation path. The contract reference resolves the exact input/output revision; VICT remains responsible for validating declared actions, grants, schemas and actual effects. Reconcile the compiled contribution set with the registered bindings before preview. Manifest grants are *requests*, not earned permissions.

Dependencies accept a required constraint string or `{version: "<constraint>", optional: true}`. Supported constraints are exact SemVer (including an exact prerelease or build) and stable caret forms such as `^1.0`. Unsupported syntax is explicitly rejected. Put a contribution conditional on an optional dependency in its own native module and list `whenDependency: <id>`. If that dependency is missing or incompatible, the candidate omits that file and contribution and returns a diagnostic. Required dependencies and any resolved cycle hold the candidate. Removal uses normal resolution of the remaining set; it cannot bypass dependents.

Optional `configSchema` is a local JSON file using the launch subset of JSON Schema. The root uses `type: "object"`, `additionalProperties: false`, `properties`, and optional `required`. Properties accept string, boolean, finite safe numeric fields, enum, descriptive text, defaults, and `workspaceConfigurable: true` where appropriate. Validation order is defaults → installation → allowed workspace overrides. No remote schema resolution or executable constraints. Config is nonsecret; bind declared secret slots independently in the trusted host, not through this API. Optional `dataSchema: {id, revision, change: additive}` records intended evolution only; it does not run migrations.

## Identity and Foundry integration

1. A package hash pins the exact bytes of the manifest, schema and referenced modules, sorted by path. The loader returns immutable UTF-8 module text. Files use portable lowercase paths. Links/traversal, duplicate keys/IDs, version rebinding, aliases/tags, unregistered effects and read limits are refused rather than silently edited. Unreferenced files are not loaded or part of the package digest.
2. `resolveExtensionCandidate` takes the selected package snapshots and **nonsecret** inputs, the exact installed kit, a trusted registry and the expected native release/occurrence. Pass release version history from the host as `knownVersions` to enforce immutable released versions even after removal; `previousLock` checks the currently retained lock as well. Use resolved modules in returned dependency order; within each package, retain the authored module order; namespace their paths by extension ID when materializing the combined candidate. The lock uses canonical JSON with resolved edges, exact bytes/bindings, config hashes and requested access metadata; no local paths or config values. `config` in the returned result is transient host-only data, not a UI or model payload.
3. Compile via the installed public VICT composite compiler and verify its checked source against the snapshot. `bindCompiledExtensionCandidate` binds the compiled application and release versions, lock and expected native occurrence into an approval target digest. It is never a release selection or approval. The trusted host still checks actual selection and grants at commit and dispatch, stages migrations separately, and must not infer authority from a digest.
4. Per-file 2 MiB and per-package 32 MiB defaults are intake resource-exhaustion protections, not app/execution limits. A trusted host may configure these caps in `loadExtensionPackage`. Over-limit data gets a named refusal and no partial snapshot; successful reads keep exact bytes. No restriction is added to conversation content or job runs.

Install and verify the active kit before running focused tests:

```sh
npm ci --ignore-scripts
npm run verify:r0-packages
node --disable-warning=ExperimentalWarning --test test/extensions/resolver.test.ts extensions/daily-brief/test/daily-brief.test.ts
```
