// Shared file/stdin reading for CLI commands (lenient, strict UTF-8 and strict LF-only variants).
import fs from "node:fs";
import { usageError } from "./args.mjs";

function readBytes(file, what) {
  try {
    return fs.readFileSync(file === "-" ? 0 : file);
  } catch (err) {
    throw usageError(`cannot read ${what} ${file === "-" ? "from stdin" : file}: ${err.message}`);
  }
}

/** Read a file, or all of stdin for "-" (the caller's stdin, UTF-8, tolerant; a BOM is kept). */
export function readInput(file, what) {
  return readBytes(file, what).toString("utf8");
}

/** Like readInput, but invalid UTF-8 is refused and a leading BOM is dropped. */
export function readUtf8Input(file, what) {
  const bytes = readBytes(file, what);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw usageError(`${what} is not valid UTF-8`);
  }
}

/** Like readUtf8Input, but also rejects CR characters. */
export function readStrictInput(file, what) {
  const text = readUtf8Input(file, what);
  if (text.includes("\r")) throw usageError(`${what} contains CR characters (use LF line endings)`);
  return text;
}
