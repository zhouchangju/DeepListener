import test from "node:test";
import assert from "node:assert/strict";
import { emptyProgress } from "./index";
import { active, checkpoint, forks, merge, parsePrivateFile, transfer } from "./transfer";

test("parallel edits retain both versions after two-way exchange and replay", () => {
  const root = checkpoint("h01", { ...emptyProgress(), notes: "before" }, "desktop")!;
  const a = checkpoint(
    "h01",
    { ...active(root), notes: "A", fields: { "write.1.draft": "desktop draft" } },
    "desktop",
    root,
  )!;
  const b = checkpoint(
    "h01",
    { ...active(root), notes: "B", fields: { "write.1.draft": "mobile draft" } },
    "mobile",
    root,
  )!;
  const merged = merge(a, b);
  assert.equal(merged.added, 1);
  assert.equal(active(merged.history).notes, "A");
  assert.equal(forks(merged.history)[0].progress.fields["write.1.draft"], "mobile draft");
  assert.deepEqual(merge(merged.history, b), { history: merged.history, added: 0 });
  const back = merge(b, merged.history);
  assert.equal(active(back.history).notes, "B");
  assert.equal(forks(back.history)[0].progress.notes, "A");
  assert.deepEqual(merge(merged.history, back.history), { history: merged.history, added: 0 });
});
test("unchanged navigation doesn't create an attempt and a descendant advances its own branch", () => {
  const draft = { ...emptyProgress(), notes: "draft" };
  const one = checkpoint("h01", draft, "mobile")!;
  assert.equal(
    checkpoint("h01", { ...draft, time: 23, paragraph: 1, tab: "read" }, "desktop", one),
    one,
  );
  const two = checkpoint("h01", { ...draft, notes: "done" }, "desktop", one)!;
  assert.equal(merge(one, two).history.head, two.head);
  assert.equal(merge(two, one).history.head, two.head);
  assert.equal(forks(merge(one, two).history).length, 0);
});
test("identity collisions, missing parents, cross-lesson mixing and rewritten first drafts fail closed", () => {
  const p = { ...emptyProgress(), fields: { "read.initial": "original", "read.reviewed": "yes" } };
  const one = checkpoint("m09", p, "desktop")!;
  const copy = structuredClone(one);
  copy.entries[0].progress.notes = "tampered";
  assert.throws(() => merge(one, copy));
  assert.throws(() => merge(one, { ...copy, lesson: "m01" }));
  assert.throws(() => checkpoint("m09", { ...p, fields: {} }, "mobile", one));
  copy.entries[0].parent = crypto.randomUUID();
  assert.throws(() => transfer([copy]));
  assert.throws(() => parsePrivateFile('{"__proto__":{}}'));
  assert.throws(() => transfer([one, one]));
  const file = transfer([one]);
  assert.deepEqual(parsePrivateFile(JSON.stringify(file)), file);
  assert.throws(() => parsePrivateFile(JSON.stringify({ ...file, version: 2 })));
});
