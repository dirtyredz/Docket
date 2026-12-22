// `link`: set or clear the scalar parent and add or remove list relations. `relates` is symmetric in
// queries but stored once: adding A relates B when B already relates A is a no-op, and removing it
// edits whichever file holds it.
import { CODES, docketError } from "../errors.mjs";
import { LIST_KEYS } from "../format/schema.mjs";
import { assertRevision, assertRevisions, selectedExpectation } from "./revisions.mjs";
import { editableRecord, mutateStore, withWritten } from "./transaction.mjs";

/** An empty target (say, an unset shell variable) must never read as "clear" or as a target. */
function refuseBlankTargets(change) {
  const given = [["parent", change.parent]];
  for (const key of LIST_KEYS) for (const target of change[key] ?? []) given.push([key, target]);
  for (const [key, target] of given) {
    if (target === undefined || String(target ?? "").trim()) continue;
    const hint = key === "parent" ? " (use --clear-parent to detach)" : "";
    throw docketError(
      CODES.USAGE,
      `the ${key.replace("_", "-")} id is empty${hint}; nothing written`,
    );
  }
}

/**
 * Plan a link. change: {parent?, clearParent?, remove?, fixes?, blocked_by?, relates?} where the list
 * keys hold target IDs. Returns a transaction plan result; value.changes lists what actually changed.
 * options: {expect?: revision of `id`, expectRevisions?: {id: revision}} (relationsView().revisions).
 * The selected item is checked even for a no-op. With expectRevisions, it must hold the selected item
 * (agreeing with `expect` when both are given) and every other item the edit actually rewrites (a
 * reverse-stored relates removal); a missing entry is DOCKET_USAGE, a stale one DOCKET_CONFLICT, and all
 * checks run before any write. Without it, reverse-stored holders are written against the revision just
 * read inside the lock (the CLI behaviour).
 */
export function planLink({ byId }, id, change, { expect, expectRevisions } = {}) {
  refuseBlankTargets(change);
  const rec = editableRecord(byId, id);
  const expected = selectedExpectation(id, expect, expectRevisions);
  assertRevision(rec, expected);
  const own = {
    ...rec.fields,
    fixes: [...rec.fields.fixes],
    blocked_by: [...rec.fields.blocked_by],
    relates: [...rec.fields.relates],
  };
  const others = new Map(); // id -> edited fields for reverse-stored relates removals
  const changes = [];
  const remove = Boolean(change.remove);

  if (change.clearParent && own.parent) {
    changes.push({ op: "clear", key: "parent", target: own.parent });
    own.parent = "";
  }
  if (change.parent !== undefined) {
    if (remove) {
      if (own.parent === change.parent) {
        own.parent = "";
        changes.push({ op: "remove", key: "parent", target: change.parent });
      }
    } else if (own.parent !== change.parent) {
      own.parent = change.parent;
      changes.push({ op: "set", key: "parent", target: change.parent });
    }
  }

  for (const key of LIST_KEYS) {
    for (const target of change[key] ?? []) {
      const reverse = key === "relates" ? byId.get(target)?.fields?.relates?.includes(id) : false;
      if (!remove) {
        if (own[key].includes(target) || reverse) continue;
        own[key].push(target);
        changes.push({ op: "add", key, target });
      } else if (own[key].includes(target)) {
        own[key] = own[key].filter((t) => t !== target);
        changes.push({ op: "remove", key, target });
      } else if (reverse) {
        const other = others.get(target) ?? { rec: editableRecord(byId, target) };
        other.fields ??= { ...other.rec.fields, relates: [...other.rec.fields.relates] };
        other.fields.relates = other.fields.relates.filter((t) => t !== id);
        others.set(target, other);
        changes.push({ op: "remove", key, target, storedOn: target });
      }
    }
  }

  assertRevisions(byId, [...others.keys()], expectRevisions);
  const writes = [];
  const ownChanged = changes.some((c) => !c.storedOn);
  if (ownChanged)
    writes.push({ id, fields: own, rest: rec.rest, expectedRevision: expected ?? rec.revision });
  for (const [otherId, { rec: orec, fields }] of others) {
    writes.push({ id: otherId, fields, rest: orec.rest, expectedRevision: orec.revision });
  }
  return { writes, value: { id, changes, fields: own } };
}

/**
 * Apply a link (the operation behind `link` and headless relation edits). change and options as
 * planLink. Returns {id, changes, fields, written}: written lists every rewritten {id, revision}. The
 * files are each written atomically, not as one transaction: see mutateStore for a partial write.
 */
export function linkItem(ctx, id, change, options = {}) {
  return withWritten(
    mutateStore(ctx, (s) => planLink(s, id, change, options)),
    ["written"],
  );
}
