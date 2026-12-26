import type { Lesson, Progress, TextUnit } from "@deeplistener/course-kit";
import hci from "./hci-workshop.json";
import ml4t from "./ml4t-workshop.json";

const workshops = { CS6750: hci, CS7646: ml4t };
export type Workshop = (typeof hci)[number];

const instructions = {
  lesson: "Try · 独立写作",
  sentence: "用英文表达这句话",
  paragraph: "结合背景和数据，用英文写一段话",
};

function exercises(unit: Workshop, mode: "sentence" | "paragraph"): TextUnit[] {
  if (mode === "paragraph") {
    return unit.prompts.map(([prompt, review]) => ({
      title: "核对要点",
      body: unit.brief,
      prompt,
      review,
    }));
  }
  return unit.patterns.flatMap(({ frame, pairs }) =>
    pairs.map(([prompt, answer]) => ({
      title: "参考表达",
      body: "",
      prompt,
      review: answer + "\n\n**句型** · " + frame,
    })),
  );
}

export function wordCount(text: string) {
  return text.match(/[a-z]+(?:['’-][a-z]+)*/gi)?.length ?? 0;
}

export function selectWritingTask(lesson: Lesson, fields: Progress["fields"]) {
  const course = workshops[lesson.course];
  const base = `write.${lesson.course}.${lesson.id}`;
  const selected = fields[base + ".mode"];
  const mode: keyof typeof instructions =
    selected === "paragraph" || selected === "sentence"
      ? selected
      : lesson.writing
        ? "lesson"
        : "sentence";
  const unit =
    course.find((item) => item.unit === Number(fields[base + ".unit"])) ??
    course.find((item) => item.unit === lesson.workshop) ??
    course[0];
  const group = mode === "lesson" ? base + ".lesson" : `${base}.${unit.unit}.${mode}`;
  const items =
    mode === "lesson" && lesson.writing
      ? [lesson.writing]
      : exercises(unit, mode === "paragraph" ? "paragraph" : "sentence");
  const cursor = Number(fields[group + ".cursor"]);
  const index = items[cursor] ? cursor : 0;
  const item = items[index];
  const id = group + "." + index;
  const first = fields[id + ".first"] ?? "";
  const submitted = wordCount(first) >= 3;
  return {
    course,
    base,
    mode,
    unit,
    group,
    items,
    index,
    item,
    id,
    first,
    submitted,
    instruction: instructions[mode],
  };
}
