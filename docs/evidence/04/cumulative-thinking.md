# Thinking parity on Windows

Controlled tests exercised the native Tori Conversation action and same-origin browser transport with fictional responses. The accepted Stages 0–3 reference is `774cb6d450dc18925ce76427e289c49d07be0798`. The comparison starts from the cumulative review spec at `542ced792ac39593d36f01cf40195ba52d1ce8e1` and uses the revised worktree. The exact installed VICT–Mastra source is `1dc0153b383a3c59b0816cebfbd88c9abe04a660`, Mastra Core is `1.88.0-alpha.10`, and the unchanged 19-package set verifies to `sha256:225e26f11d632741ac6f368faa29661f8c46acfb0a560192aa72cb1f7213e895`. [Installed pin receipt](native-builder-skill.md)

## Native GLM Thinking requires a turn without SDK tools

The accepted host gates native display on zero admitted VICT tools. The pinned provider wrapper also rejects opening the display sideband with SDK tools present. In the cumulative app, installed Builder and Scene Review tools can be eligible on an ordinary Tori turn, even when the provider replies without calling them. An assigned native skill also exposes discovery and load tools. The existing qualified display source is Z.AI **Coding Plan** `glm-5.3-flash` at the registered Coding Plan endpoint. Standard Z.AI and other routes require their own display qualification. The adapter's scope and tools guard still apply.

The cumulative host proof sent the same fictional ordinary prompt using the same Tori responder, model and selected release. It switched only the separate Settings assignments between fresh chats. It then closed the isolated host and storage, reopened them with the same test options, and sent a fresh follow-up. Read-only counts used the exact test turn and its stream.

| Effective Settings state | Admitted VICT tools | Tools in the provider request | Actual tool calls | Thinking deltas |
| --- | ---: | ---: | ---: | ---: |
| Tools and Builder skill assigned | 2 | 4 | 0 | 0 |
| Builder skill assigned, tools off | 0 | 2 | 0 | 0 |
| Tools and skill off | 0 | 0 | 0 | 2 |
| Follow-up after reopening the same fixture with both off | 0 | 0 | 0 | 2 |

All four replies completed. The first two had no saved Thinking. The tool-free run retained the two exact fragments on its reply, in the same disclosure before the answer. Cold reopen returned that exact diagnostic and the next turn did not send its text back to the provider.

## ChatGPT summaries and ordered retention

The pinned ChatGPT Plan adapter for `gpt-6.2-sol` used an intercepted Responses stream with four summary parts and eight deltas, including interleaved fragments. It retained one ordered Thinking summary disclosure on the reply. The ordered trace now assembles content by provider segment and retains only completed display segments in each disclosure. Intervening text and tool calls still delimit blocks. After host reopen, the same reply and disclosure were present. The next turn delivered eight new deltas and neither prior summary contents nor opaque provider material appeared in the outbound prompt. This proof uses the guarded owner-local host and the same adapter and trace code as the cumulative app.

## Reproduction and scope

From the installed Windows consumer built with Node 24.22.3, use the matching worker prepared by `scripts/prepare-stage04-windows-worker.ps1`.

```powershell
& $toriReviewNode --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts coding-plan var/browser-build $toriReviewWorker
& $toriReviewNode --disable-warning=ExperimentalWarning test/host/stage04-thinking-parity.proof.mts chatgpt var/browser-build
& $toriReviewNode --disable-warning=ExperimentalWarning test/host/owner-native-thinking-live.proof.mts var/browser-build --provider-fixture
& $toriReviewNode --disable-warning=ExperimentalWarning test/host/owner-thinking-diagnostics.proof.mts var/browser-build
& $toriReviewNode --disable-warning=ExperimentalWarning --test test/host/ordered-turn-trace.test.ts test/host/ordered-thinking-retention.test.ts test/host/reasoning-view.test.ts test/host/reasoning-browser-bridge.test.ts test/host/owner-approved-summary.test.mts
```

Both paired transport commands exited 0. The existing long-stream fixture delivered 48 Thinking updates and 29,952 text units, then completed. A separate Stop retained no diagnostic for its cancelled turn. The scoped cold-storage proof passed version switching, archive/restore, deletion, sibling attribution, unauthorized refusal, and exclusion from next-turn input. The focused suite passed 18 checks. The earlier live results remain evidence for their exact [accepted build](../01/owner-review-ordered-trace.md). These tests cover controlled provider transport and shipped presentation data. Tool-enabled GLM Thinking needs upstream qualification. Fresh live verification, plus browser rendering and timing on the final cumulative release, are separate review checks.
