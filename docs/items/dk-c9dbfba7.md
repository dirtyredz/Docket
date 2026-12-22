---
id: dk-c9dbfba7
type: bug
created: 2026-12-21
status: done
since: 2026-12-22
area:
priority: P1
rank: zy
parent:
fixes: []
blocked_by: []
relates: []
---
# dk set --body-file accepts an empty/whitespace body and wipes the item

2026-12-21 CBC: '(echo; cat missing-file) | dk set dk-1f1918cb --body-file - --expect <rev>' got only a blank line on stdin (cat failed), and dk set replaced the whole body with it. Body restored from git. Fix: reject an empty or whitespace-only body (exit non-zero with a clear message) unless an explicit --allow-empty-body is given; add a test.
