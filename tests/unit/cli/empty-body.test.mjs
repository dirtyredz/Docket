// Empty or whitespace-only body input must never wipe or silently blank a body (dk-c9dbfba7).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import { itemText, makeRepo, readItem, runCli } from "../../helpers/repository.mjs";

const A = "dk-aaaaaaaa";
const repos = [];
const repo = () => {
  const r = makeRepo({ [A]: itemText({ id: A }, { title: "Title", body: "Old facts.\n" }) });
  repos.push(r);
  return r;
};
after(() => repos.forEach((r) => r.cleanup()));

const dk = (r, args, opts) => runCli([...args, "--json", "--repo", r.root], opts);
const rev = (r) => dk(r, ["show", A]).json.data.revision;
const items = (r) => fs.readdirSync(path.join(r.root, "docs", "items")).sort();
const inputFile = (r, data) => {
  const f = path.join(r.dir, "input.txt");
  fs.writeFileSync(f, data);
  return f;
};
const NEW = ["add", "--type", "bug", "--priority", "P1", "--title", "New"];

const BLANK = {
  empty: "",
  "blank line": "\n",
  "spaces and tabs": "  \t \n\t\n",
  CRLF: "\r\n  \r\n",
  "BOM only": "\uFEFF",
  "BOM and newline": "\uFEFF\n",
};

const refused = (out) => {
  assert.notEqual(out.status, 0, out.stdout);
  assert.equal(out.json.ok, false);
  assert.match(out.json.error.message, /--allow-empty-body/);
};

describe("empty body input is refused and nothing is written", () => {
  for (const [name, data] of Object.entries(BLANK)) {
    test(`set --body-file (stdin and file): ${name}`, () => {
      const r = repo();
      const before = readItem(r.root, A);
      const expect = rev(r);
      refused(dk(r, ["set", A, "--body-file", "-", "--expect", expect], { input: data }));
      refused(dk(r, ["set", A, "--body-file", inputFile(r, data), "--expect", expect]));
      assert.equal(readItem(r.root, A), before);
    });

    test(`add --body-file (stdin and file): ${name}`, () => {
      const r = repo();
      refused(dk(r, [...NEW, "--body-file", "-"], { input: data }));
      refused(dk(r, [...NEW, "--body-file", inputFile(r, data)]));
      assert.deepEqual(items(r), [`${A}.md`]);
    });
  }

  test("add --body with an empty or blank value, including a wip add", () => {
    const r = repo();
    refused(dk(r, [...NEW, "--body", ""]));
    refused(dk(r, [...NEW, "--body", " \t", "--status", "wip"]));
    assert.deepEqual(items(r), [`${A}.md`]);
  });

  test("add --batch with a blank body writes none of the entries", () => {
    const r = repo();
    const batch = JSON.stringify([
      { type: "bug", priority: "P1", title: "One", body: "facts" },
      { type: "bug", priority: "P1", title: "Two", body: " \n" },
    ]);
    const out = dk(r, ["add", "--batch", "-"], { input: batch });
    refused(out);
    assert.match(out.json.error.message, /batch\[1\]/);
    assert.deepEqual(items(r), [`${A}.md`]);
  });

  test("a note with only a BOM or blanks is refused", () => {
    const r = repo();
    const before = readItem(r.root, A);
    for (const data of Object.values(BLANK)) {
      assert.notEqual(dk(r, ["note", A, "--file", "-"], { input: data }).status, 0);
    }
    assert.equal(readItem(r.root, A), before);
  });
});

describe("empty body: opt-out and unchanged behaviour", () => {
  test("--allow-empty-body clears on set and allows add and batch add", () => {
    const r = repo();
    const flag = "--allow-empty-body";
    const set = dk(r, ["set", A, "--body-file", "-", "--expect", rev(r), flag], { input: "" });
    assert.equal(set.status, 0, set.stdout);
    assert.ok(!readItem(r.root, A).includes("Old facts"));
    assert.equal(dk(r, [...NEW, "--body", "", flag]).status, 0);
    assert.equal(dk(r, [...NEW, "--body-file", "-", flag], { input: "\n" }).status, 0);
    const batch = JSON.stringify([{ type: "bug", priority: "P1", title: "B", body: "" }]);
    assert.equal(dk(r, ["add", "--batch", "-", flag], { input: batch }).status, 0);
    assert.equal(items(r).length, 4);
  });

  test("add and batch add with no body argument still work", () => {
    const r = repo();
    assert.equal(dk(r, NEW).status, 0);
    const batch = JSON.stringify([{ type: "bug", priority: "P1", title: "B" }]);
    assert.equal(dk(r, ["add", "--batch", "-"], { input: batch }).status, 0);
    assert.equal(items(r).length, 3);
  });
});

describe("add input decoding", () => {
  test("invalid UTF-8 is refused instead of stored as replacement characters", () => {
    const r = repo();
    const bytes = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]);
    for (const file of ["-", inputFile(r, bytes)]) {
      const out = dk(r, [...NEW, "--body-file", file], { input: bytes });
      assert.notEqual(out.status, 0, out.stdout);
      assert.match(out.json.error.message, /not valid UTF-8/);
    }
    assert.deepEqual(items(r), [`${A}.md`]);
  });

  test("a CRLF body with text is still accepted by add", () => {
    const r = repo();
    const out = dk(r, [...NEW, "--body-file", "-"], { input: "\uFEFFline\r\ntwo\r\n" });
    assert.equal(out.status, 0, out.stdout);
    const text = readItem(r.root, out.json.data.id);
    assert.ok(text.endsWith("# New\n\nline\ntwo\n"), JSON.stringify(text));
  });
});
