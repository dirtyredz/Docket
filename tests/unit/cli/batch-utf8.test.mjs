// dk-d73b1043: `add --batch` refuses input that is not valid UTF-8 instead of storing U+FFFD.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import { makeRepo, readItem, runCli } from "../../helpers/repository.mjs";

const repos = [];
const repo = () => {
  const r = makeRepo();
  repos.push(r);
  return r;
};
after(() => repos.forEach((r) => r.cleanup()));

const json = (title) =>
  JSON.stringify([{ type: "task", priority: "P2", title, body: "x" }], null, 2);
const count = (r) => {
  const dir = path.join(r.root, "docs", "items");
  return fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
};

const add = (r, source, bytes) => {
  const file = path.join(r.root, "batch.json");
  if (source === "file") fs.writeFileSync(file, bytes);
  return runCli(
    ["add", "--batch", source === "file" ? file : "-", "--json", "--repo", r.root],
    source === "file" ? {} : { input: bytes },
  );
};

describe("add --batch encoding", () => {
  for (const source of ["file", "stdin"]) {
    test(`${source}: a Windows-1252 byte is refused and nothing is written`, () => {
      const r = repo();
      // latin1 writes U+00E9 as the single byte 0xE9, as a Windows-1252 editor would.
      const out = add(r, source, Buffer.from(json("Caf\u00e9"), "latin1"));
      assert.notEqual(out.status, 0, out.stdout);
      assert.equal(out.json.error.message, "batch is not valid UTF-8");
      assert.equal(count(r), 0);
    });

    test(`${source}: valid UTF-8 with CRLF, BOM and a real U+FFFD is stored as written`, () => {
      const r = repo();
      const title = "Caf\u00e9 \u{1F600} \uFFFD";
      const out = add(r, source, Buffer.from(`\uFEFF${json(title)}`.replaceAll("\n", "\r\n")));
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.ok(readItem(r.root, out.json.data.items[0].id).includes(`# ${title}`));
    });
  }
});
