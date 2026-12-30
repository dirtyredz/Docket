// `set` as the CLI runs it: plan and write the change, then, when it completes the item or moves it to
// verify, release the item's claim. Claims are a dependency (`claims.releaseItem`), not an import, so core
// stays free of the coordination store. A cleanup failure is a warning, never a failed write.
import { CLAIM_RELEASING_STATUSES } from "../format/schema.mjs";
import { planSet } from "./set.mjs";
import { mutateStore, withWritten } from "./transaction.mjs";

/**
 * Remove the claim on an item whose work is finished; report (never throw) when that fails. Only the
 * claim `expected` (the one present at the item write) is removed: a later `claim` keeps its own.
 */
function cleanupClaim(ctx, id, claims, expected) {
  try {
    const options = { worktree: ctx.root, force: true, expected };
    const { released } = claims.releaseItem(ctx.commonDir, id, options);
    return { claimReleased: released, warnings: [] };
  } catch (err) {
    return {
      claimReleased: false,
      warnings: [
        { file: `${id}.md`, message: `item saved, but its claim was not removed: ${err.message}` },
      ],
    };
  }
}

/**
 * Apply a set. changes as planSet; options: {today, expect?, claims: {releaseItem, readClaims?}}.
 * Returns {data, warnings}: data is planSet's value plus {revision, noop} and, on a status change to a
 * claim-releasing status (verify, done, dropped), `claimReleased`.
 */
export function setItem(ctx, id, changes, { today, expect, claims }) {
  const mutate = claims?.mutateWorkStore ?? mutateStore;
  let held; // the claim as of the write, read while the plan holds the locks
  const plan = (s) => {
    if (CLAIM_RELEASING_STATUSES.includes(changes.status) && claims.readClaims) {
      held = claims.readClaims(ctx.commonDir).claims[id] ?? null;
    }
    return planSet(s, id, changes, { today, expect });
  };
  const data = withWritten(mutate(ctx, plan));
  const releasing =
    data.changed.includes("status") && CLAIM_RELEASING_STATUSES.includes(data.fields.status);
  const cleanup = releasing ? cleanupClaim(ctx, id, claims, held) : { warnings: [] };
  if (releasing) data.claimReleased = cleanup.claimReleased;
  return { data, warnings: cleanup.warnings };
}
