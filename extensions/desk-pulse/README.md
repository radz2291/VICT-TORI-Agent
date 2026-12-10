# Desk Pulse · disposable cold trial B

Settings → Extensions → Desk Pulse → Review enable → Approve enable → Run now.
Activity should show the completed fictional desk check. Disable hides Run now,
and the same authenticated command must be denied. After restart, disabled
state and the original Activity row should remain; enabling must not replay it.

| Journey | Control and declaration | Authority and result |
|---|---|---|
| Run now | Existing Settings VICT button → typed run intent → desk-pulse.run → one native workflow node | Selected occurrence and enablement checked by the host; VICT receipt drives durable Activity |
| Disable | Existing Settings control → typed disable intent | Durable policy denies new runs and retains existing Activity |

No desk data, secrets, network, provider or schedule. Tori base 3e126b25;
Foundry CF03 4bfac026 plus installed Stage 02 overlays in vendor/stage02.
The stock Settings implementation incorrectly used scheduleLabel to gate every
Run now button. A generic trusted manualRun field decouples these controls.
No arbitrary ZIP installation or code execution: known local package bytes
are read as declarations, and implementations must be registered by the host.
