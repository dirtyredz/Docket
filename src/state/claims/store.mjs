// Persistence for <git-common-dir>/docket-claims.json (envelope v2: `claims` + `work`), guarded by
// its own lock (never the item lock), replaced atomically. Advisory claims whose worktree path no
// longer exists expire on read and are dropped on the next write; retained `work` bindings
// (item -> worktree/branch) outlive claims, and v1 files read their claims as legacy work. Pure
// persistence: locked envelope reads and writes, with no item imports or item-mutation callbacks
// (work.mjs composes them with item operations); imports only the core/errors.mjs leaf. Never
// committed. Only a missing file is empty: writers refuse one they cannot read or parse (a write would
// drop what it holds), while the exported read-only views treat it as empty.
import fs from "node:fs";
import path from "node:path";
import { CODES, docketError } from "../../core/errors.mjs";
import { samePath, toSlash } from "../../repository/paths.mjs";
import { atomicWrite, isTransient, withRetry } from "../../storage/atomic-write.mjs";
import { withLock } from "../../storage/lock.mjs";

const FILE = "docket-claims.json";

export const claimsPath = (commonDir) => path.join(commonDir, FILE);
const lockPath = (commonDir) => path.join(commonDir, `${FILE}.lock`);

const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** The stored envelope, {} when there is no file. Throws rather than guess at anything else. */
function readRaw(commonDir) {
  const file = claimsPath(commonDir);
  const refuse = (code, why) => docketError(code, `claims: ${why}; nothing was written`, { file });
  let text;
  try {
    text = withRetry(() => fs.readFileSync(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return {};
    const code = isTransient(err) ? CODES.LOCKED : CODES.INVALID;
    throw refuse(code, `cannot read ${file} (${err.code})`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    /* refused below */
  }
  const sections = [data, data?.claims ?? {}, data?.work ?? {}];
  if (!sections.every(isObject)) {
    throw refuse(CODES.INVALID, `${file} is damaged and left untouched (repair or delete it)`);
  }
  return data;
}

function liveClaims(raw, exists = fs.existsSync) {
  const claims = {};
  const expired = [];
  for (const [id, c] of Object.entries(raw.claims ?? {})) {
    if (c && typeof c.worktree === "string" && exists(c.worktree)) claims[id] = c;
    else expired.push(id);
  }
  return { claims, expired };
}

const workOf = (raw) => raw.work ?? (raw.version === 1 ? raw.claims : {}) ?? {};

/** For read-only views: an unreadable or damaged file shows as empty instead of failing. */
function tolerantRaw(commonDir) {
  try {
    return readRaw(commonDir);
  } catch {
    return {};
  }
}

/** Live claims (expired ones filtered out) plus the IDs that expired. Read-only: never write from it. */
export function readClaims(commonDir, { exists } = {}) {
  return liveClaims(tolerantRaw(commonDir), exists);
}

/** Retained work evidence, independent of claim lifetime. Read-only: never write from it. */
export function readWork(commonDir) {
  return workOf(tolerantRaw(commonDir));
}

/** Both sections for a read-modify-write; throws when the file cannot be trusted. */
export function loadEnvelope(commonDir) {
  const raw = readRaw(commonDir);
  return { ...liveClaims(raw), work: workOf(raw) };
}

/** Replace the envelope; callers hold the claims lock (withWorkLock). */
export function write(commonDir, claims, work) {
  const sorted = Object.fromEntries(Object.entries(claims).sort(([a], [b]) => (a < b ? -1 : 1)));
  atomicWrite(
    claimsPath(commonDir),
    JSON.stringify({ version: 2, claims: sorted, work }, null, 2) + "\n",
  );
}

const claimedError = (id, holder) =>
  docketError(
    CODES.CLAIMED,
    `${id} is claimed by ${holder.worktree} (${holder.branch ?? "detached"})`,
    { id, holder },
  );

/**
 * Add a claim for `id` to the live `claims` map (callers hold the lock). Re-claiming from the same
 * worktree refreshes it; a live claim held by another worktree is rejected unless `takeover`.
 */
export function buildClaim(
  claims,
  id,
  { worktree, branch = null, agent = null, takeover = false, now = new Date() },
) {
  const previous = claims[id] ?? null;
  if (previous && !samePath(previous.worktree, worktree) && !takeover) {
    throw claimedError(id, previous);
  }
  const claim = {
    worktree: toSlash(path.resolve(worktree)),
    branch,
    agent,
    at: now.toISOString(),
  };
  claims[id] = claim;
  return { claim, previous };
}

/** Claim `id` for `worktree` under the lock. Returns {claim, previous}. */
export function claimItem(commonDir, id, options) {
  return withLock(lockPath(commonDir), () => {
    const { claims, work } = loadEnvelope(commonDir);
    const result = buildClaim(claims, id, options);
    write(commonDir, claims, work);
    return result;
  });
}

/** Record `binding` as the retained work evidence for each of `ids`. */
export function recordBinding(work, ids, binding) {
  for (const id of ids) work[id] = binding;
}

/** Common-dir before item lock: serialize binding changes with release and takeover. */
export function withWorkLock(commonDir, run) {
  return withLock(lockPath(commonDir), run);
}

/**
 * Release `id`. Only the holding worktree may release unless `force`. Returns {released, claim}.
 * Releasing an unclaimed item is a no-op (released: false). With `expected` (a claim, or null for none)
 * any other claim, including a refresh of that one, is kept (released: false).
 */
export function releaseItem(commonDir, id, { worktree, force = false, expected }) {
  return withLock(lockPath(commonDir), () => {
    const { claims, expired, work } = loadEnvelope(commonDir);
    const claim = claims[id] ?? null;
    if (!claim) {
      if (expired.length) write(commonDir, claims, work);
      return { released: false, claim: null };
    }
    if (!force && !samePath(claim.worktree, worktree)) throw claimedError(id, claim);
    const replaced =
      expected !== undefined &&
      (claim.at !== expected?.at || claim.worktree !== expected?.worktree);
    if (replaced) return { released: false, claim };
    delete claims[id];
    write(commonDir, claims, work);
    return { released: true, claim };
  });
}
