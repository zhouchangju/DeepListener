import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, isAbsolute, join, sep } from "node:path";
import { indexSchema, packRecord, courses } from "./schema.ts";
import { parseArgs } from "node:util";

const {
  values: { root, output },
} = parseArgs({
  options: { root: { type: "string" }, output: { type: "string" } },
});
if (!root || !output || !isAbsolute(root) || !isAbsolute(output)) {
  throw Error("Usage: node pack.mjs --root /absolute/OMSCS --output /absolute/private/pack");
}
const repo = realpathSync(root);
const materials = join(repo, "var/course-english");
const variantsDir = join(materials, "variants");

// Reading ID -> [writing exercise, one-based Sentence Studio unit in the same course].
const practice = readJson(join(materials, "practice.json"));

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function unit(id, course) {
  const raw = readFileSync(join(materials, "src", id + ".md"), "utf8").replaceAll("\r\n", "\n");
  const [intro, read, body, attempt, prompt, check, review, extra] = raw
    .split(/^## (Read|Try|Review)[ \t]*$/m)
    .map((s) => s.trim());
  const title = intro.match(/^# (.+)/)?.[1];
  const source = intro.match(/^来源\s*·\s*(CS\d+)\s*\/\s*(\d+)\s*\//m);
  if (
    !title ||
    source?.[1] !== course ||
    !body ||
    !prompt ||
    !review ||
    extra !== undefined ||
    read !== "Read" ||
    attempt !== "Try" ||
    check !== "Review"
  ) {
    throw Error(`Invalid source or sections in ${id}.md`);
  }
  return { number: source[2], text: { title, body, prompt, review } };
}

function captions(id) {
  const path = join(materials, "sync", id + ".json");
  if (!existsSync(path)) return [];
  const cues = readJson(path);
  if (
    !Array.isArray(cues) ||
    !cues.every(
      (cue, i) =>
        Number.isFinite(cue?.startTime) &&
        Number.isFinite(cue.endTime) &&
        cue.startTime >= 0 &&
        cue.endTime > cue.startTime &&
        (!i || cue.startTime >= cues[i - 1].startTime) &&
        typeof cue.text === "string" &&
        cue.text.trim(),
    )
  ) {
    throw Error(`Invalid captions for ${id}`);
  }
  return cues.map(({ startTime, endTime, text }) => ({ startTime, endTime, text }));
}

function variantsFor(id, body) {
  const path = join(variantsDir, id + ".json");
  if (!existsSync(path) && id !== "h01" && id !== "m09") return;
  const { easy, advanced, zh } = readJson(path);
  const paragraphs = body.split(/\n\s*\n/).length;
  for (const text of [easy, advanced, zh]) {
    if (typeof text !== "string" || !text.trim() || text.trim().split(/\n\s*\n/).length !== paragraphs) {
      throw Error(`Expected ${paragraphs} paragraphs in each variant for ${id}`);
    }
  }
  return { easy, advanced, zh };
}

function trustedFile(directory, name) {
  const local = join(directory, name);
  const path = realpathSync(local);
  // The private media drive mirrors each course under prestudy-assets.
  const mirror = sep + join("prestudy-assets", basename(directory), name);
  if ((path !== local && !path.endsWith(mirror)) || !statSync(path).isFile()) {
    throw Error(`Unexpected course file: ${name}`);
  }
  return path;
}

function packCourse(course, directory) {
  const { prefix, lessons: count } = courses[course];
  const dir = join(repo, "04-courses/prestudy", directory);
  const { lessons } = readJson(join(dir, "course-catalog.json"));
  const used = new Set();
  return Array.from({ length: count }, (_, i) => {
    const id = prefix + String(i + 1).padStart(2, "0");
    const { number, text: reading } = unit(id, course);
    const [exercise, workshop] = practice[id];
    const writing = unit(exercise, course).text;
    const label = lessons[Number(number) - 1]?.title;
    if (!label || label.includes(sep) || used.has(number))
      throw Error(`Invalid catalog entry for ${id}: ${number}`);
    used.add(number);
    const match = label.match(/^(\d+\.\d+|\d{2}-\d{2}):?\s+(.+)$/);
    const code = match?.[1] ?? number;
    const title = match?.[2] ?? label;
    const base = number + " " + label.replace(/[:?]/g, "");
    const videoPath = trustedFile(dir, base + ".mp4");
    const transcript = readFileSync(trustedFile(dir, "processing/transcripts/" + base + ".txt"), "utf8");
    const duration = Number(
      execFileSync(
        "ffprobe",
        ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", videoPath],
        { encoding: "utf8" },
      ),
    );
    if (!transcript.trim() || !Number.isFinite(duration) || duration <= 0)
      throw Error(`Empty media for ${id}`);
    const cues = captions(id);
    const summary = { id, course, title, code, duration, timed: cues.length > 0 };
    const lesson = {
      ...summary,
      cues,
      transcript,
      reading,
      writing,
      workshop,
      mediaAvailable: true,
      videoPath,
      variants: variantsFor(id, reading.body),
    };
    return { summary, lesson: packRecord.parse({ ...lesson, version: 1 }) };
  });
}

const packs = [
  ...packCourse("CS6750", "CS6750-Human-Computer Interaction"),
  ...packCourse("CS7646", "CS7646-Machine Learning for Trading"),
];
const catalog = indexSchema.parse(packs.map(({ summary }) => summary));
mkdirSync(output, { recursive: true, mode: 0o700 });
function save(name, data) {
  const path = join(output, name + ".json");
  const temporary = path + "." + process.pid + ".tmp";
  writeFileSync(temporary, JSON.stringify(data) + "\n", { mode: 0o600, flag: "wx" });
  renameSync(temporary, path);
}
for (const { lesson } of packs) save(lesson.id, lesson);
save("index", catalog);
console.log(`Packed ${packs.length} lessons, ${packs.filter((p) => p.summary.timed).length} timed.`);
