// Shared file/stdin reading for CLI commands (strict UTF-8, and a strict LF-only variant).
import fs from "node:fs";
import { usageError } from "./args.mjs";

/** Read a file, or all of stdin for "-", as UTF-8. Invalid bytes are refused; a leading BOM is dropped. */
export function readInput(file, what) {
  let bytes;
  try {
    bytes = fs.readFileSync(file === "-" ? 0 : file);
  } catch (err) {
    throw usageError(`cannot read ${what} ${file === "-" ? "from stdin" : file}: ${err.message}`);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw usageError(`${what} is not valid UTF-8`);
  }
}

/** Like readInput, but also rejects CR characters (blank input is left to the caller's blank rule). */
export function readStrictInput(file, what) {
  const text = readInput(file, what);
  if (text.includes("\r") && text.trim() !== "") {
    throw usageError(`${what} contains CR characters (use LF line endings)`);
  }
  return text;
}
