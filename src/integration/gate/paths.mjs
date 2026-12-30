// Where the last-good gate lives and what is selected in it. Layout under the gate root (default
// %LOCALAPPDATA%/Docket/gate):
//   versions/<version>/   immutable promoted copies       active.json   the selected last-good version
//   launcher.mjs          stable entry the hook runs (copied from the promoted version)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CODES, docketError } from "../../core/errors.mjs";

export function defaultGateRoot(env = process.env) {
  const home = env.DOCKET_HOME || path.join(env.LOCALAPPDATA || os.homedir(), "Docket");
  return path.join(home, "gate");
}

/** The file's text, or null only when it does not exist. Any other read error throws. */
export function readIfPresent(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw docketError(CODES.GATE_UNREADABLE, `cannot read ${file}: ${err.message}`);
  }
}

/** The parsed active.json, or null when it is missing or malformed (promote can then repair it). */
export function readActive(gateRoot) {
  const text = readIfPresent(path.join(gateRoot, "active.json"));
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
