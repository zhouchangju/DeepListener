import type { CoachInput, ToolProps } from "./index";

export const labs = {
  feedback: {
    name: "反馈时序",
    title: "上传时，反馈慢会多点几次？",
    setup:
      "假设上传耗时 1,200 ms。首次点击后，每隔 400 ms 没看到反馈就再点一次。同一时刻先看反馈，重复点击不会重启上传。",
    control: "首次反馈延迟",
    metric: "重复点击次数",
    min: 0,
    max: 1200,
    step: 100,
    base: 600,
    initial: 200,
    format: (value: number) => value + " ms",
  },
  fit: {
    name: "过拟合",
    title: "训练误差降下来，新样本也预测得更准吗？",
    setup:
      "把 x 轴等宽分箱，每箱用训练点的 y 均值预测。合成数据含 16 个训练点和 16 个留出点，留出点只用于检验。",
    control: "分箱数",
    metric: "留出集均方误差",
    min: 0,
    max: 4,
    step: 1,
    base: 2,
    initial: 4,
    format: (value: number) => 2 ** value + " 箱",
  },
  fitts: {
    name: "目标宽度",
    title: "同样远的按钮，指向它需要多久？",
    setup:
      "用 Fitts 定律估算指向时间。起点到目标中心的距离 D 固定为 200 px，改变移动方向上的目标宽度 W。",
    control: "目标宽度 W",
    metric: "预计指向时间",
    min: 10,
    max: 100,
    step: 10,
    base: 40,
    initial: 80,
    format: (value: number) => value + " px",
  },
};

export type Lab = keyof typeof labs;
export type Prediction = "减少" | "不变" | "增加";

function matchLab(text: string): Lab | undefined {
  if (/fitts|费[茨兹]定律|目标宽度|指向时间|target (size|width)|pointing time/i.test(text))
    return "fitts";
  if (
    /overfit|underfit|fitting|regression|holdout|generaliz|bias.variance|拟合|回归|留出|泛化|方差|ml4t|7646/i.test(
      text,
    )
  )
    return "fit";
  if (/feedback|latency|delay|response time|反馈|延迟|响应时间|hci|6750/i.test(text)) return "feedback";
}

export function selectLab(lesson: Pick<ToolProps["lesson"], "course" | "title">, topic = ""): Lab {
  return matchLab(topic) ?? matchLab(lesson.title) ?? (lesson.course === "CS7646" ? "fit" : "feedback");
}

// Each pair occupies one sixteenth of the x axis, at distinct x positions.
export const training: readonly number[] = [3, 1, 4, 2, 6, 8, 5, 7, 8, 6, 9, 7, 4, 2, 5, 3];
export const holdout: readonly number[] = [2, 3, 2, 3, 7, 6, 7, 6, 7, 8, 7, 8, 3, 4, 3, 4];

export function fitBins(power: number) {
  const count = 2 ** power;
  const width = training.length / count;
  const means = Array.from({ length: count }, (_, bin) => {
    const points = training.slice(bin * width, (bin + 1) * width);
    return points.reduce((sum, y) => sum + y, 0) / width;
  });
  const mse = (ys: readonly number[]) =>
    ys.reduce((sum, y, i) => sum + (y - means[Math.floor(i / width)]) ** 2, 0) / ys.length;
  return { means, train: mse(training), test: mse(holdout) };
}

export function observe(lab: Lab, value: number) {
  switch (lab) {
    case "feedback": {
      const retries = [400, 800].filter((time) => time < value);
      return {
        lab,
        value,
        retries,
        score: retries.length,
        display: retries.length + " 次",
        detail: "首次反馈 " + value + " ms，完成 1,200 ms",
        explain:
          "只有反馈晚于重试时刻才会多点一次。提前反馈能减少这类重复操作，上传耗时保持不变。真实用户的重试间隔需要实测。",
      };
    }
    case "fit": {
      const { means, train, test } = fitBins(value);
      return {
        lab,
        value,
        score: test,
        means,
        display: test.toFixed(2),
        detail: "训练集均方误差 " + train.toFixed(2),
        explain:
          "均方误差是预测值与实际值之差的平方的平均值。在这组数据上，16 箱时每箱只有一个训练点。模型能记住每个训练值，却比 4 箱时更难预测留出点。",
      };
    }
    case "fitts": {
      const difficulty = Math.log2(1 + 200 / value);
      const score = 100 + 150 * difficulty;
      return {
        lab,
        value,
        score,
        display: Math.round(score) + " ms",
        detail: "难度指数 " + difficulty.toFixed(2) + " bit",
        explain:
          "这里假设 T = 100 + 150 × log₂(1 + D/W) ms。较宽的目标允许更大的落点误差。系数仅供演示，实际值需要实验标定。",
      };
    }
  }
}

export type Observation = ReturnType<typeof observe>;

export function direction(before: Observation, after: Observation): Prediction {
  return after.score === before.score ? "不变" : after.score < before.score ? "减少" : "增加";
}

export function explainInput(lessonId: string, after: Observation, prediction: Prediction): CoachInput {
  const config = labs[after.lab];
  const before = observe(after.lab, config.base);
  const describe = (point: Observation) =>
    config.control +
    " " +
    config.format(point.value) +
    "，" +
    config.metric +
    " " +
    point.display +
    "，" +
    point.detail;
  return {
    lessonId,
    mode: "ask",
    source: [
      "本地教学示意 · " + config.name,
      config.setup,
      "基准 " + describe(before),
      "本次 " + describe(after),
      after.explain,
    ].join("\n"),
    question: "请结合这组数据解释变化原因和假设的局限，再问我一个可以换参数验证的问题。",
    attempt: "我预测" + config.metric + "会" + prediction + "。",
    previous: "",
  };
}
