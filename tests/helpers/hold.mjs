// Windows only: hold a file open from another process with a restricted share mode, as an editor,
// indexer or antivirus does. (Node's own handles share delete, so they cannot reproduce this.)
import { spawn } from "node:child_process";

export const WINDOWS = process.platform === "win32";

/**
 * Open `file` with `share` ("Read": readable, but not replaceable; "None": not even readable) for `ms`.
 * Resolves once held, with release() to end early.
 */
export function holdFile(file, { ms, share = "Read" }) {
  const script =
    `$f = [IO.File]::Open($env:HOLD_FILE, 'Open', 'Read', '${share}'); ` +
    `[Console]::Out.WriteLine('held'); [Threading.Thread]::Sleep(${ms}); $f.Close()`;
  const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...process.env, HOLD_FILE: file },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = new Promise((resolve) => child.on("close", resolve));
  const release = async () => {
    child.kill();
    await closed;
  };
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.stdout.once("data", () => resolve({ release }));
    child.on("close", (code) => reject(new Error(`holder exited ${code} before holding`)));
  });
}
