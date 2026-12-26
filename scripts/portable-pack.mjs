import { readFileSync, writeFileSync, renameSync, realpathSync, mkdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { parseArgs } from "node:util";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { packRecord, lessonId, publicLesson, indexSchema } from "@deeplistener/course-kit/schema";
import { pocketSchema, maxPackBytes } from "@deeplistener/course-kit/transfer";

const { values } = parseArgs({
  options: {
    pack: { type: "string" },
    out: { type: "string" },
    ids: { type: "string", default: "h01,m09" },
    seconds: { type: "string", default: "110" },
    start: { type: "string" },
  },
});
if (!values.pack || !values.out)
  throw Error("Specify --pack DIR --out FILE [--ids h01,m09 | all] [--start 30 --seconds 110]");
const dir = realpathSync(values.pack),
  out = resolve(values.out);
if (out.startsWith(dir + "/") || out.startsWith(resolve("public") + "/"))
  throw Error("Choose a private output outside the source pack");
const ids =
  values.ids === "all"
    ? indexSchema.parse(JSON.parse(readFileSync(join(dir, "index.json"), "utf8"))).map((l) => l.id)
    : values.ids.split(",");
const length = Number(values.seconds);
if (!(length >= 5 && length <= 300)) throw Error("Clip duration must be between 5 and 300 seconds");
const lessons = ids.map((id) => {
  const raw = packRecord.parse(
    JSON.parse(readFileSync(join(dir, lessonId.parse(id) + ".json"), "utf8")),
  );
  if (raw.id !== id) throw Error("Mismatched lesson");
  const content = publicLesson.parse(raw);
  const start = Number(values.start ?? { h01: 420, m09: 436 }[id] ?? 0);
  if (!Number.isFinite(start) || start < 0 || start >= raw.duration) throw Error("Invalid clip start");
  const cues = raw.cues.filter((c) => c.startTime >= start && c.endTime <= start + length);
  let excerpt = null;
  if (cues.length) {
    const offset = cues[0].startTime,
      duration = cues.at(-1).endTime - offset;
    if (
      typeof raw.videoPath !== "string" ||
      !raw.videoPath.endsWith(".mp4") ||
      realpathSync(raw.videoPath) !== raw.videoPath
    )
      throw Error("Expected a local MP4");
    const mp3 = execFileSync(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-ss",
        String(offset),
        "-i",
        raw.videoPath,
        "-t",
        duration.toFixed(3),
        "-map_metadata",
        "-1",
        "-vn",
        "-ac",
        "1",
        "-ar",
        "24000",
        "-b:a",
        "64k",
        "-f",
        "mp3",
        "pipe:1",
      ],
      { maxBuffer: 4e6 },
    ).toString("base64");
    excerpt = { offset, duration, mp3 };
  }
  const selected = {
    ...content,
    cues,
    timed: !!excerpt,
    transcript: cues.length ? cues.map((c) => c.text).join(" ") : content.transcript,
  };
  const sourceVersion = createHash("sha256").update(JSON.stringify(selected)).digest("hex");
  return { content: selected, excerpt, sourceVersion };
});
const bundle = JSON.stringify(pocketSchema.parse({ kind: "deeplistener.lessons", version: 1, lessons }));
if (Buffer.byteLength(bundle) > maxPackBytes)
  throw Error("Split the pack into smaller lesson selections");
mkdirSync(dirname(out), { recursive: true, mode: 0o700 });
const temp = out + "." + process.pid + ".tmp";
writeFileSync(temp, bundle, { mode: 0o600, flag: "wx" });
renameSync(temp, out);
console.log(
  lessons.length,
  "lessons,",
  lessons.filter((l) => l.excerpt).length,
  "audio clips,",
  Buffer.byteLength(bundle),
  "bytes",
);
