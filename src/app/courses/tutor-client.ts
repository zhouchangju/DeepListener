import { coachOutput, type Ask, type ModelOption, providers } from "@deeplistener/coach";
import { z } from "zod";

const route = "/api/courses/tutor";
export async function loadModels(signal: AbortSignal, usage = false): Promise<ModelOption[]> {
  const response = await fetch(route + (usage ? "?usage=1" : ""), { cache: "no-store", signal });
  if (!response.ok) throw Error("导师服务未连接");
  return z
    .array(
      z.object({
        id: z.enum(providers),
        label: z.string(),
        model: z.string(),
        ready: z.boolean(),
        local: z.boolean(),
        status: z.string().optional(),
        quota: z.string().optional(),
      }),
    )
    .parse(await response.json());
}
export const askTutor: Ask = async (input, provider, signal) => {
  const response = await fetch(route, {
    method: "POST",
    cache: "no-store",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      input,
      provider,
      consent: true,
      ...(provider === "opencodeGo" ? { goBalanceOff: true } : {}),
    }),
  });
  if (!response.ok) {
    const errors: Record<number, string> = {
      400: "请检查提问与首稿，缩短输入后再试。",
      403: "仅在本机课程服务中允许请求。",
      413: "选中内容过长，请缩小范围。",
      412: "无法确认订阅额度或登录状态，请检查订阅。未切换到其他服务。",
      429: "模型正在忙，请稍后再试。",
      502: "模型没有返回可以核对的结果。请缩短材料或重新提问。",
      503: "模型暂不可用，请检查服务或改用离线查证。",
      504: "本次推理超时，请稍后再试。",
    };
    throw Error(errors[response.status] ?? "请求未成功，请检查模型配置。");
  }
  const feedback = coachOutput
    .extend({ provider: z.literal(provider), model: z.string(), at: z.number() })
    .parse(await response.json());
  return feedback;
};

export async function transcribeClip(url: string, signal: AbortSignal) {
  if (!url.startsWith("blob:")) throw Error("未找到本轮录音");
  const context = new AudioContext({ sampleRate: 16000 });
  try {
    const data = await (await fetch(url, { signal })).arrayBuffer();
    const audio = await context.decodeAudioData(data);
    if (audio.duration > 65 || audio.sampleRate !== 16000)
      throw Error("不支持这段录音，请使用文字作答。");
    const res = await fetch(route + "/voice", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/octet-stream" },
      body: new Float32Array(audio.getChannelData(0)),
    });
    if (!res.ok) throw Error("转写不可用，请回听录音后自己输入。");
    return z.object({ text: z.string().min(1).max(4800) }).parse(await res.json()).text;
  } finally {
    await context.close();
  }
}
