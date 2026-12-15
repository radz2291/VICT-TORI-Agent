# Stage 04 source handoff

This branch carries the first-party Tori implementation and test-source projection of the paused private Windows candidate `d9cc749ccac1318653d26eb6e5f2349945fe7633`, based on `61768fcb49afe139b66965b5b2a5948a5ce38960`. It includes the positive Windows DPAPI source and the later explicit ChatGPT device identity work. It does **not** imply that the later Windows test ran. See the [blocker report](04-blocker-handoff.md).

The commit on this branch is a source projection, not the original commit or a qualified build. It does not add any bundled package archives. Keep the application lock and receipt; the matching VICT profile and exact dependencies must be reproduced and verified before build or verification. Do not substitute stock registry packages based only on a matching version label. The historical artifacts already reachable from public main were not rewritten.

Stage 04 remains on hold. No live providers, deployments, default-branch changes, or approvals have been made by this handoff. Only resume on the owner's direction.
