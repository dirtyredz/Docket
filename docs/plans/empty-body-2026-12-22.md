# dk-c9dbfba7: an empty body must not wipe an item (light)

Owner asks: "Knock out these issues as you see fit as long as you can test without me." (the Docket wipe bug was on the list)

Plan: refuse an empty or whitespace-only body before any write unless `--allow-empty-body` is given, in core
(so library callers are covered). Area: `src/core/items/`, `src/cli/`. Acceptance: every path that sets a body
from caller input refuses, the item file stays byte-identical, exit non-zero, the flag keeps the old behaviour,
`add` with no body argument is unchanged. Out of scope: other tickets. Fast gate: lint, format, core/cli/format tests.

## Validation

- Metric: number of body-setting paths (`set --body-file` from a file and from stdin, `add --body`, `add --body-file`,
  `add --batch` with a blank body, library `replaceBody`) that accept empty or whitespace-only input and write.
- Method: independent probe script in temporary stores only, run against each SHA's own source. Never a real docs/items.
- Target: 0 at the candidate; with `--allow-empty-body` the write still works; `add` without a body still works.
- Baseline: measured on 75748e8 (pre-change).
