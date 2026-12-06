# Tori Stage 00 executable probes

These fixtures test installed public VICT packages from `radz2291/vict-02`, branch `codex/cf03-stage-06`, commit `4bfac02691539cb9f02aef3b7753a1030e99b2cf`. The tests use synthetic credentials and responses. The MCP fixture connects over a child process. The workspace probe runs a fixed Node command in a temporary directory.

## Run from a fresh copy

Extract this archive into its own directory. Start in that directory with Node 24 and npm 11. The commands below use Bash.

```sh
probe_dir="$(pwd)"
git clone --branch codex/cf03-stage-06 https://github.com/radz2291/vict-02.git vict-stage00-source
cd vict-stage00-source
git checkout --detach 4bfac02691539cb9f02aef3b7753a1030e99b2cf
npm ci --ignore-scripts --no-fund --no-audit
npm run build:hosted
mkdir -p "$probe_dir/packs"
npm pack --ignore-scripts --pack-destination "$probe_dir/packs" \
  ./packages/{contracts,control,kernel,mastra,runtime,sdk,store-sqlite,ui}
cd "$probe_dir"
npm ci --ignore-scripts --no-fund --no-audit
MASTRA_TELEMETRY_DISABLED=1 npm test
```

The lockfile and package integrity record identify the tested archive bytes. If regenerating the local archives produces a different integrity value, compare it with the record. Use `npm install --ignore-scripts --no-fund --no-audit` to refresh the local file pins for that new candidate and retain its new integrity record.

The checks use intercepted requests for the native Z.AI Coding Plan and Ollama Cloud routes, provider-specific turn options, two VICT profile pins and validated public events, Controller thread rehydration, a standard skill file, local command execution, stdio MCP, and a fixture voice round trip.

## Optional Tori package-set comparison

Use a disposable Tori checkout at `4e452fd71cf832de11754dbdbbc670e07accbf37`. Build with `npm run build:hosted` and `npm run build` in the pinned CF03 checkout above. Pack each VICT dependency named in Tori's `package.json` into Tori's `packs/` directory. Install the trial with `npm install --ignore-scripts --no-fund --no-audit --package-lock=false`, then run `npm run build` in Tori. The trial uses freshly packed CF03 bytes.

Copy the two files in `conversation/` into that Tori checkout's root and run `node stage00-conversation-check.mjs`. The expected result is that the normal reply renders and the supplied turn attachment is absent.

For the comparison, apply only the four files under `packages/ui-ai-svelte/src/` in [VICT commit `cfa3cb9f`](https://github.com/radz2291/vict-02/commit/cfa3cb9f009b55a551f0dce7c0e5c762a46e7106) to the disposable installed `node_modules/@victframework/ui-ai-svelte` package. Run `node stage00-conversation-check.mjs --with-attachment`. The same fixture should render the reply and the supplied attachment.
