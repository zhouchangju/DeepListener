import assert from "node:assert/strict";
import test from "node:test";
import {
  codexQuota,
  geminiQuota,
  geminiReply,
  openCodeReply,
  SubscriptionUnavailable,
} from "./tutor-subscriptions";
import { coachInput, recommendation } from "@deeplistener/coach";

test("subscription checks do not count credits as included use", () => {
  const window = { usedPercent: 35, windowDurationMins: 10080 };
  const data = {
    ordinaryUsageAllowed: true,
    rateLimits: { primary: window, credits: { hasCredits: true } },
  };
  assert.equal(codexQuota(data).text, "本周剩余 65%");
  assert.equal(codexQuota({ ...data, ordinaryUsageAllowed: false }).available, false);
  assert.equal(
    codexQuota({
      ...data,
      rateLimits: { ...data.rateLimits, secondary: { ...window, usedPercent: 100 } },
    }).available,
    false,
  );
  assert.throws(() => codexQuota({ rateLimits: {} }));
  const google = {
    status: "SUCCESS",
    response:
      "Gemini Models\tWeekly Limit Remaining\t20%\t\nGemini Models\tFive Hour Limit Remaining\t0%\t\nClaude and GPT models\tWeekly Limit Remaining\t95%\t",
  };
  assert.equal(geminiQuota(google).available, false);
  assert.throws(() => geminiQuota({ ...google, response: "Gemini Models Weekly Limit Remaining 100%" }));
  assert.throws(() => geminiQuota({ ...google, response: "Unknown" }));
});
test("only final assistant text can become a review", () => {
  const result = { event: "result", result: { status: "SUCCESS", response: "final" } };
  assert.equal(geminiReply("{}\n" + JSON.stringify(result)), "final");
  assert.throws(() => geminiReply('{"event":"init"}'), SubscriptionUnavailable);
  const text = '{"type":"text","part":{"text":"OK"}}';
  assert.equal(openCodeReply('{"type":"reasoning"}\n' + text), "OK");
  assert.throws(() => openCodeReply(text + '\n{"type":"error"}'), SubscriptionUnavailable);
});
test("coding questions require a caller-provided question and an ML4T lesson", () => {
  const data = {
    lessonId: "m01",
    question: "Why does the loop end?",
    source: "A short example",
    attempt: "",
    previous: "",
    mode: "code",
  };
  assert.equal(coachInput.safeParse(data).success, true);
  assert.equal(coachInput.safeParse({ ...data, lessonId: "h01" }).success, false);
  assert.equal(coachInput.safeParse({ ...data, question: " " }).success, false);
  assert.equal(recommendation("code"), "opencodeGo");
  assert.equal(recommendation("review"), "codex");
  assert.equal(recommendation("ask"), "antigravity");
});
