// `set` as the CLI runs it: plan and write the change, then, when it completes the item or moves it to
// verify, release the item's claim. Claims are a dependency (`claims.releaseItem`), not an import, so core
// stays free of the coordination store. A cleanup failure is a warning, never a failed write.
import { CLAIM_RELEASING_STATUSES } from "../format/schema.mjs";
import { planSet } from "./set.mjs";
import { mutateStore, withWritten } from "./transaction.mjs";

/** Remove the claim on an item whose work is finished; report (never throw) when that fails. */
function cleanupClaim(ctx, id, claims) {
  try {
    const { released } = claims.releaseItem(ctx.commonDir, id, { worktree: ctx.root, force: true });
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
 * Apply a set. changes as planSet; options: {today, expect?, claims: {releaseItem}}.
 * Returns {data, warnings}: data is planSet's value plus {revision, noop} and, on a status change to a
 * claim-releasing status (verify, done, dropped), `claimReleased`.
 */
export function setItem(ctx, id, changes, { today, expect, claims }) {
  const mutate = claims?.mutateWorkStore ?? mutateStore;
  const data = withWritten(mutate(ctx, (s) => planSet(s, id, changes, { today, expect })));
  const releasing =
    data.changed.includes("status") && CLAIM_RELEASING_STATUSES.includes(data.fields.status);
  const cleanup = releasing ? cleanupClaim(ctx, id, claims) : { warnings: [] };
  if (releasing) data.claimReleased = cleanup.claimReleased;
  return { data, warnings: cleanup.warnings };
}
