import { z } from "zod";
import type { Lesson, Progress, Tab, LessonSummary, PanelProps } from "@deeplistener/course-kit";
import type { Book } from "@deeplistener/course-kit/plan";
import { lessonId } from "@deeplistener/course-kit/schema";

export const modes = ["ask", "review", "retry", "drill", "oral", "recap", "code"] as const;
export type Mode = (typeof modes)[number];
export const subscriptions = ["codex", "antigravity", "opencodeGo"] as const;
export type Subscription = (typeof subscriptions)[number];
export const providers = ["ollama", ...subscriptions, "openai", "deepseek", "gemini"] as const;
export function isSubscription(id: Provider): id is Subscription {
  return subscriptions.some((item) => item === id);
}
export function recommendation(mode: Mode): Subscription {
  if (mode === "code") return "opencodeGo";
  return mode === "ask" || mode === "drill" ? "antigravity" : "codex";
}
export type Provider = (typeof providers)[number];
export const coachInput = z
  .strictObject({
    lessonId,
    mode: z.enum(modes),
    question: z.string().trim().max(1600),
    source: z.string().trim().min(1).max(6000),
    attempt: z.string().trim().max(4800),
    previous: z.string().trim().max(2000),
  })
  .refine((r) => r.mode !== "code" || (r.lessonId.startsWith("m") && r.question.length > 0))
  .refine((r) => !(["review", "retry", "oral"] as Mode[]).includes(r.mode) || r.attempt.length > 0);
export type CoachInput = z.infer<typeof coachInput>;
export const issues = [
  "meaning",
  "scope",
  "evidence",
  "language",
  "concept",
  "clear",
  "unknown",
] as const;
export const coachOutput = z.strictObject({
  answer: z.string().trim().min(1).max(2400),
  quote: z.string().max(360),
  learnerQuote: z.string().max(300),
  issue: z.enum(issues),
  question: z.string().trim().max(680),
});
export type CoachOutput = z.infer<typeof coachOutput>;
export type ModelOption = {
  id: Provider;
  label: string;
  model: string;
  ready: boolean;
  local: boolean;
  status?: string;
  quota?: string;
};
export type Feedback = CoachOutput & { provider: Provider; model: string; at: number };
export type Ask = (input: CoachInput, provider: Provider, signal: AbortSignal) => Promise<Feedback>;
export type CoachProps = Pick<PanelProps, "lesson" | "progress" | "patch" | "jump" | "lookup"> & {
  tab: Tab;
  term: string;
  rows: LessonSummary[];
  byId: Record<string, Progress>;
  book: Book;
  savePlan: (delta: Book) => Promise<void>;
  enter: (id: string, tab: Tab) => void;
  models: ModelOption[];
  ask?: Ask;
  initial?: CoachInput;
  saveWarning?: string;
  canRecord?: boolean;
  transcribe?: (url: string, signal: AbortSignal) => Promise<string>;
};
export type ToolProps = {
  lesson: Lesson;
  progress: Progress;
  patch: PanelProps["patch"];
  jump: PanelProps["jump"];
};
