import { execFile } from "node:child_process";
import { isAbsolute } from "node:path";
import { courseHeaders, isCourseRequest } from "@/lib/course-pack";

// Only mono 16 kHz float samples from the recorder. No paths, codecs, or
// instructions from a request are passed to Python, and no recording is saved.
const ceiling = 16000 * 4 * 65;
const runWhisper = `
import numpy as np,sys
from pathlib import Path
import mlx_whisper
model=next((Path.home()/".cache/huggingface/hub/models--mlx-community--whisper-large-v3-turbo/snapshots").glob("*/weights.safetensors")).parent
audio=np.frombuffer(sys.stdin.buffer.read(),dtype="<f4").copy()
if np.isfinite(audio).all() and np.max(np.abs(audio))>0.002:
    result=mlx_whisper.transcribe(audio,path_or_hf_repo=str(model),language="en",condition_on_previous_text=False,temperature=0.0,verbose=None)
    print(result["text"].strip())
`;
let occupied = false;
export async function POST(request: Request) {
  const reply = (code: number, text = "") =>
    Response.json({ text }, { status: code, headers: courseHeaders });
  if (!isCourseRequest(request) || !request.headers.has("origin")) return reply(403);
  const python = process.env.TUTOR_LOCAL_PYTHON;
  if (!python || !isAbsolute(python) || !isAbsolute(process.env.DEEPLISTENER_COURSE_PACK ?? ""))
    return reply(503);
  if (request.headers.get("content-type") !== "application/octet-stream") return reply(415);
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1600 || length > ceiling || length % 4 !== 0)
    return reply(413);
  if (occupied) return reply(429);
  occupied = true;
  try {
    const data = Buffer.from(await request.arrayBuffer());
    if (data.length !== length) return reply(400);
    const text = await new Promise<string>((resolve, reject) => {
      const child = execFile(
        python,
        ["-I", "-c", runWhisper],
        {
          env: {
            NODE_ENV: process.env.NODE_ENV,
            HOME: process.env.HOME,
            PATH: "/usr/bin:/bin",
            HF_HUB_OFFLINE: "1",
            HF_HUB_DISABLE_TELEMETRY: "1",
          },
          signal: request.signal,
          timeout: 90000,
          maxBuffer: 65536,
          encoding: "utf8",
        },
        (error, out) => (error ? reject(error) : resolve(out.trim())),
      );
      child.stdin?.on("error", reject);
      child.stdin?.end(data);
    });
    return text ? reply(200, text.slice(0, 4800)) : reply(422);
  } catch {
    return reply(503);
  } finally {
    occupied = false;
  }
}
