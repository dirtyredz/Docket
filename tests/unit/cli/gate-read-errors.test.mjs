// Only a missing file counts as absent: any other read error stops install/promote before it writes.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { installRepo } from "../../../src/integration/gate/install.mjs";
import { readActive } from "../../../src/integration/gate/paths.mjs";
import { promoteDirectory } from "../../../src/integration/gate/promote.mjs";
import { git, makeRepo, tempDir } from "../../helpers/repository.mjs";

const cleanups = [];
after(() => cleanups.forEach((fn) => fn()));

function scratch() {
  const dir = tempDir("docket gate read ");
  cleanups.push(dir.cleanup);
  return dir.dir;
}

// Make reading exactly `file` fail the way a locked or protected file does.
function denyRead(t, file) {
  const real = fs.readFileSync;
  t.mock.method(fs, "readFileSync", (target, ...rest) => {
    if (typeof target === "string" && path.resolve(target) === path.resolve(file))
      throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    return real(target, ...rest);
  });
}

test("install fails and writes nothing when the existing hook cannot be read", (t) => {
  const repo = makeRepo();
  cleanups.push(repo.cleanup);
  const gateRoot = scratch();
  fs.writeFileSync(path.join(gateRoot, "active.json"), '{"version": "0.0.0-test"}\n');
  fs.writeFileSync(path.join(gateRoot, "launcher.mjs"), "// stand-in\n");
  const templatePath = path.join(gateRoot, "pre-push.template.sh");
  fs.writeFileSync(templatePath, "# structure-gate: managed hook\n# docket.gateLauncher\n");
  const hook = path.join(repo.root, ".git", "hooks", "pre-push");
  fs.writeFileSync(hook, "#!/bin/sh\necho mine\n");
  const config = git(repo.root, "config", "--local", "--list");

  denyRead(t, hook);
  assert.throws(() => installRepo(repo.root, { gateRoot, templatePath }), {
    code: "DOCKET_GATE_UNREADABLE",
  });
  t.mock.restoreAll();

  assert.equal(fs.readFileSync(hook, "utf8"), "#!/bin/sh\necho mine\n");
  assert.equal(git(repo.root, "config", "--local", "--list"), config);
});

// A staged directory holding just what promotion copies: the launcher.
function staged(marker) {
  const dir = scratch();
  const gate = path.join(dir, "src", "integration", "gate");
  fs.mkdirSync(gate, { recursive: true });
  fs.writeFileSync(path.join(gate, "launcher.mjs"), `// ${marker}\n`);
  return dir;
}

const promote = (gateRoot, version) =>
  promoteDirectory({
    gateRoot,
    stagedDir: staged(version),
    version,
    entry: "entry.mjs",
    smoke: () => {},
  });

test("promote fails and keeps the previous-version pointer when active.json cannot be read", (t) => {
  const gateRoot = scratch();
  promote(gateRoot, "1");
  promote(gateRoot, "2");
  const activeFile = path.join(gateRoot, "active.json");
  const launcher = path.join(gateRoot, "launcher.mjs");
  const before = [fs.readFileSync(activeFile, "utf8"), fs.readFileSync(launcher, "utf8")];

  denyRead(t, activeFile);
  assert.throws(() => promote(gateRoot, "3"), { code: "DOCKET_GATE_UNREADABLE" });
  t.mock.restoreAll();

  assert.deepEqual(
    [fs.readFileSync(activeFile, "utf8"), fs.readFileSync(launcher, "utf8")],
    before,
  );
  assert.ok(!fs.existsSync(path.join(gateRoot, "versions", "3")));
});

test("a malformed active.json reads as absent, so promote can repair it", () => {
  const gateRoot = scratch();
  fs.writeFileSync(path.join(gateRoot, "active.json"), "{not json");
  assert.equal(readActive(gateRoot), null);
  assert.equal(promote(gateRoot, "1").previous, null);
  assert.equal(readActive(gateRoot).version, "1");
});
