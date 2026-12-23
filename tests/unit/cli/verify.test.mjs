// dk-a06936fe: `verify` = shipped, awaiting a check. Open (listed, blocks), but no longer claimed.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { resolveRepo } from "../../../src/repository/context.mjs";
import { workClaims } from "../../../src/state/claims/work.mjs";
import { itemText, makeRepo, runCli } from "../../helpers/repository.mjs";

const cleanups = [];
after(() => cleanups.forEach((fn) => fn()));

const A = "dk-aaaaaaaa";
const B = "dk-bbbbbbbb";

function setup(a = {}, body) {
  const repo = makeRepo({
    [A]: itemText({ id: A, ...a }, body ? { body } : {}),
    [B]: itemText({ id: B, rank: "o", blocked_by: `[${A}]` }),
  });
  cleanups.push(repo.cleanup);
  return repo;
}

const run = (repo, args, options) => {
  const out = runCli([...args, "--repo", repo.root, "--json"], options);
  return { status: out.status, ...JSON.parse(out.stdout) };
};

test("verify releases the claim, stays listed and blocking, and is not work in progress", () => {
  const repo = setup();
  const ctx = resolveRepo(repo.root);
  assert.equal(run(repo, ["claim", A]).status, 0);
  const set = run(repo, ["set", A, "--status", "verify"]).data;
  assert.equal(set.claimReleased, true);
  assert.equal(set.completed, false);
  assert.deepEqual(workClaims.readClaims(ctx.commonDir).claims, {});

  const open = run(repo, ["list"]).data.items;
  assert.deepEqual(
    open.map((i) => [i.id, i.status, i.blocked]),
    [
      [A, "verify", false],
      [B, "todo", true],
    ],
  );
  assert.deepEqual(
    run(repo, ["list", "--status", "verify"]).data.items.map((i) => i.id),
    [A],
  );
  const counts = run(repo, ["list", "--count-by", "status"]).data.counts;
  assert.deepEqual(Object.keys(counts), ["todo", "wip", "verify", "done", "dropped"]);
  assert.equal(counts.verify, 1);

  assert.deepEqual(run(repo, ["activity"]).data.items, []);
  assert.equal(run(repo, ["worktree", "release", "--path", repo.root]).data.count, 0);
  assert.doesNotMatch(JSON.stringify(run(repo, ["check"])), /unclaimed-wip/);
});

test("add and batch add accept verify", () => {
  const repo = setup();
  const one = run(repo, [
    "add",
    "--type",
    "task",
    "--priority",
    "P2",
    "--title",
    "x",
    "--status",
    "verify",
  ]);
  assert.equal(one.status, 0);
  const input = JSON.stringify([{ type: "task", priority: "P2", title: "y", status: "verify" }]);
  assert.equal(run(repo, ["add", "--batch", "-"], { input }).status, 0);
  assert.equal(run(repo, ["list", "--status", "verify"]).data.items.length, 2);
});

test("done-time outcome rules apply from verify to done", () => {
  const repo = setup({ status: "verify" }, "Outcome: yes\n");
  const out = run(repo, ["set", A, "--status", "done"]);
  assert.equal(out.status, 1);
  assert.match(out.error.message, /Installed-measurement/);
});
