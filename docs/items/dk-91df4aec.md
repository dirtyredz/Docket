---
id: dk-91df4aec
type: bug
created: 2026-12-23
status: todo
since: 2026-12-23
area:
priority: P3
rank: zzzw
parent:
fixes: []
blocked_by: []
relates: []
---
# setItem releases the work lock before removing the claim, so a concurrent dk claim can lose its claim (completion and verify)


setItem (src/core/items/complete.mjs) writes the item under the work lock, releases that lock, then removes the claim with force.
A concurrent `dk claim` on the same item in that window sets it wip and records a claim, which the delayed cleanup then removes.
Applies to completion (done, dropped) and to moving to verify.

Found by reading the code; not reproduced.
