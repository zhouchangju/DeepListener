import assert from "node:assert/strict";
import test from "node:test";
import { direction, explainInput, fitBins, labs, observe, selectLab } from "./experiments";

test("specific topic overrides the lesson, unknown topics fall back to title then course", () => {
  const hci = { course: "CS6750", title: "Fitts' law" } as const;
  const trading = { course: "CS7646", title: "Introduction" } as const;
  assert.equal(selectLab(hci, "过拟合"), "fit");
  assert.equal(selectLab(hci, "other"), "fitts");
  assert.equal(selectLab(trading, "feedback"), "feedback");
  assert.equal(selectLab(trading), "fit");
  assert.equal(selectLab({ ...hci, title: "Introduction" }), "feedback");
  assert.equal(selectLab(trading, "<script>throw 1</script>"), "fit");
});

test("feedback at a retry instant prevents that click, including at completion", () => {
  for (const [ms, expected] of [
    [0, 0],
    [400, 0],
    [500, 1],
    [800, 1],
    [900, 2],
    [1200, 2],
  ]) {
    assert.equal(observe("feedback", ms).score, expected);
  }
});

test("training means predict unseen points and show overfitting on the fixed sample", () => {
  assert.deepEqual(fitBins(0), { means: [5], train: 5.5, test: 4.5 });
  assert.deepEqual(fitBins(2), { means: [2.5, 6.5, 7.5, 3.5], train: 1.25, test: 0.25 });
  assert.equal(fitBins(4).train, 0);
  assert.equal(fitBins(4).test, 2.5);
  assert.equal(direction(observe("fit", 2), observe("fit", 4)), "增加");
});

test("Fitts estimates use the given coefficients and decrease as width grows", () => {
  assert.equal(observe("fitts", 40).display, "488 ms");
  assert.equal(direction(observe("fitts", 40), observe("fitts", 100)), "减少");
});

test("each slider setting yields a finite observation and well-scoped explanation request", () => {
  for (const lab of ["feedback", "fit", "fitts"] as const) {
    const config = labs[lab];
    const base = observe(lab, config.base);
    assert.equal(direction(base, base), "不变");
    for (let n = config.min; n <= config.max; n += config.step) {
      const point = observe(lab, n);
      assert.ok(Number.isFinite(point.score));
      const input = explainInput("h01", point, "不变");
      assert.equal(input.lessonId, "h01");
      assert.equal(input.mode, "ask");
      assert.ok(input.source.includes(base.display));
      assert.ok(input.source.includes(point.display));
      assert.ok(input.source.includes(config.format(n)));
      assert.match(input.attempt, /不变/);
      assert.equal(input.previous, "");
    }
  }
});

test("a mistaken prediction stays separate from the actual errors", () => {
  const input = explainInput("m03", observe("fit", 4), "减少");
  assert.equal(input.attempt, "我预测留出集均方误差会减少。");
  assert.match(input.source, /4 箱，留出集均方误差 0.25，训练集均方误差 1.25/);
  assert.match(input.source, /16 箱，留出集均方误差 2.50，训练集均方误差 0.00/);
});
