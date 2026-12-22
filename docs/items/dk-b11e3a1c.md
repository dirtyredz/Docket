---
id: dk-b11e3a1c
type: bug
created: 2026-12-22
status: todo
since: 2026-12-22
area:
priority: P3
rank: zzzt
parent:
fixes: []
blocked_by: []
relates: []
---
# A held temp file leaves a .tmp hard link behind after a successful create

src/storage/atomic-write.mjs: if another process holds the temp source exclusively, the create-only hard link succeeds but the temp cleanup fails silently, leaving a .tmp file beside the item. Seen by the validator 2026-12-22 on both dad0212 and 04f38bf. No data loss.
