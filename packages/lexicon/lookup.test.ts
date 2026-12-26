import assert from "node:assert/strict";
import test from "node:test";
import { lookup } from "./lookup";

test("the selected course disambiguates a form, including a selection with punctuation", () => {
  assert.equal(lookup("CS6750", " “EVALUATED,” ").entry?.zh, "评估设计的效果");
  assert.equal(lookup("CS7646", "evaluated").entry?.zh, "用测试用例评估程序");
  assert.equal(lookup("CS6750", "computing").entry?.word, "computing");
  assert.equal(lookup("CS7646", "computing").entry?.word, "compute");
  assert.equal(lookup("CS7646", "pandas").entry?.word, "pandas");
});

test("course phrases, supplement terms and general irregular forms are searchable", () => {
  assert.equal(lookup("CS6750", "user  interface").entry?.word, "interface");
  assert.equal(lookup("CS6750", "affordances").entry?.word, "affordance");
  assert.equal(lookup("CS7646", "out‑of‑sample").entry?.course, "CS7646");
  assert.equal(lookup("CS7646", "went").entry?.word, "go");
  assert.equal(lookup("CS6750", "went").entry?.course, undefined);
});

test("a family link opens an entry and retains the path back", () => {
  const result = lookup("CS6750", "interactions");
  assert.equal(result.entry?.word, "interaction");
  assert.ok(result.relatives.some((x) => x.word === "interactivity"));
  assert.ok(lookup("CS6750", "interactivity").relatives.some((x) => x.word === "interaction"));
  assert.equal(lookup("CS6750", "feed").entry?.word, "feed");
  assert.ok(lookup("CS7646", "predicted").relatives.some((x) => x.word === "prediction"));
});

test("misses offer relevant suggestions without inventing definitions", () => {
  assert.ok(lookup("CS6750", "interac").suggestions.includes("interaction"));
  assert.ok(lookup("CS7646", "投资组合").suggestions.includes("portfolio"));
  assert.ok(lookup("CS7646", "the new portfolio").suggestions.includes("portfolio"));
  assert.equal(lookup("CS7646", "xyzzy").entry, undefined);
  assert.deepEqual(lookup("CS6750", " ").suggestions, []);
});

test("advanced reader supplies the meaning and US pronunciation of the selected form", () => {
  const r = lookup("CS6750", "Plausible,");
  assert.match(r.entry?.zh ?? "", /合理/);
  assert.equal(r.ipa, "ˈplɔːzəbəl");
  assert.equal(lookup("CS6750", "guesses").pronounced, "guesses");
  assert.notEqual(lookup("CS6750", "guesses").ipa, lookup("CS6750", "guess").ipa);
  for (const word of [
    "unfamiliar",
    "microwave",
    "keypad",
    "selection",
    "one-minute",
    "algorithms",
    "overfitting",
  ]) {
    const result = lookup("CS7646", word);
    assert.ok(result.entry?.zh && result.ipa, word);
  }
});
