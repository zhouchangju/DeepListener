import type { LessonSummary, Progress, Tab } from "@deeplistener/course-kit";
import {
  actions,
  addDays,
  allEvidence,
  bookSchema,
  emptyBook,
  entries,
  revision,
  today,
  type Book,
  type Receipt,
  type Task,
} from "@deeplistener/course-kit/plan";
import type { CoachInput } from "./index";

// Editorial connections between lessons, not an inferred prerequisite graph.
const paths = [
  ["HCI · 人与界面", "人的能力怎样影响心智模型、直接操作和反馈设计？", "h03 h05 h02 h01 h04"],
  ["HCI · 从需求到评估", "从观察任务到验证原型，每一步提供了什么证据？", "h06 h08 h19 h09 h10"],
  ["HCI · 研究方法", "研究伦理怎样约束方法选择和迭代开发？", "h17 h18 h08 h20 h21"],
  ["HCI · 认知与环境", "把分析对象从个人扩大到协作系统，哪些设计假设会变？", "h14 h05 h07 h15 h16"],
  ["HCI · 应用与迁移", "同一种交互思路换到别的领域，适用条件有什么变化？", "h13 h22 h23 h24 h26"],
  ["HCI · 课程脉络", "哪些问题引出了这门课？回顾后还想验证什么？", "h12 h11 h13 h25 h27"],
  ["ML4T · 数据与分布", "多组观测值怎样变成可以比较的统计量与图形？", "m01 m02 m03 m04 m06"],
  ["ML4T · 时间序列", "缺失值的处理会怎样影响时间序列的解释？", "m24 m05 m27 m04"],
  ["ML4T · 模型评估", "换一种学习器后，怎样公平地检验预测表现？", "m08 m16 m10 m09"],
  ["ML4T · 优化目标", "选什么指标做目标，会怎样改变组合的选择？", "m07 m12 m13 m29"],
  ["ML4T · 市场假设", "交易机制和市场假设怎样影响模拟结果的解读？", "m18 m21 m25 m23 m26"],
  ["ML4T · 收益与风险", "公司估值、风险暴露和主动管理分别解释什么？", "m19 m20 m22 m28"],
  ["ML4T · 强化学习", "从导航到策略学习，状态、动作和奖励怎样变化？", "m30 m31 m32 m33 m34"],
  ["ML4T · 行业视角", "比较课程导论与行业案例，哪些约束来自实际工作？", "m11 m14 m15 m17 m36"],
  ["ML4T · 交易工具", "用模拟器描述不同合约，需要保留哪些交易条件？", "m18 m35 m26"],
];

export function conceptPaths(rows: LessonSummary[]) {
  const catalog = new Map(rows.map((row) => [row.id, row]));
  return paths
    .map(([name, question, ids]) => {
      const keys = ids.split(" ");
      const lessons = keys.flatMap((id) => catalog.get(id) ?? []);
      return { name, question, lessons, total: keys.length };
    })
    .filter((group) => group.lessons.length);
}

export function weeklyCounts(events: Receipt[], start: string, end: string) {
  const recent = events.filter((r) => r.date >= start && r.date <= end);
  const count = (kind: Receipt["kind"], signal?: Receipt["signal"]) =>
    recent.filter((r) => r.kind === kind && (!signal || r.signal === signal)).length;
  return {
    days: new Set(recent.map((r) => r.date)).size,
    lessons: new Set(recent.map((r) => r.lesson)).size,
    watch: count("watch"),
    read: count("read"),
    assisted: count("read", "assisted"),
    write: count("write"),
    rewrite: count("rewrite"),
    review: count("review"),
    again: count("review", "again"),
  };
}

export function recapInput(lessonId: string, c: ReturnType<typeof weeklyCounts>): CoachInput {
  return {
    lessonId,
    mode: "recap",
    source: [
      `近七天本机课程的练习记录，涉及 ${c.days} 天、${c.lessons} 讲。`,
      c.watch && `精听自报 ${c.watch} 次`,
      c.read && `精读自测 ${c.read} 次` + (c.assisted ? `（其中辅助阅读 ${c.assisted} 次）` : ""),
      c.write && `英文首稿 ${c.write} 次`,
      c.rewrite && `读写修订 ${c.rewrite} 次`,
      c.review && `复习 ${c.review} 次` + (c.again ? `（其中仍有疑问 ${c.again} 次）` : ""),
    ]
      .filter(Boolean)
      .join(" "),
    question:
      "只根据这些计数说明一项观察，并建议一次不借助提示的短练习。不要推断掌握程度、正确率或具体错因。",
    attempt: "",
    previous: "",
  };
}

type Step = { row: LessonSummary; tab: Tab; reason: string; task: Task; existing: boolean };

function suggest(
  rows: LessonSummary[],
  byId: Record<string, Progress>,
  book: Book,
  events: Receipt[],
  now: number,
): Step | undefined {
  const date = today(new Date(now));
  const active = book.goals.filter((g) => !g.archived).flatMap((g) => entries(g, book, events));
  const recorded = new Set(events.map((r) => r.lesson + ":" + r.kind));
  for (const t of active) if (t.manual) recorded.add(t.lesson + ":" + t.kind);
  const has = (row: LessonSummary, tab: Tab) => recorded.has(row.id + ":" + tab);
  const due = rows.find((row) => byId[row.id]?.cards.some((c) => c.due <= now));
  if (!due) {
    const pending = active
      .filter((t) => !t.done && t.date <= date && (t.kind === "read" || t.kind === "write"))
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const task of pending) {
      const row = rows.find((r) => r.id === task.lesson);
      if (row && (task.kind === "read" || task.kind === "write")) {
        return {
          row,
          task,
          tab: task.kind,
          existing: true,
          reason: "这是计划中已到期的读写任务。先独立作答，再对照参考。",
        };
      }
    }
  }
  const draft = rows.find((row) => has(row, "read") && !has(row, "write"));
  const fresh = rows.find((row) => !has(row, "read"));
  const row = due ?? draft ?? fresh ?? rows[0];
  if (!row) return;
  const tab = due ? "review" : draft ? "write" : "read";
  const repeat = has(row, tab);
  const reason = due
    ? "有卡片已到期。先凭记忆解释，再翻看原句并自评。"
    : draft
      ? events.some((r) => r.lesson === row.id && r.kind === "read" && r.signal === "assisted")
        ? "这讲自测用过辅助阅读。收起提示，先独立写一份英文首稿，再核对。"
        : "精读已有提交或勾选，写作还没有。先独立写一份英文首稿，再对照参考。"
      : fresh
        ? "尚无精读自测记录。读完收起原文，独立写下核心观点。"
        : "读写已有提交或勾选。隔一段时间再用一个新例子解释本讲概念，最后回原文核对。";
  // A guided task would instantly inherit a previous receipt on a repeat.
  const task: Task = {
    id: repeat ? `coach-repeat-${row.id}-${tab}` : `${row.id}-${tab}`,
    lesson: row.id,
    kind: repeat ? "custom" : tab,
    title: repeat
      ? due
        ? "重新回忆并核对一张到期卡"
        : "脱稿用英语举一个新例子，再核对"
      : actions[tab].verb,
    minutes: repeat && !due ? 10 : actions[tab].minutes,
    date: repeat && !due ? addDays(date, 2) : date,
  };
  const existing = active.find(
    (t) =>
      t.lesson === row.id &&
      (repeat ? t.id === task.id : t.kind === tab) &&
      (!t.done || t.finished === date),
  );
  return { row, tab, reason, task: existing ?? task, existing: !!existing };
}

export function reflection(
  rows: LessonSummary[],
  byId: Record<string, Progress>,
  book: Book,
  current: string,
  now: number,
) {
  const end = today(new Date(now));
  const start = addDays(end, -6);
  const ids = new Set(rows.map((row) => row.id));
  const events = allEvidence(book, byId).filter((r) => ids.has(r.lesson) && r.date <= end);
  const totals = new Map<string, number>();
  for (const event of events) totals.set(event.lesson, (totals.get(event.lesson) ?? 0) + 1);
  const ordered = [...rows].sort((a, b) => Number(b.id === current) - Number(a.id === current));
  return {
    start,
    end,
    totals,
    counts: weeklyCounts(events, start, end),
    step: suggest(ordered, byId, book, events, now),
  };
}

export function goalDelta(step: Step, date: string): Book {
  if (step.existing) throw Error("该任务已在计划中。");
  return bookSchema.parse({
    ...emptyBook(),
    goals: [
      {
        id: crypto.randomUUID(),
        ...revision(),
        archived: false,
        start: date,
        due: step.task.date,
        title: `${step.row.id.toUpperCase()} · ${step.task.title}`,
        tasks: [step.task],
      },
    ],
  });
}
