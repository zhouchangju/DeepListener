import assert from "node:assert/strict";
import test from "node:test";
import { emptyProgress } from "@deeplistener/course-kit";
import { progressSchema } from "@deeplistener/course-kit/schema";
import { coachInput, issues } from "./index";
import type { CoachInput, Feedback } from "./index";
import { completeTransfer, dueCount, memoryItems, practiceFor, recheck, remember } from "./memory";

const input: CoachInput = {
  lessonId: "h01",
  mode: "review",
  source: "Two readers used the quick menu on Monday.",
  question: "What did the study show?",
  attempt: "All readers preferred the quick menu.",
  previous: "Earlier private attempt.",
};
const feedback: Feedback = {
  at: Date.UTC(2026, 5, 1, 12),
  provider: "ollama",
  model: "demo",
  issue: "scope",
  quote: "Two readers",
  learnerQuote: "All readers",
  answer: "Private analysis.",
  question: "A private follow-up.",
};
const due = Date.UTC(2026, 5, 8, 12);

function saved(original = input, result = feedback) {
  const progress = { ...emptyProgress(), fields: { original: "preserved" } };
  return progressSchema.parse({ ...progress, ...remember(progress, "exercise-01", original, result) });
}

test("confirmation keeps small verified references and provenance without copying answers", () => {
  const progress = saved();
  assert.equal(progress.fields.original, "preserved");
  const [item] = memoryItems({ h01: progress });
  assert.equal(item.issue, "scope");
  assert.equal(item.quote, feedback.quote);
  assert.equal(item.learnerQuote, feedback.learnerQuote);
  assert.equal(item.provider, feedback.provider);
  assert.equal(item.model, feedback.model);
  assert.equal(item.at, feedback.at);
  const raw = JSON.stringify(progress.fields);
  for (const text of [
    input.source,
    input.attempt,
    input.question,
    input.previous,
    feedback.answer,
    feedback.question,
  ]) {
    assert.ok(!raw.includes(text));
  }
  for (const quote of [input.source, "hallucinated text"]) {
    const redacted = saved(input, { ...feedback, quote, learnerQuote: input.attempt });
    const [entry] = memoryItems({ h01: redacted });
    assert.equal(entry.quote, "");
    assert.equal(entry.learnerQuote, "");
  }
});

test("replayed confirmations preserve the first due date and keep distinct issues", () => {
  const once = saved();
  const again = { ...once, ...remember(once, "exercise-01", input, { ...feedback, at: due }) };
  assert.deepEqual(again, once);
  const distinct = {
    ...again,
    ...remember(again, "exercise-01", input, { ...feedback, issue: "language" }),
  };
  assert.equal(memoryItems({ h01: distinct }).length, 2);
  for (const issue of ["clear", "unknown"] as const) {
    assert.equal(memoryItems({ h01: saved(input, { ...feedback, issue }) }).length, 0);
  }
});

test("each lesson becomes due at exactly 168 hours and only its own delayed practice closes it", () => {
  const h01 = saved();
  const m02 = saved({ ...input, lessonId: "m02" });
  const [item] = memoryItems({ h01 });
  assert.equal(item.dueAt, due);
  assert.equal(dueCount({ h01, m02 }, due - 1), 0);
  assert.equal(dueCount({ h01, m02 }, due), 2);
  assert.deepEqual(completeTransfer(h01, item, due - 1), {});
  assert.deepEqual(completeTransfer(m02, item, due), {});
  const practiced = progressSchema.parse({ ...h01, ...completeTransfer(h01, item, due) });
  assert.equal(dueCount({ h01: practiced, m02 }, due), 1);
  assert.equal(memoryItems({ h01: practiced })[0].practicedAt, due);
  assert.deepEqual(completeTransfer(practiced, item, due + 1), {});
  assert.equal(practiced.fields.original, "preserved");
  assert.equal(dueCount({ h01 }, due), 1);
});

test("bad, duplicate or out-of-lesson imported fields cannot invent due work", () => {
  const progress = saved();
  const [item] = memoryItems({ h01: progress });
  const fields = { ...progress.fields, [item.key + ".copy"]: progress.fields[item.key] };
  assert.equal(dueCount({ h01: { ...progress, fields }, m02: progress }, due), 1);
  for (const invalid of ["{", "null", "[]", '{"issue":"scope"}']) {
    assert.equal(dueCount({ h01: { ...progress, fields: { [item.key]: invalid } } }, due), 0);
  }
});

test("every issue has distinct offline material and rechecks send only the new work", () => {
  const sources = new Set<string>();
  for (const issue of issues) {
    if (issue === "unknown" || issue === "clear") continue;
    const [item] = memoryItems({ h01: saved(input, { ...feedback, issue }) });
    for (const phase of ["mini", "delayed"] as const) {
      const drill = practiceFor(item)[phase];
      assert.ok(!sources.has(drill.source));
      sources.add(drill.source);
      const request = recheck(item, phase, "My independent explanation.");
      assert.deepEqual(coachInput.parse(request), {
        lessonId: "h01",
        mode: "review",
        question: drill.question,
        source: drill.source,
        attempt: "My independent explanation.",
        previous: "",
      });
      assert.equal(coachInput.safeParse(recheck(item, phase, "   ")).success, false);
    }
  }
});

test("a confirmed recheck switches both exercises away from the material just reviewed", () => {
  for (const issue of issues) {
    if (issue === "unknown" || issue === "clear") continue;
    const result = { ...feedback, issue };
    const [original] = memoryItems({ h01: saved(input, result) });
    const request = recheck(original, "delayed", "My attempt.");
    const [next] = memoryItems({ h01: saved(request, result) });
    assert.notEqual(practiceFor(next).mini.source, request.source);
    assert.notEqual(practiceFor(next).delayed.source, request.source);
    const second = recheck(next, "mini", "Another attempt.");
    const [again] = memoryItems({ h01: saved(second, result) });
    assert.notEqual(practiceFor(again).mini.source, second.source);
    assert.notEqual(practiceFor(again).delayed.source, second.source);
  }
});
