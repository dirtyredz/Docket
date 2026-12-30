// Durable replacement: temp file in the same directory, fsync, then rename (or hard-link for create-only).
// Windows can refuse a rename or link transiently while an editor, indexer or antivirus holds the
// destination open, so those steps retry with backoff (about 5 s in all) before giving up with DOCKET_LOCKED. Removing the temp
// file retries too, on a much smaller budget; a temp still held after that is left behind, because the
// write itself succeeded. Keep the budgets far below the lock's staleMs (lock.mjs): writers retry while locked.
import { CODES, docketError } from "../core/errors.mjs";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const TRANSIENT = new Set(["EPERM", "EBUSY", "EACCES"]);

export function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Run fn, retrying transient Windows file errors with capped doubling backoff (about 5 s by default). */
export function withRetry(fn, { attempts = 24, delayMs = 15, maxDelayMs = 250 } = {}) {
  for (let i = 1; ; i++) {
    try {
      return fn();
    } catch (err) {
      if (!TRANSIENT.has(err.code) || i >= attempts) throw err;
      sleepSync(Math.min(maxDelayMs, delayMs * 2 ** (i - 1)));
    }
  }
}

// About 0.5 s: it adds to the link or rename budget while the caller holds its lock.
const UNLINK_RETRY = { attempts: 8, delayMs: 15, maxDelayMs: 100 };

export const isTransient = (err) => TRANSIENT.has(err.code);

/** The clear form of a retry budget that ran out; other errors pass through. */
function busy(err, target) {
  if (!isTransient(err)) return err;
  const message = `cannot write ${target}: it is held open or access is denied (${err.code}); nothing was written to it`;
  return Object.assign(docketError(CODES.LOCKED, message), { cause: err });
}

const defaultOps = {
  rename: (from, to) => fs.renameSync(from, to),
  link: (from, to) => fs.linkSync(from, to),
  unlink: (file) => fs.unlinkSync(file),
};

/**
 * Write `data` to `target` atomically.
 * createOnly: fail with code DOCKET_EXISTS instead of replacing an existing file (hard link is atomic
 * no-overwrite). `ops` lets tests inject rename/link/unlink failures.
 */
export function atomicWrite(target, data, { createOnly = false, ops = defaultOps, retry } = {}) {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.${path.basename(target)}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`,
  );
  const fd = fs.openSync(tmp, "wx");
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    if (createOnly) {
      try {
        withRetry(() => ops.link(tmp, target), retry);
      } catch (err) {
        if (err.code === "EEXIST") {
          throw docketError(CODES.EXISTS, `refusing to overwrite existing ${target}`);
        }
        throw busy(err, target);
      }
    } else {
      try {
        withRetry(() => ops.rename(tmp, target), retry);
      } catch (err) {
        throw busy(err, target);
      }
    }
  } finally {
    // After a rename the temp name is gone; after a link (or any failure) it must be removed.
    const unlink = ops.unlink ?? defaultOps.unlink;
    try {
      withRetry(() => unlink(tmp), UNLINK_RETRY);
    } catch {
      /* gone already, or still held: never fail a saved write or hide the write's own error */
    }
  }
  syncDirectory(dir);
}

// Persist the directory entry where the platform allows it (Windows cannot open a directory to fsync).
function syncDirectory(dir) {
  if (process.platform === "win32") return;
  let fd;
  try {
    fd = fs.openSync(dir, "r");
    fs.fsyncSync(fd);
  } catch {
    /* best effort */
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
