# Gotchas moved or shortened (2026-12, dk-590e1ad9)

Verbatim text taken from `docs/GOTCHAS.md` to keep it under its 12 KB cap.

## Settled (no longer in GOTCHAS.md)

Why: the prototype is quarantined, only `test:bootstrap` runs it and its own header lists the gaps; old index
caches are discarded and rebuilt by the code, with nothing to do.

- **The prototype rejects a BOM only by accident** (the BOM breaks its line-1 fence match); its header
  gaps list is otherwise accurate: no warnings, no real-date or `fixes`-target checks, whole-file
  tab and trailing-space ban.
- **Index v2 rebuilds on first run.** Older caches are discarded and rebuilt; nothing to migrate.

## Shortened or merged (the trap is still in GOTCHAS.md)

- **External-editor race.** Docket locks only cooperating Docket writers. An editor (or an agent
  writing the file directly) can save between the revision check and the rename; that write is lost or
  overwrites. Whole-file canonical rewrite is accepted because items are small and body bytes are kept.
- **Rank edge cases.** Generated ranks use a dense subset of `[a-z]+`. A hand-written legal rank can
  leave no representable gap between neighbours; `docket` returns a clear error instead of rewriting a
  whole priority band. Duplicate ranks within a priority are warnings, not errors. Order is
  priority, bytewise rank, then ID.
- **Claims are invisible across machines and cloud agents.** `docket-claims.json` lives in the git
  common dir: it covers linked worktrees of one clone only. Independent clones and remote agents do not
  see each other. Claims are advisory; durable state is `status: wip` + `since` on the branch.
- **Adjacent-line edits conflict in git.** Frontmatter is one key per line, so two agents touching
  neighbouring keys (`since`/`area`, `area`/`priority`, `priority`/`rank`) on the same item conflict;
  so do concurrent appends to `fixes`, `blocked_by`, `relates`. No field order removes every adjacent
  pair (see `research/MERGE-TEST-RESULTS.md`). There is no merge driver; conflicts are logged first.
- **Hand-written IDs and ranks collide.** Only `add` assigns them; the M0 seed items are the single
  bootstrap exception.
- **Dual ID prefixes forever.** `dk-` and `bl-` are both valid and immutable; code must never
  special-case one or treat `bl-` as an alias.
- **Lock breaking must verify.** A check-then-delete of a "stale" lock deleted a lock re-taken in
  between (lost claims under parallel load). Break by rename-then-verify only (ADR-12).
- **Prettier must never touch `docs/items/`.** The style Stop hook formats changed files at turn end;
  `.prettierignore` excludes `docs/items/`, `tests/fixtures/` and the recovered prototype.
- **Claude's PreToolUse push guard matches any `git push` text**, even a push to a disposable bare
  remote in a temp dir, while this repo has a pending structure review. Gate proofs with real pushes
  therefore live in `tests/integration` and `tests/packaging` (spawned by node), not ad-hoc shells.
- **`init` leaves an empty `docs/items/`.** Git does not track empty directories; the folder appears in the
  repo with the first `dk add`. Re-running `init` is safe: the managed snippet is found by its markers (ADR-28).
- **Prettier rewrites item files.** Prettier on markdown (e.g. lint-staged) adds a blank line after the frontmatter
  on every commit; `dk check` still passes but the bytes churn. `init` (0.4.4+) adds `docs/items/` to
  `.prettierignore` when it detects Prettier; older Docket repos need `docket init` re-run.
- **Legacy `bl-` IDs are valid, not special.** A repo moved in from an older backlog may keep `bl-<8hex>` IDs
  verbatim, but the move-in playbook mints fresh `dk-` IDs with `dk add`.
- **Batch add is validate-all, then write-each.** `add --batch` plans every entry before writing, so bad input
  writes nothing; the files themselves are still separate atomic writes (a crash mid-write could leave some).
  `--body-file -` and `--batch -` read stdin: do not use both in one call.
- **Batch dates are batch-only.** `created`/`since` in a batch entry must be real, not future, `since >= created`
  (one alone fills both). Single `add` has no date flags and `set status` stamps today, so a historical
  date can only come from a move-in batch.
- **`gate install` / `--dry-run` wording.** Dry runs write nothing, including git config; changed steps read
  "would be created/updated" (verified: `git config --get docket.gateLauncher` is empty after a dry run).
  In `--json`, read `hook.change`; `hook.state` (installed/current/...) is a deprecated alias.
- **Document overrides are metadata only.** `repo add --doc NAME=rel.md` is stored and validated, shown by `repo list`; Docket renders nothing from it and promises no precedence.
- **The external-editor race applies to CLI content saves too** (`set --body-file`, `note`). The revision check narrows it, does not close it.
- **Reserved Notes lines.** Outside fenced code, a column-zero `## Notes` line starts the Notes section, a body line
  shaped like a note header (`### <ref> · open|resolved · owner|agent`) is an error, and inside Notes any `#`/`##`
  heading is. Fence or escape literal examples.
- **Settling a note is two writes.** Save the facts (`set --body-file --expect`), then resolve with the returned
  revision. An interrupted run leaves the note open; resolve copies nothing into the body.
- **Customised snippets are not upgraded.** A `## Work items (Docket)` section or a marked block that was edited (any
  version), a marker version this build does not know, or duplicate or incomplete
  markers, reads "needs manual review" and is left alone; `--no-agent-snippet` skips both files. Bumping `SNIPPET_VERSION` means adding the outgoing block to `PRIOR_BLOCKS`, or old blocks stop upgrading.
- **Adopting repos: a pre-existing `## Notes` section becomes Notes.** Prose there fails check group 10. Look for it
  (`dk check`) before upgrading, and rename or fence it.
- **Core revisions are optional; a UI's must not be.** `expect` and `expectRevisions` may be omitted (the CLI
  relies on that) and then nothing is checked. A library consumer that edits on the owner's behalf must always
  send them; Docket cannot tell a deliberate omission from a bug.
- **A relation revision map covers holders, not targets.** `relationsView().revisions` holds the selected item and
  the reverse-stored `relates` holders only; a removal from the other side rewrites the holder. Send the whole map:
  a missing entry for a file the edit rewrites is `DOCKET_USAGE`, never a blind write.
- **Pass the displayed detail to `relationsView`.** Called separately after `readItem`, it reads the file again and
  can describe newer bytes than the screen shows; `{detail: data}` ties the map to what is on display.
- **`inspectCheckout` climbs to the enclosing root; `openCheckoutAt` does not.** Registry `repo add` accepts a
  subdirectory; a headless project scope must use `openCheckoutAt` (exact root) so a folder inside a checkout
  never opens its parent's items.
