# GOTCHAS

Non-obvious traps, from `plans/PLAN.md` sections 6 and 7, the merge test, and building M0 to M1c.
Settled entries and the original wording of shortened ones: `records/gotchas-2026-12.md`.

- **Bindings outlive claims.** Claims envelope v2 retains `work` after a claim expires; v1 files read their claims as legacy work. Activity uses branch tips; release sees this checkout's WIP.

- **External-editor race.** Docket locks only cooperating Docket writers. An editor (or an agent
  writing the file directly) can save between the revision check and the rename; that write is lost or
  overwrites. CLI content saves (`set --body-file`, `note`) too: the revision check narrows the race, does not
  close it. Whole-file canonical rewrite is accepted because items are small and body bytes are kept.
- **Item write and claim update are not transactional.** If the item write succeeds and claim cleanup
  fails, report the incomplete cleanup; do not claim the item write failed.
- **Windows file locks.** Rename onto a file held open by an editor, antivirus or indexer can fail
  transiently. Atomic write retries for about 5 s, then fails `DOCKET_LOCKED`. Keep that far below the lock's
  60 s stale age. Claims writers refuse an unreadable or damaged claims file; only a missing one is empty.
- **Rank edge cases.** A hand-written legal rank can leave no gap between neighbours; `docket` errors rather than
  rewrite a priority band. Generated ranks use a dense subset of `[a-z]+`. Duplicate ranks within a priority only
  warn. Order: priority, bytewise rank, ID.
- **Claims are invisible across machines and cloud agents.** `docket-claims.json` in the git common dir covers
  one clone's linked worktrees only. Claims are advisory; durable state is `status: wip` + `since` on the branch.
- **Gate recovery.** The pre-push gate runs the last-good install under `%LOCALAPPDATA%/Docket/gate/`,
  not the working tree. If a promotion fails the previous version stays active. A broken checkout must
  not break pushes; to recover, re-promote a tested tarball (`docket gate promote`). Promote schema
  support before committing items that need a new schema.
- **Adjacent-line edits conflict in git.** Frontmatter is one key per line, so edits to neighbouring keys (e.g.
  `priority`/`rank`) or concurrent appends to `fixes`, `blocked_by`, `relates` on one item conflict. No field order
  avoids it (`research/MERGE-TEST-RESULTS.md`). There is no merge driver; conflicts are logged first.
- **Git cannot catch two clean-but-wrong merges:** duplicate rank and a relation to a `dropped` item.
  `docket check` warnings are the only guard.
- **Hand-written IDs and ranks collide.** Only `add` assigns them (M0 seed items excepted).
- **Structure pause/opt-out must not skip Docket.** In the managed hook, Docket validation runs before
  the structure early returns; LFS runs first and stdin is buffered and replayed to each consumer.
- **Dual ID prefixes forever.** `dk-` and `bl-` are both valid and immutable; code must never
  special-case one or treat `bl-` as an alias. A moved-in repo may keep its `bl-<8hex>` IDs verbatim; the move-in
  playbook mints fresh `dk-` IDs with `dk add`.
- **Node 22 here, not 24.** The machine runs Node 22.20; `engines` is `>=22` and code avoids
  24-only APIs (ADR-13). Keep `node --test` globs quoted in npm scripts: cmd.exe does not expand them,
  Node does.
- **Lock breaking must verify.** Check-then-delete of a "stale" lock can delete a re-taken one (claims were
  lost). Break by rename-then-verify only (ADR-12).
- **Prettier must never touch `docs/items/`** (the style Stop hook formats changed files); `.prettierignore`
  excludes it, `tests/fixtures/` and the recovered prototype.
- **Claude's PreToolUse push guard matches any `git push` text**, even to a disposable bare remote, while this
  repo has a pending structure review. So real-push gate proofs live in `tests/integration` and
  `tests/packaging` (spawned by node), not ad-hoc shells.
- **Template changes reach every gated repo.** The harness hook-sync rewrites each managed
  `.git/hooks/pre-push` from the template at session start. The Docket callback is inert without
  `docket.gateLauncher` in local git config, so un-opted repos are unaffected.
- **`git push` from GUI clients may lack `node` on PATH.** The gate records `docket.gateNode` (an
  absolute node path) at install; re-run `docket gate install` after moving Node.
- **`list` is bounded at 500.** Tools that need every item page by priority, then status, and fail loudly if
  a slice still truncates. The library's `listItems` is uncapped (the cap is the CLI's).
- **Spawn Docket as `node <main.mjs>`, not `docket.cmd`.** Node refuses to spawn `.cmd` files without a shell;
  adapters find `node_modules/docket/src/cli/main.mjs` beside the `docket` launcher on PATH, or `DOCKET_CLI`.
- **`init` leaves an empty `docs/items/`,** which Git does not track until the first `dk add`. Re-running `init`
  is safe: the managed snippet is found by its markers (ADR-28).
- **Prettier rewrites item files** (blank line after the frontmatter, e.g. via lint-staged); `dk check` passes but
  bytes churn. `init` (0.4.4+) ignores `docs/items/` when it detects Prettier; older repos need `docket init` re-run.
- **Batch add is validate-all, then write-each.** Bad input writes nothing, but files are separate atomic writes (a
  crash can leave some). `--body-file -` and `--batch -` both read stdin: do not combine them.
- **`add --batch` prints `id  title` lines unless `--json`**, which returns the envelope `{ok, command, data: {count, items}}`. Agents driving a
  move-in must pass `--json`.
- **Batch dates are batch-only.** `created`/`since` must be real, not future, `since >= created` (one fills both).
  `add` has no date flags and `set status` stamps today, so historical dates come only from a move-in batch.
- **`gate install` / `--dry-run` wording.** Dry runs write nothing, including git config; changed steps read
  "would be created/updated". In `--json`, read `hook.change`; `hook.state` is a deprecated alias.
- **Headless contexts carry no `gitDir`.** Both openers return `{root, commonDir, itemsDir, docketDir,
configPath}`; only `resolveRepo`/`contextAtRoot` add `gitDir`, and nothing in core reads it.
- **`npm install --global` needs an absolute tarball path**; a relative one is read as a GitHub spec.
- **`list --count-by` counts the filtered view** (open only unless `--all` or `--status`); `--limit` does not apply.
- **`--dry-run` still reads the gate.** `init --gate --dry-run` and `gate install --dry-run` fail if no gate is
  promoted or the hook template is missing, exactly as the real run would.
- **Unavailable registrations are listed, never pruned.** `repo remove` is the only way out.
- **Document overrides are metadata only.** `repo add --doc NAME=rel.md` is validated, stored and listed; Docket
  renders nothing from it and promises no precedence.
- **Reserved Notes lines.** Outside fenced code, a column-zero `## Notes` line starts the Notes section, a body line
  shaped like a note header (`### <ref> · open|resolved · owner|agent`) is an error, and inside Notes any `#`/`##`
  heading is. Fence or escape literal examples. An adopting repo's existing `## Notes` section becomes Notes and
  its prose fails check group 10: run `dk check` before upgrading, and rename or fence it.
- **`--body-file` is exactly the text after the H1.** Start it with a blank line to keep one under the title; edit
  from `bodySource`, not `body`. It rejects CR, bad UTF-8, `## Notes` and blank (`--allow-empty-body`); `--expect` is required.
- **Settling a note is two writes:** `set --body-file --expect`, then resolve with the returned revision. An
  interrupted run leaves the note open; resolve copies nothing into the body.
- **Customised snippets are not upgraded.** An edited `## Work items (Docket)` section or marked block, an unknown
  marker version, or duplicate or incomplete markers reads "needs manual review" and is left alone;
  `--no-agent-snippet` skips both files. When bumping `SNIPPET_VERSION`, add the outgoing block to `PRIOR_BLOCKS`
  or old blocks stop upgrading.
- **Core revisions are optional; a UI's must not be.** Omitted `expect`/`expectRevisions` (the CLI does this) means
  nothing is checked. A library consumer editing for the owner must always send them.
- **A relation revision map covers holders, not targets.** `relationsView().revisions` holds the selected item and
  reverse-stored `relates` holders only (removal from the other side rewrites the holder). Send the whole map: a
  missing entry for a rewritten file is `DOCKET_USAGE`, never a blind write.
- **Pass the displayed detail to `relationsView`** (`{detail: data}`); otherwise it re-reads the file and can
  describe newer bytes than the screen shows.
- **`inspectCheckout` climbs to the enclosing root; `openCheckoutAt` does not.** `repo add` accepts a subdirectory;
  a headless project scope must use `openCheckoutAt`, or a folder inside a checkout opens its parent's items.
- **Registered-checkout reads are cached for 5 s.** Pass `{fresh: true}` before every mutation. The containment
  guard still runs on every open.
- **CI runs the gate suites on a vendored hook template.** `tests/fixtures/hooks/pre-push.template.sh` is a
  snapshot of the harness template (ADR-31); the pre-push suite prints a diagnostic when the local harness copy
  differs. Copy the harness file over it when a template change matters to the Docket callback.
- **Hosted Windows runners check out with `core.autocrlf=true`.** CI sets it to `false` before checkout; item
  files are validated byte-exact and the tests build their own repos.
- **Hosted runners have an 8.3 short `%TEMP%` (`RUNNER~1`); Docket reports canonical paths.** Test fixtures
  come from `tempDir()` (realpath) and compare with `canonicalPath`, never raw `os.tmpdir()`.
- **Git for Windows' `cmd\git.exe` prepends its `mingw64\bin` to the child PATH**, so its bundled git-lfs
  shadows the `fakeLfs` stub. Gate tests push with `pushGit()` (the unwrapped `mingw64\bin\git.exe`).
- **`git lfs` resolves `git-lfs` from git's exec-path before PATH**, and git prepends the exec-path to a hook's
  PATH, so a git-lfs in `libexec/git-core` beats any stub on PATH (reproduced locally with a copied
  `git-lfs.exe` in `GIT_EXEC_PATH`). `withPath()` therefore sets `GIT_EXEC_PATH` to the stub dir; a failing
  assertion prints `describeLfsResolution()` (exec-path, `command -v git-lfs`, PATH).
- **In Windows PowerShell 5.1 strict mode, call `npm.cmd`, not `npm`.** The `npm.ps1` shim reads
  `$MyInvocation.Statement`, which 5.1 lacks. `Find-Tool` (type Application) already returns `npm.cmd`.
  PowerShell names are case-insensitive: a helper function called `Git` shadows `git.exe` and recurses.
- **5.1 under a pwsh 7 parent can't load `Get-FileHash`** (and its `.psm1` siblings). Use `Get-Sha256Hex`;
  `release-scripts.test.ps1` bans them.
- **`install.ps1` without `-Tag` installs the latest PUBLISHED release.** The release workflow only drafts;
  install a draft by its tag.
- **`init` never writes CLAUDE.md** (the harness covers dk). Old managed blocks there are left alone; remove by hand.
