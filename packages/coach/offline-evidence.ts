import type { CoachInput, ToolProps } from "./index";

type Lesson = ToolProps["lesson"];
type Fields = ToolProps["progress"]["fields"];
type Location =
  | { kind: "reading" | "line"; number: number }
  | { kind: "clip"; number: number; time: number };

export type Evidence = Location & { text: string; key: string; label: string };

function timestamp(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

function fingerprint(text: string) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

export function lessonEvidence(lesson: Lesson): Evidence[] {
  const rows: Evidence[] = [];
  function add(location: Location, raw: string) {
    const label =
      location.kind === "clip"
        ? `音频 ${timestamp(location.time)}`
        : location.kind === "line"
          ? `讲稿第 ${location.number} 行`
          : `阅读第 ${location.number} 段`;
    const text = raw.trim();
    // A selection must fit CoachInput.source in full, including on unbroken transcript lines.
    for (let offset = 0, part = 1; offset < text.length; part++) {
      let end = Math.min(offset + 6000, text.length);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      const slice = text.slice(offset, end).trim();
      offset = end;
      if (!slice) continue;
      rows.push({
        ...location,
        text: slice,
        label: text.length > 6000 ? `${label} · ${part}` : label,
        key: `coach.offline.${lesson.id}.${location.kind}.${location.number}.${part}.${fingerprint(slice)}`,
      });
    }
  }
  lesson.reading.body
    .trim()
    .split(/\r?\n\s*/)
    .forEach((text, i) => add({ kind: "reading", number: i + 1 }, text));
  if (lesson.timed) {
    lesson.cues.forEach((cue, i) => add({ kind: "clip", number: i + 1, time: cue.startTime }, cue.text));
  } else {
    lesson.transcript.split(/\r?\n/).forEach((text, i) => add({ kind: "line", number: i + 1 }, text));
  }
  return rows;
}

const concepts = [
  ["可供性", "示能性", "允供性", "affordance", "affordances"],
  ["意符", "指示符", "signifier", "signifiers"],
  ["可用性", "易用性", "usability"],
  ["可访问性", "无障碍", "accessibility"],
  ["可发现性", "discoverability"],
  ["用户体验", "user experience", "ux"],
  ["人机交互", "human computer interaction", "hci"],
  ["反馈", "feedback"],
  ["心智模型", "心理模型", "mental model", "mental models"],
  ["认知负荷", "认知负担", "cognitive load"],
  ["原型", "prototype", "prototypes", "prototyping"],
  ["启发式", "heuristic", "heuristics"],
  ["映射", "mapping", "mappings"],
  ["约束", "constraint", "constraints"],
  ["访谈", "interview", "interviews"],
  ["机器学习", "machine learning"],
  ["过拟合", "过度拟合", "overfitting", "overfit", "over fitting"],
  ["欠拟合", "underfitting", "underfit"],
  ["决策树", "decision tree", "decision trees"],
  ["随机森林", "random forest", "random forests"],
  ["强化学习", "reinforcement learning"],
  ["线性回归", "linear regression"],
  ["交叉验证", "cross validation"],
  ["训练集", "training set", "training data"],
  ["测试集", "test set", "test data"],
  ["偏差", "偏置", "bias"],
  ["方差", "variance"],
  ["标准差", "standard deviation"],
  ["波动率", "波动性", "volatility"],
  ["夏普比率", "夏普率", "夏普指数", "sharpe ratio"],
  ["投资组合", "资产组合", "portfolio", "portfolios"],
  ["收益率", "回报率", "收益", "回报", "return", "returns"],
  ["风险", "risk", "risks"],
  ["移动平均线", "移动平均", "均线", "moving average", "moving averages"],
  ["回测", "backtest", "backtesting"],
];

function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function contains(text: string, term: string) {
  return /[\u4e00-\u9fff]/.test(term) ? text.includes(term) : ` ${text} `.includes(` ${term} `);
}

const filler = new Set(
  "a an the this that to of and in on is are what why how do does i can you explain 什么是 是什么 请解释 如何 为什么 和 的".split(
    " ",
  ),
);

export function findEvidence(rows: Evidence[], query: string) {
  if (!query.trim()) return rows;
  const phrase = normalize(query);
  if (!phrase) return [];
  let remaining = phrase;
  const groups: string[][] = [];
  for (const aliases of concepts) {
    const match = aliases.find((word) => contains(remaining, word));
    if (match) {
      groups.push(aliases);
      remaining = remaining.replace(match, " ");
    }
  }
  const words = remaining.match(/[a-z0-9]+|[\u4e00-\u9fff]+/g) ?? [];
  for (const word of new Set(words)) {
    if (!filler.has(word)) groups.push([word]);
  }
  return rows
    .map((row) => {
      const text = normalize(row.text);
      const matches = groups.filter((group) => group.some((word) => contains(text, word))).length;
      return { row, score: contains(text, phrase) ? groups.length + 1 : matches };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ row }) => row);
}

export function recallPrompt(row: Evidence) {
  const text = normalize(row.text);
  const topic = concepts.flat().find((term) => term !== text && contains(text, term));
  if (topic === "feedback") {
    return "What role does feedback play here? Describe a new situation and predict what would change without it.";
  }
  if (topic === "overfitting" || topic === "overfit") {
    return "Describe overfitting in your own words. What would you expect to see on new data, and why?";
  }
  return topic
    ? `Explain “${topic}” as used here in your own words. Give a new example and say why it fits.`
    : `Recall the main point of this ${row.kind === "reading" ? "paragraph" : "passage"}. What detail supports it? Restate both in your own words.`;
}

export function firstExplanation(fields: Fields, row: Evidence, answer: string): Fields | undefined {
  if (
    !answer.trim() ||
    answer.length > 4800 ||
    Object.hasOwn(fields, row.key) ||
    Object.keys(fields).length >= 4096
  )
    return;
  return { ...fields, [row.key]: answer };
}

export function questionFor(
  lessonId: string,
  row: Evidence,
  question: string,
  attempt: string,
): CoachInput {
  return {
    lessonId,
    mode: "ask",
    source: row.text,
    attempt,
    previous: "",
    question:
      question.trim() ||
      `请只依据${row.label}，指出理解这段话的关键线索，再问我一个需要举例才能回答的问题。`,
  };
}
