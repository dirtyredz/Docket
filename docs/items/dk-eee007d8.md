---
id: dk-eee007d8
type: bug
created: 2026-12-22
status: todo
since: 2026-12-22
area:
priority: P2
rank: zzzzzzzy
parent:
fixes: []
blocked_by: []
relates: []
---
# gate install can overwrite a foreign pre-push hook after a transient read error

src/integration/gate/install.mjs treats any hook read error as 'no hook', so a transient error could let install overwrite a foreign pre-push hook. Found by code reading 2026-12-22; not reproduced.
