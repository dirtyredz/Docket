// Command behaviour through real child processes: add, set, link, list, show, index, claim, release.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import { localDate } from "../../../src/core/identity/date.mjs";
import { BLANK_INPUTS, itemText, makeRepo, readItem, runCli } from "../../helpers/repository.mjs";

const A = "dk-aaaaaaaa";
const B = "dk-bbbbbbbb";
const C = "dk-cccccccc";
const repos = [];
const repo = (items) => {
  const r = makeRepo(items);
  repos.push(r);
  return r;
};
after(() => repos.forEach((r) => r.cleanup()));

const dk = (r, ...args) => runCli([...args, "--json", "--repo", r.root]);
const ok = (out) => {
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.equal(out.json.ok, true);
  return out.json.data;
};
const ids = (data) => data.items.map((i) => i.id);

describe("add", () => {
  test("human mode prints the ID and title", () => {
    const r = repo();
    const out = runCli([
      "add",
      "--type",
      "task",
      "--priority",
      "P1",
      "--title",
      "Hi",
      "--repo",
      r.root,
    ]);
    assert.equal(out.status, 0);
    assert.match(out.stdout, /^dk-[0-9a-f]{8} {2}Hi\n$/);
    assert.equal(out.stderr, "");
  });

  test("json data has id, file, revision, all 12 fields and title", () => {
    const r = repo();
    const d = ok(
      dk(r, "add", "--type", "bug", "--priority", "P0", "--title", "Crash", "--area", "cli"),
    );
    const keys = ["id", "file", "revision", "title"];
    keys.push("type", "created", "status", "since", "area", "priority", "rank");
    keys.push("parent", "fixes", "blocked_by", "relates");
    for (const k of keys) assert.ok(k in d, `missing ${k}`);
    assert.equal(d.file, `docs/items/${d.id}.md`);
    assert.equal(d.status, "todo");
    assert.equal(d.created, localDate());
    assert.equal(d.area, "cli");
    assert.ok(readItem(r.root, d.id).includes("# Crash"));
  });

  test("Unicode title round-trips and is stored as UTF-8", () => {
    const r = repo();
    const title = "Ünïcødé ✓ 日本語";
    const { id } = ok(dk(r, "add", "--type", "task", "--priority", "P2", "--title", title));
    assert.equal(ok(dk(r, "show", id)).title, title);
    const bytes = fs.readFileSync(path.join(r.root, "docs", "items", `${id}.md`));
    assert.ok(bytes.toString("utf8").includes(`# ${title}`));
    assert.ok(bytes.includes(Buffer.from("日本語", "utf8")));
  });

  test("--body-file reads a file whose path has spaces", () => {
    const r = repo();
    const file = path.join(r.dir, "body file.md");
    fs.writeFileSync(file, "Line one\n\nLine ü two\n");
    const args = ["add", "--type", "task", "--priority", "P2", "--title", "B", "--body-file", file];
    const { id } = ok(dk(r, ...args));
    assert.equal(ok(dk(r, "show", id)).body, "Line one\n\nLine ü two\n");
  });

  test("--fixes, --blocked-by and --relates are repeatable", () => {
    const r = repo({
      [A]: itemText({ id: A, rank: "b" }),
      [B]: itemText({ id: B, type: "feature", rank: "c" }),
      [C]: itemText({ id: C, rank: "d" }),
    });
    const args = ["add", "--type", "bug", "--priority", "P1", "--title", "X"];
    args.push("--fixes", A, "--fixes", B, "--blocked-by", A, "--blocked-by", C);
    args.push("--relates", B, "--relates", C);
    const d = ok(dk(r, ...args));
    assert.deepEqual(d.fixes, [A, B]);
    assert.deepEqual(d.blocked_by, [A, C]);
    assert.deepEqual(d.relates, [B, C]);
    assert.equal(runCli(["check", "--repo", r.root]).status, 0);
  });
});

describe("add body input", () => {
  const NEW = ["add", "--type", "bug", "--priority", "P1", "--title", "New"];
  const run = (r, args, input) => runCli([...args, "--json", "--repo", r.root], { input });
  const items = (r) => {
    const dir = path.join(r.root, "docs", "items");
    return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  };
  const inputFile = (r, data) => {
    const f = path.join(r.dir, "input.txt");
    fs.writeFileSync(f, data);
    return f;
  };
  const refused = (out) => {
    assert.notEqual(out.status, 0, out.stdout);
    assert.equal(out.json.ok, false);
    assert.match(out.json.error.message, /--allow-empty-body/);
  };

  for (const [name, data] of Object.entries(BLANK_INPUTS)) {
    test(`blank --body-file is refused (stdin and file): ${name}`, () => {
      const r = repo();
      refused(run(r, [...NEW, "--body-file", "-"], data));
      refused(run(r, [...NEW, "--body-file", inputFile(r, data)]));
      assert.deepEqual(items(r), []);
    });
  }

  test("a blank --body value is refused, including a wip add", () => {
    const r = repo();
    refused(run(r, [...NEW, "--body", ""]));
    refused(run(r, [...NEW, "--body", " \t", "--status", "wip"]));
    assert.deepEqual(items(r), []);
  });

  test("a batch with one blank body writes none of the entries", () => {
    const r = repo();
    const batch = JSON.stringify([
      { type: "bug", priority: "P1", title: "One", body: "facts" },
      { type: "bug", priority: "P1", title: "Two", body: " \n" },
    ]);
    const out = run(r, ["add", "--batch", "-"], batch);
    refused(out);
    assert.match(out.json.error.message, /batch\[1\]/);
    assert.deepEqual(items(r), []);
  });

  test("--allow-empty-body allows a blank body on add and batch add", () => {
    const r = repo();
    const flag = "--allow-empty-body";
    ok(run(r, [...NEW, "--body", "", flag]));
    ok(run(r, [...NEW, "--body-file", "-", flag], "\n"));
    const batch = JSON.stringify([{ type: "bug", priority: "P1", title: "B", body: "" }]);
    ok(run(r, ["add", "--batch", "-", flag], batch));
    assert.equal(items(r).length, 3);
  });

  test("add and batch add with no body argument still work", () => {
    const r = repo();
    ok(run(r, NEW));
    const batch = JSON.stringify([{ type: "bug", priority: "P1", title: "B" }]);
    ok(run(r, ["add", "--batch", "-"], batch));
    assert.equal(items(r).length, 2);
  });

  test("invalid UTF-8 is refused instead of stored as replacement characters", () => {
    const r = repo();
    const bytes = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]);
    for (const file of ["-", inputFile(r, bytes)]) {
      const out = run(r, [...NEW, "--body-file", file], bytes);
      assert.notEqual(out.status, 0, out.stdout);
      assert.match(out.json.error.message, /not valid UTF-8/);
    }
    assert.deepEqual(items(r), []);
  });

  test("batch decoding is lenient: a Windows-1252 byte is replaced, a BOM is refused", () => {
    const r = repo();
    const json = '[{"type":"bug","priority":"P1","title":"caf\u00e9","body":"facts"}]';
    const bom = run(r, ["add", "--batch", "-"], `\uFEFF${json}`);
    assert.notEqual(bom.status, 0, bom.stdout);
    assert.match(bom.json.error.message, /not valid JSON/);
    assert.deepEqual(items(r), []);
    const { items: made } = ok(run(r, ["add", "--batch", "-"], Buffer.from(json, "latin1")));
    assert.ok(readItem(r.root, made[0].id).includes("# caf\uFFFD\n"));
  });

  test("a CRLF body with text is still accepted", () => {
    const r = repo();
    const { id } = ok(run(r, [...NEW, "--body-file", "-"], "\uFEFFline\r\ntwo\r\n"));
    const text = readItem(r.root, id);
    assert.ok(text.endsWith("# New\n\nline\ntwo\n"), JSON.stringify(text));
  });
});

describe("set", () => {
  test("a bad enum value is a usage error naming the flag, from core's details.field", () => {
    const r = repo({ [A]: itemText({ id: A }) });
    const before = readItem(r.root, A);
    for (const [flag, value] of [
      ["status", "finished"],
      ["priority", "P9"],
      ["type", "chore"],
    ]) {
      const out = dk(r, "set", A, `--${flag}`, value);
      assert.equal(out.status, 2, flag);
      assert.equal(out.json.error.code, "DOCKET_USAGE");
      assert.match(out.json.error.message, new RegExp(`^--${flag} must be one of `));
    }
    assert.equal(readItem(r.root, A), before);
  });

  test("status change reports changed and sets since to today", () => {
    const r = repo({ [A]: itemText({ id: A }) });
    const d = ok(dk(r, "set", A, "--status", "wip"));
    assert.ok(d.changed.includes("status") && d.changed.includes("since"));
    assert.equal(d.noop, false);
    assert.equal(d.fields.since, localDate());
    assert.match(readItem(r.root, A), new RegExp(`since: ${localDate()}`));
    const human = runCli(["set", A, "--status", "done", "--repo", r.root]);
    assert.match(human.stdout, new RegExp(`^${A}: .*status`));
  });

  test("setting the same value is a noop", () => {
    const r = repo({ [A]: itemText({ id: A }) });
    const before = readItem(r.root, A);
    const d = ok(dk(r, "set", A, "--status", "todo"));
    assert.equal(d.noop, true);
    assert.deepEqual(d.changed, []);
    assert.equal(readItem(r.root, A), before);
  });

  test("--before, --after and --top reorder the list", () => {
    const r = repo({
      [A]: itemText({ id: A, rank: "b" }),
      [B]: itemText({ id: B, rank: "c" }),
      [C]: itemText({ id: C, rank: "d" }),
    });
    assert.deepEqual(ids(ok(dk(r, "list"))), [A, B, C]);
    ok(dk(r, "set", C, "--before", A));
    assert.deepEqual(ids(ok(dk(r, "list"))), [C, A, B]);
    ok(dk(r, "set", C, "--after", B));
    assert.deepEqual(ids(ok(dk(r, "list"))), [A, B, C]);
    ok(dk(r, "set", B, "--top"));
    assert.deepEqual(ids(ok(dk(r, "list"))), [B, A, C]);
  });
});

describe("link", () => {
  test("add and remove list relations, human output lists changes", () => {
    const r = repo({ [A]: itemText({ id: A, rank: "b" }), [B]: itemText({ id: B, rank: "c" }) });
    const add = runCli(["link", A, "--blocked-by", B, "--repo", r.root]);
    assert.equal(add.status, 0);
    assert.match(add.stdout, new RegExp(`${A}: add blocked_by ${B}`));
    assert.match(readItem(r.root, A), new RegExp(`blocked_by: \\[${B}\\]`));
    const rm = ok(dk(r, "link", A, "--blocked-by", B, "--remove"));
    assert.deepEqual(
      rm.changes.map((c) => c.op),
      ["remove"],
    );
    assert.match(readItem(r.root, A), /blocked_by: \[\]/);
  });

  test("relates is symmetric: reverse add is a no-op, remove edits the holder", () => {
    const r = repo({ [A]: itemText({ id: A, rank: "b" }), [B]: itemText({ id: B, rank: "c" }) });
    ok(dk(r, "link", A, "--relates", B));
    const again = ok(dk(r, "link", B, "--relates", A));
    assert.deepEqual(again.changes, []);
    assert.equal(runCli(["link", B, "--relates", A, "--repo", r.root]).stdout, `${B}: no change\n`);
    const rm = ok(dk(r, "link", B, "--relates", A, "--remove"));
    assert.equal(rm.changes[0].storedOn, A);
    assert.match(readItem(r.root, A), /relates: \[\]/);
  });

  test("parent set and --clear-parent", () => {
    const r = repo({ [A]: itemText({ id: A, rank: "b" }), [B]: itemText({ id: B, rank: "c" }) });
    ok(dk(r, "link", B, "--parent", A));
    assert.equal(ok(dk(r, "show", B)).parent, A);
    assert.deepEqual(ok(dk(r, "show", A)).reverse.children, [B]);
    const d = ok(dk(r, "link", B, "--clear-parent"));
    assert.equal(d.changes[0].op, "clear");
    assert.equal(ok(dk(r, "show", B)).parent, "");
  });
});

describe("list", () => {
  const D = "dk-dddddddd";
  const E = "dk-eeeeeeee";
  const fixture = () =>
    repo({
      [A]: itemText({ id: A, rank: "b", priority: "P2", type: "task", status: "todo" }),
      [B]: itemText({ id: B, rank: "c", priority: "P0", type: "bug", status: "wip" }),
      [C]: itemText({ id: C, rank: "d", priority: "P1", type: "feature", status: "done" }),
      [D]: itemText({ id: D, rank: "e", status: "dropped" }),
      [E]: itemText({ id: E, rank: "f", blocked_by: [A] }),
    });

  test("default hides done and dropped; --all shows them", () => {
    const r = fixture();
    assert.deepEqual(ids(ok(dk(r, "list"))), [B, A, E]);
    assert.equal(ok(dk(r, "list", "--all")).total, 5);
  });

  test("status, type, priority and blocked filters", () => {
    const r = fixture();
    assert.deepEqual(ids(ok(dk(r, "list", "--status", "wip"))), [B]);
    assert.deepEqual(ids(ok(dk(r, "list", "--status", "done"))), [C]);
    assert.deepEqual(ids(ok(dk(r, "list", "--type", "bug"))), [B]);
    assert.deepEqual(ids(ok(dk(r, "list", "--priority", "P0"))), [B]);
    assert.deepEqual(ids(ok(dk(r, "list", "--blocked"))), [E]);
    assert.equal(ok(dk(r, "list", "--status", "todo", "--status", "wip")).total, 3);
  });

  test("order is priority, rank, id; same rank is listed and flagged by check", () => {
    const r = repo({
      [C]: itemText({ id: C, rank: "m" }),
      [A]: itemText({ id: A, rank: "m" }),
      [B]: itemText({ id: B, rank: "a", priority: "P3" }),
    });
    assert.deepEqual(ids(ok(dk(r, "list"))), [A, C, B]);
    assert.match(JSON.stringify(dk(r, "check").json), /duplicate-rank/);
  });

  test("is bounded: default 50 of 60, --limit 5, bad limits exit 2", () => {
    const items = {};
    const letter = (n) => String.fromCharCode(97 + n);
    for (let i = 0; i < 60; i++) {
      const id = `dk-${i.toString(16).padStart(8, "0")}`;
      items[id] = itemText({ id, rank: `b${letter(Math.floor(i / 26))}${letter(i % 26)}` });
    }
    const r = repo(items);
    const d = ok(dk(r, "list"));
    assert.equal(d.returned, 50);
    assert.equal(d.items.length, 50);
    assert.equal(d.truncated, true);
    assert.equal(d.total, 60);
    assert.equal(ok(dk(r, "list", "--limit", "5")).items.length, 5);
    assert.equal(dk(r, "list", "--limit", "0").status, 2);
    assert.equal(dk(r, "list", "--limit", "9999").status, 2);
  });

  test("a malformed file lands in data.invalid and list still exits 0", () => {
    const r = repo({ [A]: itemText({ id: A }), "dk-badbad00": "not an item\n" });
    const out = dk(r, "list");
    const d = ok(out);
    assert.equal(d.invalid.length, 1);
    assert.match(d.invalid[0].file, /dk-badbad00/);
    assert.deepEqual(ids(d), [A]);
    assert.equal(out.json.warnings.length, 1);
  });
});

describe("show", () => {
  test("body, revision, reverse relations, blocked flag and claim", () => {
    const r = repo({
      [A]: itemText(
        { id: A, type: "feature", rank: "b" },
        { title: "Target", body: "Hello body\n" },
      ),
      [B]: itemText({ id: B, type: "bug", rank: "c", fixes: [A], blocked_by: [A], parent: A }),
      [C]: itemText({ id: C, rank: "d", relates: [A] }),
    });
    const a = ok(dk(r, "show", A));
    assert.equal(a.body, "Hello body\n");
    assert.match(a.revision, /\S/);
    assert.deepEqual(a.reverse, { children: [B], blocks: [B], fixedBy: [B], relates: [C] });
    assert.equal(a.blocked, false);
    assert.equal(a.claim, null);
    assert.equal(ok(dk(r, "show", B)).blocked, true);
    ok(dk(r, "claim", A));
    const claimed = ok(dk(r, "show", A));
    assert.ok(claimed.claim);
    assert.equal(path.resolve(claimed.claim.worktree), path.resolve(r.root));
  });
});

describe("index", () => {
  test("--json reports stats and a rebuild reparses everything", () => {
    const r = repo({ [A]: itemText({ id: A }), [B]: itemText({ id: B, rank: "c" }) });
    const first = ok(dk(r, "index"));
    assert.equal(first.total, 2);
    assert.equal(first.parsed + first.reused, 2);
    const second = ok(dk(r, "index"));
    assert.equal(second.reused, 2);
    assert.equal(second.parsed, 0);
    assert.equal(ok(dk(r, "index", "--rebuild")).parsed, 2);
  });
});

describe("claim and release", () => {
  test("release from the claiming checkout releases; unclaimed does not", () => {
    const r = repo({ [A]: itemText({ id: A }) });
    const c = ok(dk(r, "claim", A, "--agent", "tester"));
    assert.equal(c.id, A);
    assert.equal(c.claim.agent, "tester");
    assert.equal(c.tookOver, null);
    assert.equal(ok(dk(r, "release", A)).released, true);
    assert.equal(ok(dk(r, "release", A)).released, false);
    assert.equal(runCli(["release", A, "--repo", r.root]).stdout, `${A}: was not claimed\n`);
  });

  test("claiming a missing item is a not-found error", () => {
    const r = repo();
    assert.equal(dk(r, "claim", A).json.error.code, "DOCKET_NOT_FOUND");
  });
});

describe("--expect parity (revision preconditions)", () => {
  const STALE = "0000000000000000";

  test("set with a stale --expect fails even when nothing would change", () => {
    const r = repo({ [A]: itemText({ id: A }) });
    const out = dk(r, "set", A, "--status", "todo", "--expect", STALE);
    assert.equal(out.status, 3);
    assert.equal(out.json.error.code, "DOCKET_CONFLICT");
  });

  test("set with the current --expect reports a no-op", () => {
    const r = repo({ [A]: itemText({ id: A }) });
    const shown = ok(dk(r, "show", A));
    const data = ok(dk(r, "set", A, "--status", "todo", "--expect", shown.revision));
    assert.equal(data.noop, true);
  });

  test("link with a stale --expect fails even when the relation already exists", () => {
    const r = repo({
      [A]: itemText({ id: A, relates: [B] }),
      [B]: itemText({ id: B, rank: "b" }),
    });
    const out = dk(r, "link", A, "--relates", B, "--expect", STALE);
    assert.equal(out.status, 3);
    assert.equal(out.json.error.code, "DOCKET_CONFLICT");
  });
});

describe("notes in list and show (0.6.0)", () => {
  const D = "dk-dddddddd";
  const R1 = "2026-10-05T10:00:00.000Z";
  const R2 = "2026-10-05T10:00:01.000Z";
  const R3 = "2026-10-05T10:00:02.000Z";
  const withNotes = (fields, ...notes) =>
    itemText(fields, {
      title: "Noted",
      body: `Facts.\n\n## Notes\n\n${notes.map(([ref, st, au, tx]) => `### ${ref} · ${st} · ${au}\n\n${tx}\n`).join("\n")}`,
    });
  const fixture = () =>
    repo({
      [A]: withNotes(
        { id: A, rank: "b", status: "todo", type: "task", priority: "P2" },
        [R1, "open", "owner", "one"],
        [R2, "open", "agent", "two"],
      ),
      [B]: itemText({ id: B, rank: "c", status: "wip", type: "bug", priority: "P0" }),
      [C]: withNotes({ id: C, rank: "d", status: "wip", type: "bug", priority: "P1" }, [
        R1,
        "resolved",
        "owner",
        "closed one",
      ]),
      [D]: withNotes({ id: D, rank: "e", status: "done", type: "task", priority: "P1" }, [
        R3,
        "open",
        "owner",
        "left open on a done item",
      ]),
    });

  test("--notes open keeps only items with at least one open note; default view hides done", () => {
    const r = fixture();
    assert.deepEqual(ids(ok(dk(r, "list", "--notes", "open"))), [A]);
    assert.deepEqual(ids(ok(dk(r, "list", "--notes", "open", "--all"))), [D, A]);
  });

  test("--notes open intersects status, type and priority filters", () => {
    const r = fixture();
    assert.deepEqual(ids(ok(dk(r, "list", "--notes", "open", "--status", "wip"))), []);
    assert.deepEqual(ids(ok(dk(r, "list", "--notes", "open", "--status", "todo"))), [A]);
    assert.deepEqual(ids(ok(dk(r, "list", "--notes", "open", "--type", "bug"))), []);
    assert.deepEqual(ids(ok(dk(r, "list", "--notes", "open", "--priority", "P2"))), [A]);
    assert.deepEqual(ids(ok(dk(r, "list", "--notes", "open", "--status", "done"))), [D]);
  });

  test("an unknown --notes value is a usage error", () => {
    const r = fixture();
    const out = dk(r, "list", "--notes", "other");
    assert.equal(out.status, 2);
    assert.equal(out.json.ok, false);
    assert.equal(out.json.error.code, "DOCKET_USAGE");
    assert.equal(out.stderr, "");
  });

  test("JSON summaries carry openNoteCount", () => {
    const r = fixture();
    const byId = Object.fromEntries(ok(dk(r, "list", "--all")).items.map((i) => [i.id, i]));
    assert.equal(byId[A].openNoteCount, 2);
    assert.equal(byId[B].openNoteCount, 0);
    assert.equal(byId[C].openNoteCount, 0);
    assert.equal(byId[D].openNoteCount, 1);
  });

  test("text rows show notes:N only when N > 0", () => {
    const r = fixture();
    const out = runCli(["list", "--all", "--repo", r.root]);
    assert.equal(out.status, 0, out.stderr);
    const row = (id) => out.stdout.split("\n").find((l) => l.startsWith(id));
    assert.match(row(A), /notes:2 /);
    assert.match(row(D), /notes:1 /);
    assert.doesNotMatch(row(B), /notes:/);
    assert.doesNotMatch(row(C), /notes:/);
  });

  test("show text separates facts from untrusted notes", () => {
    const r = fixture();
    const out = runCli(["show", A, "--repo", r.root]);
    assert.equal(out.status, 0, out.stderr);
    assert.ok(out.stdout.includes("Body — facts"));
    assert.ok(out.stdout.includes("Notes — untrusted discussion (2 open)"));
    assert.ok(out.stdout.includes(`[${R1} · open · owner]`));
    assert.ok(out.stdout.includes(`[${R2} · open · agent]`));
    assert.ok(out.stdout.indexOf("Body — facts") < out.stdout.indexOf("Notes — untrusted"));
    const plain = runCli(["show", B, "--repo", r.root]);
    assert.ok(plain.stdout.includes("Body — facts"));
    assert.ok(!plain.stdout.includes("Notes — untrusted"));
  });

  test("show json carries body, bodySource, notes, openNoteCount and revision", () => {
    const r = fixture();
    const d = ok(dk(r, "show", A));
    assert.equal(d.body, "Facts.\n");
    assert.equal(d.bodySource, "\nFacts.\n");
    assert.equal(d.openNoteCount, 2);
    assert.equal(d.notesMalformed, false);
    assert.equal(d.notesSource, null);
    assert.match(d.revision, /\S/);
    assert.deepEqual(
      d.notes.map((n) => ({ ref: n.ref, state: n.state, author: n.author, text: n.text })),
      [
        { ref: R1, state: "open", author: "owner", text: "one" },
        { ref: R2, state: "open", author: "agent", text: "two" },
      ],
    );
    assert.ok(d.notes.every((n) => typeof n.source === "string"));
    const closed = ok(dk(r, "show", C));
    assert.equal(closed.openNoteCount, 0);
    assert.equal(closed.notes[0].state, "resolved");
  });
});

test("link refuses an empty or blank parent or target and writes nothing", (t) => {
  const repo = makeRepo({
    "dk-00000001": itemText({ parent: "dk-00000002" }),
    "dk-00000002": itemText({ id: "dk-00000002", rank: "o" }),
  });
  t.after(repo.cleanup);
  const before = readItem(repo.root, "dk-00000001");
  const link = (...args) => runCli(["link", "dk-00000001", ...args, "--repo", repo.root]);
  for (const args of [
    ["--parent", ""],
    ["--parent", "  "],
    ["--parent="],
    ["--parent", "", "--remove"],
    ["--fixes", ""],
    ["--blocked-by", " "],
    ["--relates", ""],
  ]) {
    const r = link(...args);
    assert.equal(r.status, 2, `${args.join("|")}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /is empty/);
  }
  assert.equal(readItem(repo.root, "dk-00000001"), before);
  assert.equal(link("--clear-parent").status, 0);
  assert.match(readItem(repo.root, "dk-00000001"), /^parent:$/m);
});
