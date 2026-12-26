import type { Lesson, Progress, Tab } from "@deeplistener/course-kit";
import { selectWritingTask, wordCount } from "@deeplistener/writing/task";

type Context = {
  label: string;
  source: string;
  attempt: string;
  revision: string;
  taskId: string;
  assisted: boolean;
};

function context(
  label: string,
  taskId: string,
  materials: string[],
  attempt = "",
  revision = "",
  assisted = false,
): Context {
  // Preserve every short line, including instructions and timestamps, when one passage is long.
  let excess = materials.join("\n").length - 6000;
  while (excess > 0) {
    const longest = Math.max(...materials.map((line) => line.length));
    const index = materials.findIndex((line) => line.length === longest);
    const cut = Math.min(excess, Math.ceil(longest / 2));
    materials[index] = materials[index].slice(0, longest - cut - 1) + "…";
    excess -= cut;
  }
  return {
    label,
    taskId: taskId.slice(0, 70),
    source: materials.join("\n"),
    assisted,
    attempt,
    revision: attempt && revision.trim() && revision.trim() !== attempt.trim() ? revision : "",
  };
}

function listening(lesson: Lesson, time: number, term: string) {
  const { cues, transcript, id } = lesson;
  if (cues.length) {
    // Match the player's last overlapping cue. In a gap, show both sides without claiming a match.
    const active = cues.findLastIndex((cue) => cue.startTime <= time && time <= cue.endTime);
    const before = active < 0 ? cues.findLastIndex((cue) => cue.startTime <= time) : active - 1;
    const start = Math.max(0, before);
    const end = Math.min(cues.length, (active < 0 ? before : active) + 2);
    const label = `精听 · ${Number(time.toFixed(3))}s · ${active < 0 ? "附近字幕" : "字幕 " + (active + 1)}`;
    const lines = cues
      .slice(start, end)
      .map(({ startTime, endTime, text }) => `[${startTime}s - ${endTime}s] ${text}`);
    const location = active < 0 ? "gap." + (before + 1) : active;
    return context(label, `watch.${id}.cue.${location}`, [label, ...lines]);
  }

  // These are the untimed rows rendered in WatchPanel, not estimated playback positions.
  const rows = transcript.trim().split(/\n+|(?<=[.!?])\s+(?=[A-Z])/);
  const word = term.trim().toLowerCase();
  const hit = word
    ? rows.findIndex((row) =>
        row
          .toLowerCase()
          .match(/[a-z]+(?:['’-][a-z]+)*/g)
          ?.includes(word),
      )
    : -1;
  const start = Math.max(0, hit - 1);
  const end = Math.min(rows.length, Math.max(3, hit + 2));
  const label = `精听 · 无时间戳 · 原文第 ${start + 1} 至 ${end} 行${hit >= 0 ? "（查词首处）" : ""}`;
  return context(label, `watch.${id}.lines.${start}.${end}`, [label, ...rows.slice(start, end)]);
}

export function resolveContext(lesson: Lesson, progress: Progress, tab: Tab, term: string): Context {
  const { fields } = progress;
  const { reading, variants } = lesson;
  if (tab === "watch") return listening(lesson, progress.time, term);

  if (tab === "write") {
    const { mode, unit, item, index, id, first, submitted, instruction } = selectWritingTask(
      lesson,
      fields,
    );
    const label =
      mode === "lesson"
        ? "随课案例"
        : `${mode === "paragraph" ? "读图写段落" : "造句"} · ${unit.unit} · 第 ${index + 1} 题`;
    const materials = [label, instruction, item.prompt, mode === "lesson" ? item.title : unit.title];
    if (mode === "paragraph") {
      const { caption, columns, rows } = unit.chart;
      materials.push(caption, columns.join(" | "), ...rows.map((row) => row.join(" | ")));
    }
    if (item.body) materials.push(item.body);
    const retry = fields[id + ".retry"] ?? "";
    return context(label, id, materials, submitted ? first : "", wordCount(retry) >= 3 ? retry : "");
  }

  if (tab === "read") {
    const selected = fields["read.level"];
    const level =
      variants && (selected === "easy" || selected === "advanced" || selected === "zh")
        ? selected
        : "standard";
    const body = level === "standard" ? reading.body : variants?.[level] || reading.body;
    const paragraphs = body
      .trim()
      .split(/\r?\n\s*\r?\n/)
      .map((part) => part.trim())
      .filter(Boolean);
    const position =
      level === "standard" ? progress.paragraph : Number(fields["read.position." + level]) || 0;
    const index = Math.max(0, Math.min(Math.trunc(position), paragraphs.length - 1));
    const label = `精读 · ${level} · 第 ${index + 1} 段`;
    const initial = fields["read.initial"] ?? "";
    const locked = fields["read.reviewed"] === "yes" && /[a-zA-Z]/.test(initial);
    const revised = fields["read.revised"] ?? "";
    return context(
      label,
      `read.${lesson.id}.${level}.${index}`,
      [label, reading.prompt, reading.title, paragraphs[index] ?? ""],
      locked ? initial : "",
      revised,
      level !== "standard" || fields["read.assisted"] === "yes",
    );
  }

  return context("复习 · 本课材料", "review." + lesson.id, [reading.title, reading.prompt]);
}
