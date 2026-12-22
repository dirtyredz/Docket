# Write safety (0.11.2): dk-885cf1c1, dk-0e80766f, dk-41361faf

Owner asks: "Knock out these issues as you see fit as long as you can test without me." (Docket data-loss/corruption bugs)

## Plan

- dk-885cf1c1: give the rename (and create-only link) a longer, bounded, capped-backoff budget (a few
  seconds). On final failure the original is untouched, no temp file remains, and the CLI exits non-zero
  naming the file and saying nothing was written to it. Check the lock stale age against the budget.
- dk-0e80766f: only a missing claims file reads as empty; transient errors are retried, anything else fails
  loudly with nothing written. Read-only callers stay tolerant. Check the other state stores.
- dk-41361faf: `dk link --parent` with an empty or blank value is refused; `--clear-parent` clears.
- Out of scope: refactors, features, format changes, other tickets (including `--area ""`).

## Validation

- Metric: number of the three failure cases that reproduce (a: a write fails when the destination is held
  open for 1-2 s; b: a claim or release while the claims file cannot be read or parsed drops existing claims
  or bindings; c: `dk link <id> --parent ""` erases the parent).
- Method: an independent probe, in temporary stores only, run against each SHA.
- Target: 0.
- Baseline: measured by the validator on dad0212.
