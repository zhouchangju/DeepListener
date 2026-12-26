import assert from "node:assert/strict";
import test from "node:test";
import { emptyProgress } from "@deeplistener/course-kit";
import {
  active,
  checkpoint,
  merge,
  parsePrivateFile,
  transfer,
} from "@deeplistener/course-kit/transfer";
import { inbox, saveTicket } from "./exchange";
import type { CoachInput, Feedback } from "./index";
const input: CoachInput = {
  lessonId: "h01",
  mode: "ask",
  source: "All four users completed the task.",
  question: "Can I infer ease?",
  attempt: "",
  previous: "",
};
const feedback: Feedback = {
  provider: "ollama",
  model: "test-only",
  at: 8,
  answer: "No timing observation.",
  issue: "unknown",
  quote: "All four users",
  learnerQuote: "",
  question: "",
};
test("a mobile question gets one reply on desktop and survives an idempotent return", () => {
  const fields = saveTicket({}, "practice", input);
  const outgoing = checkpoint("h01", { ...emptyProgress(), fields }, "mobile")!;
  const file = parsePrivateFile(JSON.stringify(transfer([outgoing])));
  if (file.kind !== "deeplistener.attempts") throw Error("Expected records");
  const mobile = file.histories[0];
  const question = inbox(active(mobile).fields, "h01")[0];
  const replied = saveTicket(fields, "practice", question.input, feedback, question);
  const back = checkpoint("h01", { ...emptyProgress(), fields: replied }, "desktop", mobile)!;
  const once = merge(mobile, back).history;
  assert.equal(merge(once, back).added, 0);
  const saved = inbox(active(once).fields, "h01");
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].feedback, feedback);
  assert.deepEqual(inbox(replied, "m09"), []);
});
test("corrupt imported notes and invalid provider names stay out of the inbox", () => {
  const data = saveTicket({}, "practice", input, feedback);
  const [k, v] = Object.entries(data)[0];
  assert.equal(inbox({ [k]: "{" }, "h01").length, 0);
  assert.equal(inbox({ [k]: v.replace("ollama", "other") }, "h01").length, 0);
});

test("saving twice keeps one reply and imported quotes must match the original request", () => {
  const data = saveTicket({}, "practice", input, feedback);
  const repeated = saveTicket(data, "practice", input, feedback);
  assert.deepEqual(repeated, data);
  const [key, value] = Object.entries(data)[0];
  const row = JSON.parse(value);
  row.feedback.quote = "never said";
  assert.deepEqual(inbox({ [key]: JSON.stringify(row) }, "h01"), []);
});

test("independent reviews retain both providers even when the first ticket was reopened", () => {
  const first = saveTicket({}, "study", input, { ...feedback, provider: "codex" });
  const reopened = inbox(first, "h01")[0];
  const both = saveTicket(first, "study", input, { ...feedback, provider: "antigravity" }, reopened);
  assert.deepEqual(
    inbox(both, "h01")
      .map((t) => t.feedback?.provider)
      .sort(),
    ["antigravity", "codex"],
  );
});
