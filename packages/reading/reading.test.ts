import assert from "node:assert/strict";
import test from "node:test";
import { paragraphs, relatedCue, reviewSections } from "./reading";

test("paragraphs keep inline code and ignore blank lines in a Windows export", () => {
  assert.deepEqual(paragraphs("First.\r\n \r\nUse `axis=0`.\r\n"), ["First.", "Use `axis=0`."]);
});

test("review keeps the introduction, quoted sentences and final self-check in order", () => {
  assert.deepEqual(reviewSections("总评\n\n### First.\n\n解析一\n\n### Second.\n\n解析二\n\n自查"), {
    intro: ["总评"],
    sentences: [{ quote: "First.", notes: ["解析一"] }, { quote: "Second.", notes: ["解析二", "自查"] }],
  });
});

test("audio prefers local lexical evidence over cue order and repeated keywords", () => {
  const generic = { startTime: 0, endTime: 3, text: "Here we have a model, a model and another model." };
  const relevant = { startTime: 90, endTime: 95, text: "Compare the training error against February observations." };
  const passage = "The model has a lower training error but fits February observations poorly.";
  assert.equal(relatedCue(passage, [generic]), undefined);
  assert.equal(relatedCue(passage, [generic, relevant]), relevant);
  assert.equal(relatedCue(passage, [{ ...relevant, startTime: 0 }])?.startTime, 0);
  assert.equal(relatedCue("The training error fell.", [relevant]), undefined);
  assert.equal(relatedCue("Training error fell. " + "A long unrelated explanation. ".repeat(5) + "February.", [relevant]), undefined);
});
