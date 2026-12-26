import { z } from "zod";
import type { Progress } from "@deeplistener/course-kit";
import { lessonId } from "@deeplistener/course-kit/schema";
import { issues, modes, providers } from "./index";
import type { CoachInput, Feedback } from "./index";

const delay = 168 * 60 * 60 * 1000;
const prefix = "coach.memory.v1.";
const timestamp = z
  .int()
  .nonnegative()
  .max(8_640_000_000_000_000 - delay);
const issueType = z.enum(issues).exclude(["clear", "unknown"]);
const record = z
  .strictObject({
    lessonId,
    taskRef: z.string().regex(/^[a-z0-9]{1,7}$/),
    mode: z.enum(modes),
    issue: issueType,
    variant: z.enum(["first", "second"]),
    quote: z.string().max(72),
    learnerQuote: z.string().max(72),
    provider: z.enum(providers),
    model: z.string().max(120),
    at: timestamp,
    practicedAt: timestamp.optional(),
  })
  .refine((r) => r.practicedAt === undefined || r.practicedAt >= r.at + delay);

export type MemoryItem = z.infer<typeof record> & { key: string; dueAt: number };

function taskReference(id: string) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  }
  return (hash >>> 0).toString(36);
}

function reference(text: string, quote: string) {
  const fragment = quote.trim();
  if (!fragment || !text.includes(fragment) || fragment === text.trim()) return "";
  if (/https?:|@|bearer\s|password|secret|token|api[_ -]?key|[a-z0-9_-]{24}/i.test(fragment)) return "";
  return Array.from(fragment).slice(0, 36).join("");
}

function keyOf(item: Pick<MemoryItem, "taskRef" | "issue">) {
  return prefix + item.taskRef + "." + item.issue;
}

export function remember(
  progress: Progress,
  taskId: string,
  input: CoachInput,
  feedback: Feedback,
): Partial<Progress> {
  const issue = issueType.safeParse(feedback.issue);
  if (!issue.success || !taskId.trim()) return {};
  const entry = record.safeParse({
    lessonId: input.lessonId,
    taskRef: taskReference(taskId),
    mode: input.mode,
    issue: issue.data,
    variant: chooseVariant(input, issue.data),
    quote: reference(input.source, feedback.quote),
    learnerQuote: reference(input.attempt, feedback.learnerQuote),
    provider: feedback.provider,
    model: feedback.model.slice(0, 120),
    at: feedback.at,
  });
  if (!entry.success) return {};
  const key = keyOf(entry.data);
  if (key in progress.fields || Object.keys(progress.fields).length >= 4096) return {};
  return { fields: { ...progress.fields, [key]: JSON.stringify(entry.data) } };
}

function readEntry(raw: string) {
  try {
    return record.safeParse(JSON.parse(raw)).data;
  } catch {
    return undefined;
  }
}

export function memoryItems(byId: Record<string, Progress>): MemoryItem[] {
  const items: MemoryItem[] = [];
  for (const [id, progress] of Object.entries(byId)) {
    for (const [key, raw] of Object.entries(progress.fields)) {
      if (!key.startsWith(prefix)) continue;
      const item = readEntry(raw);
      if (item && item.lessonId === id && key === keyOf(item)) {
        items.push({ ...item, key, dueAt: item.at + delay });
      }
    }
  }
  return items.sort(
    (a, b) =>
      Number(a.practicedAt !== undefined) - Number(b.practicedAt !== undefined) || a.dueAt - b.dueAt,
  );
}

export function dueCount(byId: Record<string, Progress>, now: number): number {
  return memoryItems(byId).filter((item) => item.practicedAt === undefined && item.dueAt <= now).length;
}

export function completeTransfer(progress: Progress, item: MemoryItem, now: number): Partial<Progress> {
  const current = readEntry(progress.fields[item.key]);
  if (
    !current ||
    current.lessonId !== item.lessonId ||
    keyOf(current) !== item.key ||
    current.practicedAt !== undefined ||
    now < current.at + delay ||
    !timestamp.safeParse(now).success
  ) {
    return {};
  }
  return {
    fields: { ...progress.fields, [item.key]: JSON.stringify({ ...current, practicedAt: now }) },
  };
}

type Drill = { source: string; question: string; check: string };
const drills = {
  meaning: {
    label: "理解原意",
    mini: {
      source: "The lab postponed the field test, but the pilot in the simulator will go ahead.",
      question: "Tell a new teammate what changed and what is still on the schedule.",
      check: "两项活动的状态和原文是否一致？",
    },
    delayed: {
      source: "Riders can still reserve bicycles after sunset. Only the repair desk closes at dusk.",
      question:
        "A visitor wants to hire a bike and get a flat tire fixed tonight. What would you tell them?",
      check: "逐项核对访客今晚能办的事，留意 only 的指向。",
    },
  },
  scope: {
    label: "限定范围",
    mini: {
      source: "Seven of nine first-time visitors found the map without help in our desktop trial.",
      question: "Write one accurate headline for a design report. State one group it cannot describe.",
      check: "核对样本、人数和设备，有没有把观察推广到所有人？",
    },
    delayed: {
      source: "During three dry weekends, the east trail took hikers less time than the river route.",
      question:
        "Write a recommendation for a rainy Wednesday trip and explain the limit of the evidence.",
      check: "结论的天气和时间条件是否有依据？",
    },
  },
  evidence: {
    label: "证据与结论",
    mini: {
      source:
        "After a kiosk redesign, median checkout time fell from 80 to 61 seconds. A second cashier joined that week.",
      question: "What can the manager report? Name one comparison needed to test the claimed cause.",
      check: "把观测结果和因果解释分开，检查比较条件。",
    },
    delayed: {
      source:
        "A gardening club tried a new fertilizer on the sunniest plots. Those plots yielded 20% more fruit.",
      question: "Evaluate the club’s claim that the fertilizer boosted yields. Propose a fair test.",
      check: "指出支持结论的观察，以及试验需要控制的另一个因素。",
    },
  },
  language: {
    label: "英语表达",
    mini: {
      source: "Release notes • upload fails on weak connections • fix under test • next update Friday",
      question:
        "Write a two-sentence customer update in plain English without promising a release date.",
      check: "检查时态和主语，读者能区分进度更新与发布日期吗？",
    },
    delayed: {
      source: "Museum visit • group arrives at 10 • west entrance closed • ask guide to meet at café",
      question: "Write a brief, polite message to the guide. Make the proposed change unambiguous.",
      check: "核对时间、地点和请求对象，再读一遍看语气是否自然。",
    },
  },
  concept: {
    label: "概念应用",
    mini: {
      source:
        "A search tool flags 12 files. Nine are relevant. The folder contains 20 relevant files in total.",
      question:
        "Explain how precision and recall answer different questions here. Interpret each for a user.",
      check: "每个指标的分母代表哪一组文件？解释是否符合用户的目标？",
    },
    delayed: {
      source:
        "A wildlife camera missed half the otter visits. Almost every alert it sent was a real otter.",
      question:
        "A ranger wants to miss fewer visits. Which measure should they track, and what tradeoff might arise?",
      check: "指标是否对应护林员的目标？举一个改变阈值后可能出现的代价。",
    },
  },
} satisfies Record<z.infer<typeof issueType>, { label: string; mini: Drill; delayed: Drill }>;

const alternatives = {
  meaning: {
    mini: {
      source: "The library will waive late fees only if you return the book before the move.",
      question: "Explain the offer to a borrower who plans to wait until the new building opens.",
      check: "免除费用的条件和时间界限是否完整？",
    },
    delayed: {
      source: "Bus 8 skips the station on Sundays unless a stadium event is scheduled.",
      question: "Explain how a concert might affect your Sunday trip to the station.",
      check: "一般规则和例外情况都讲清楚了吗？",
    },
  },
  scope: {
    mini: {
      source:
        "This wrist sensor was tested on six adults at rest. It measured pulse within two beats per minute.",
      question: "Assess an advertisement claiming accuracy for children during sports.",
      check: "核对受试人群与测量场景。",
    },
    delayed: {
      source: "The model reduced prediction error in four winter months at one coastal weather station.",
      question: "What would you tell a team considering summer use in a mountain town?",
      check: "哪些地点和时间有实际验证？",
    },
  },
  evidence: {
    mini: {
      source: "Volunteers using a study app scored higher than classmates who chose paper notes.",
      question: "Evaluate the claim that switching to the app raises grades. Suggest a comparison.",
      check: "分组方式会怎样影响对结果的解释？",
    },
    delayed: {
      source:
        "A city lowered bus fares in June. Ridership rose while a nearby railway was closed for repairs.",
      question: "What evidence would help you estimate the effect of the fare change?",
      check: "提出的证据能否区分两件事各自的影响？",
    },
  },
  language: {
    mini: {
      source: "Shared room • need quiet for interviews • Tuesday 2 to 4 • offer another space",
      question:
        "Ask your colleagues for a temporary change without sounding like you are giving an order.",
      check: "时间是否明确？同事能否从措辞中看出还有其他选择？",
    },
    delayed: {
      source: "Sensor batch • two readings missing • rerun tomorrow • report may slip one day",
      question: "Send the project lead a concise update that distinguishes facts from risks.",
      check: "哪些事实已经发生，哪些情况仍有不确定性？",
    },
  },
  concept: {
    mini: {
      source:
        "A door has a flat metal plate on one side and a large handle on the other. Visitors hesitate.",
      question: "Distinguish what a visitor can do from what the design suggests. Propose a test.",
      check: "把实际操作和引导操作的线索分开，描述一个可观察的行为。",
    },
    delayed: {
      source:
        "A calendar allows dragging events between days. In a usability test nobody tries this action.",
      question:
        "Use the concepts of affordance and signifier to explain the observation. Suggest one redesign.",
      check: "你的改动会如何影响人们发现操作的过程？",
    },
  },
} satisfies Record<z.infer<typeof issueType>, { mini: Drill; delayed: Drill }>;

function chooseVariant(input: CoachInput, issue: z.infer<typeof issueType>) {
  const first = drills[issue];
  const second = alternatives[issue];
  if (input.source.includes(first.mini.source) || input.source.includes(first.delayed.source))
    return "second";
  if (input.source.includes(second.mini.source) || input.source.includes(second.delayed.source))
    return "first";
  return issue === "concept" && input.lessonId.startsWith("h") ? "second" : "first";
}

export function practiceFor(item: MemoryItem) {
  const first = drills[item.issue];
  return item.variant === "first" ? first : { label: first.label, ...alternatives[item.issue] };
}

export function recheck(item: MemoryItem, phase: "mini" | "delayed", attempt: string): CoachInput {
  const { source, question } = practiceFor(item)[phase];
  return {
    lessonId: item.lessonId,
    mode: "review",
    source,
    question,
    attempt: attempt.trim(),
    previous: "",
  };
}
