import type { Lesson, Progress } from "./schema";
export type { CourseId, LessonSummary, Lesson, TextUnit, Tab, Cue, Card, Progress } from "./schema";

export function emptyProgress(): Progress {
  return { tab: "watch", time: 0, paragraph: 0, notes: "", cards: [], fields: {}, updated: 0 };
}
export interface PanelProps {
  lesson: Lesson;
  progress: Progress;
  patch: (delta: Partial<Progress>) => void;
  lookup: (term: string) => void;
  capture: (text: string, time?: number) => void;
  jump: (time: number) => void;
  done: () => void;
}
