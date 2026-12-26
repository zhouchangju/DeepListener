import { strict as assert } from "node:assert";
import { test } from "node:test";
import { coachInput, type ToolProps } from "./index";
import {
  findEvidence,
  firstExplanation,
  lessonEvidence,
  questionFor,
  recallPrompt,
} from "./offline-evidence";

const lesson: ToolProps["lesson"] = {
  id: "h01",
  code: "1",
  title: "Practice",
  course: "CS6750",
  duration: 90,
  workshop: 1,
  mediaAvailable: true,
  timed: true,
  cues: [
    { text: "Feed the bird.", startTime: 0, endTime: 3 },
    { text: "Feedback explains the result.", startTime: 64.7, endTime: 66 },
  ],
  transcript: "Duplicate transcript that must stay out",
  reading: {
    title: "Practice",
    body: "An affordance enables an action.\n\nSignals make actions visible.",
    prompt: "Private prompt",
    review: "Private key",
  },
  writing: { title: "Practice", body: "Other text", prompt: "Task", review: "Other key" },
};

test("only the current reading and timed clips are searchable, with exact playback positions", () => {
  const rows = lessonEvidence(lesson);
  assert.deepEqual(
    rows.map((row) => row.text),
    [
      "An affordance enables an action.",
      "Signals make actions visible.",
      "Feed the bird.",
      "Feedback explains the result.",
    ],
  );
  const [clip] = findEvidence(rows, "什么是反馈？");
  assert.ok(clip.kind === "clip");
  assert.equal(clip.time, 64.7);
  assert.match(clip.label, /01:04/);
  assert.deepEqual(
    findEvidence(rows, "feed").map((row) => row.text),
    ["Feed the bird."],
  );
  assert.equal(findEvidence(rows, "示能性")[0].text, rows[0].text);
  assert.deepEqual(findEvidence(rows, "unrelated"), []);
  assert.deepEqual(findEvidence(rows, "???"), []);
  assert.deepEqual(findEvidence(rows, "  "), rows);
});

test("untimed transcripts retain original line numbers without invented playback", () => {
  const rows = lessonEvidence({
    ...lesson,
    timed: false,
    cues: [],
    transcript: "Overfitting hurts generalization.\r\n\r\nUse cross-validation.\nPortfolio risk rises.",
  });
  const [line] = findEvidence(rows, "交叉验证");
  assert.equal(line.kind, "line");
  assert.equal(line.number, 3);
  assert.equal("time" in line, false);
  assert.match(findEvidence(rows, "过拟合")[0].text, /Overfitting/);
  assert.match(findEvidence(rows, "投资组合 风险")[0].text, /Portfolio/);
  assert.deepEqual(
    lessonEvidence({
      ...lesson,
      timed: false,
      cues: [],
      transcript: " ",
      reading: { ...lesson.reading, body: " " },
    }),
    [],
  );
});

test("save each explanation once, preserving other progress even for duplicate text", () => {
  const [a, b] = lessonEvidence({ ...lesson, reading: { ...lesson.reading, body: "Same\nSame" } });
  const before = { prior: "intact" };
  assert.equal(firstExplanation(before, a, "   "), undefined);
  const first = firstExplanation(before, a, "My own words");
  assert.ok(first);
  assert.equal(firstExplanation(first, a, "Overwrite"), undefined);
  const second = firstExplanation(first, b, "Different reasoning");
  assert.ok(second);
  assert.equal(second[a.key], "My own words");
  assert.equal(second[b.key], "Different reasoning");
  assert.equal(second.prior, "intact");
  assert.deepEqual(before, { prior: "intact" });
});

test("retrieval prompts hide the passage and handoff contains the chosen source only", () => {
  const [row] = findEvidence(lessonEvidence(lesson), "反馈");
  const prompt = recallPrompt(row);
  assert.match(prompt, /feedback/i);
  assert.ok(!prompt.includes(row.text));
  const input = questionFor(lesson.id, row, "What does this imply?", "My interpretation");
  assert.deepEqual(coachInput.parse(input), {
    lessonId: "h01",
    mode: "ask",
    source: "Feedback explains the result.",
    question: "What does this imply?",
    attempt: "My interpretation",
    previous: "",
  });
  assert.match(questionFor(lesson.id, row, "", "").question, /01:04/);
});

test("long evidence fits the shared handoff without discarding its tail or splitting emoji", () => {
  const body = "a".repeat(5999) + "🌿remaining text";
  const rows = lessonEvidence({ ...lesson, reading: { ...lesson.reading, body } }).filter(
    (row) => row.kind === "reading",
  );
  assert.equal(rows.map((row) => row.text).join(""), body);
  assert.equal(rows[1].text, "🌿remaining text");
  for (const row of rows) assert.ok(coachInput.safeParse(questionFor(lesson.id, row, "", "")).success);
});

test("short prompts do not disclose a one-word source and full progress keeps the original fields", () => {
  const [row] = lessonEvidence({ ...lesson, reading: { ...lesson.reading, body: "feedback" } });
  assert.doesNotMatch(recallPrompt(row), /feedback/i);
  const full = Object.fromEntries(Array.from({ length: 4096 }, (_, i) => [String(i), "original"]));
  assert.equal(firstExplanation(full, row, "Another answer"), undefined);
  assert.equal(Object.keys(full).length, 4096);
  assert.equal(firstExplanation({}, row, "a".repeat(4801)), undefined);
});
