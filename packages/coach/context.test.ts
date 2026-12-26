import assert from "node:assert/strict";
import test from "node:test";
import { emptyProgress, type Lesson, type Progress } from "@deeplistener/course-kit";
import hci from "../writing/hci-workshop.json";
import ml4t from "../writing/ml4t-workshop.json";
import { resolveContext } from "./context";

const lesson: Lesson = {
  course: "CS6750",
  id: "h01",
  code: "01",
  title: "Practice",
  duration: 60,
  mediaAvailable: true,
  timed: false,
  cues: [],
  workshop: 2,
  transcript: "First. Second. Third. Fourth. Fifth. Sixth.",
  reading: {
    title: "Short text",
    body: "One.\r\n \r\nTwo.",
    prompt: "Explain the result.",
    review: "PRIVATE explanation",
  },
  variants: { easy: "Easy first.\n\nEasy last.", advanced: "Advanced.", zh: "中文。" },
  writing: {
    title: "A case",
    body: "Case evidence.",
    prompt: "Write a summary.",
    review: "PRIVATE answer",
  },
};

function progress(fields: Progress["fields"] = {}): Progress {
  return {
    ...emptyProgress(),
    notes: "PRIVATE notes",
    cards: [{ id: "x", text: "PRIVATE card", note: "PRIVATE annotation", created: 0, due: 0, reps: 1 }],
    fields: {
      "coach.misc": "PRIVATE comment",
      "write.CS6750.h01.lesson.0.draft": "PRIVATE draft",
      ...fields,
    },
  };
}

test("watch follows the last overlapping cue and its neighbors, even with an unrelated lookup", () => {
  const timed = {
    ...lesson,
    timed: true,
    cues: ["outside", "previous", "current", "next", "distant"].map((text, i) => ({
      text,
      startTime: i * 10,
      endTime: i * 10 + (i === 1 ? 11 : 5),
    })),
  };
  const at = (time: number) => resolveContext(timed, { ...progress(), time }, "watch", "distant");
  const context = at(20.5);
  assert.match(context.source, /20\.5s[\s\S]*previous[\s\S]*current[\s\S]*next/);
  assert.doesNotMatch(JSON.stringify(context), /outside|distant|PRIVATE/);
  assert.equal(context.taskId, at(24).taskId);
  assert.notEqual(context.taskId, at(30).taskId);
  assert.match(at(28).source, /附近字幕[\s\S]*current[\s\S]*next/);
  assert.doesNotMatch(at(28).source, /previous/);
});

test("untimed rows follow the player's sentence splitting and never imply a time", () => {
  const hit = resolveContext(lesson, { ...progress(), time: 58 }, "watch", "FIFTH");
  assert.match(hit.source, /无时间戳[\s\S]*4 至 6 行[\s\S]*Fourth[\s\S]*Fifth[\s\S]*Sixth/);
  assert.doesNotMatch(hit.source, /58|First/);
  const fallback = resolveContext(lesson, progress(), "watch", "PRIVATE");
  assert.match(fallback.source, /1 至 3 行[\s\S]*First[\s\S]*Third/);
  assert.doesNotMatch(fallback.source, /PRIVATE|Fourth/);
});

test("read uses the displayed variant and cursor, preserves assistance and only passes locked work", () => {
  const p = progress({
    "read.level": "easy",
    "read.position.easy": "99",
    "read.initial": "I saw two.",
    "read.revised": "I counted two.",
    "read.reviewed": "no",
  });
  const easy = resolveContext(lesson, p, "read", "");
  assert.match(easy.source, /easy[\s\S]*第 2 段[\s\S]*Explain the result[\s\S]*Easy last/);
  assert.doesNotMatch(JSON.stringify(easy), /PRIVATE|Easy first|Two\.|I saw|I counted/);
  assert.equal(easy.assisted, true);
  p.fields["read.reviewed"] = "yes";
  p.fields["read.level"] = "standard";
  p.fields["read.assisted"] = "yes";
  p.paragraph = 1;
  const standard = resolveContext(lesson, p, "read", "");
  assert.match(standard.source, /standard[\s\S]*Two\./);
  assert.doesNotMatch(JSON.stringify(standard), /PRIVATE|One\.|Easy last/);
  assert.equal(standard.assisted, true);
  assert.equal(standard.attempt, "I saw two.");
  assert.equal(standard.revision, "I counted two.");
  p.fields["read.revised"] = " I saw two. ";
  assert.equal(resolveContext(lesson, p, "read", "").revision, "");
  p.fields["read.initial"] = "123";
  assert.equal(resolveContext(lesson, p, "read", "").attempt, "");
});

test("case preserves instructions and the locked first answer, never the draft or model review", () => {
  const id = "write.CS6750.h01.lesson.0";
  const p = progress({ [id + ".first"]: "Not enough", [id + ".retry"]: "A revised line." });
  const before = resolveContext(lesson, p, "write", "");
  assert.match(before.source, /独立写作[\s\S]*Write a summary[\s\S]*A case[\s\S]*Case evidence/);
  assert.doesNotMatch(JSON.stringify(before), /PRIVATE|Not enough|A revised line/);
  p.fields[id + ".first"] = "My first line.";
  const locked = resolveContext(lesson, p, "write", "");
  assert.equal(locked.attempt, "My first line.");
  assert.equal(locked.revision, "A revised line.");
  assert.equal(locked.taskId, before.taskId);
  p.fields[id + ".retry"] = " My first line. ";
  assert.equal(resolveContext(lesson, p, "write", "").revision, "");
});

test("sentence cursor spans patterns and excludes the frame, exemplar and other answers", () => {
  const group = "write.CS6750.h01.6.sentence";
  const p = progress({
    "write.CS6750.h01.mode": "sentence",
    "write.CS6750.h01.unit": "6",
    [group + ".cursor"]: "4",
    [group + ".3.first"]: "PRIVATE other submission",
    [group + ".4.first"]: "My selected answer.",
    [group + ".4.draft"]: "PRIVATE early response",
    "read.initial": "PRIVATE reading response",
    "read.reviewed": "yes",
  });
  const result = resolveContext(lesson, p, "write", "");
  const pattern = hci[5].patterns[1];
  const [prompt, answer] = pattern.pairs[1];
  assert.ok(result.source.includes(prompt));
  assert.match(result.source, /用英文表达这句话/);
  assert.ok(!result.source.includes(answer) && !result.source.includes(pattern.frame));
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|Case evidence/);
  assert.equal(result.attempt, "My selected answer.");
  assert.equal(result.revision, "");
  p.fields[group + ".cursor"] = "999";
  const fallback = resolveContext(lesson, p, "write", "");
  assert.ok(fallback.source.includes(hci[5].patterns[0].pairs[0][0]));
  assert.notEqual(result.taskId, fallback.taskId);
  assert.equal(fallback.attempt, "");
});

test("paragraph includes the selected ML4T prompt and every chart cell in order", () => {
  const p = progress({
    "write.CS7646.m01.mode": "paragraph",
    "write.CS7646.m01.unit": "6",
    "write.CS7646.m01.6.paragraph.cursor": "2",
    "write.CS7646.m01.6.sentence.2.first": "PRIVATE unrelated answer",
  });
  const result = resolveContext(
    { ...lesson, id: "m01", course: "CS7646", writing: null },
    p,
    "write",
    "",
  );
  const { brief, chart, prompts } = ml4t[5];
  const table = [chart.columns, ...chart.rows].map((row) => row.join(" | ")).join("\n");
  for (const part of [brief, chart.caption, table, prompts[2][0], "结合背景和数据，用英文写一段话"]) {
    assert.ok(result.source.includes(part));
  }
  assert.ok(!result.source.includes(prompts[2][1]));
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
});

test("review cannot expose personal notes, cards, draft content or answers", () => {
  const result = resolveContext(
    lesson,
    progress({ "read.initial": "PRIVATE response", "read.reviewed": "yes" }),
    "review",
    "",
  );
  assert.match(result.source, /Short text/);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
});

test("large excerpts fit the request and keep the task and active cue identifiable", () => {
  const huge = "x".repeat(12000);
  const large = {
    ...lesson,
    reading: { ...lesson.reading, body: huge },
    writing: { ...lesson.reading, body: huge },
    timed: true,
    cues: [
      { startTime: 0, endTime: 2, text: huge },
      { startTime: 2, endTime: 4, text: "Active." },
    ],
  };
  for (const tab of ["read", "write", "watch", "review"] as const) {
    const result = resolveContext(large, { ...progress(), time: 3 }, tab, "");
    assert.ok(result.source.length > 0 && result.source.length <= 6000);
    assert.ok(result.taskId.length > 0 && result.taskId.length <= 70);
    assert.ok(result.source.includes(tab === "watch" ? "Active." : lesson.reading.prompt));
  }
});
