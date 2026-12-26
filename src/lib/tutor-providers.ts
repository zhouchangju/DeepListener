import { z } from "zod";
import {
  coachOutput,
  isSubscription,
  type Subscription,
  providers,
  type CoachInput,
  type Feedback,
  type ModelOption,
  type Provider,
} from "@deeplistener/coach";
import { buildMessages, parseFeedback } from "@deeplistener/coach/prompt";

import { subscriptionOptions, runSubscription } from "./tutor-subscriptions";

const ollama = "http://127.0.0.1:11437/api";
const localModel = "qwen3:4b-instruct-2507-q4_K_M";
const labels = { ollama: "Ollama", openai: "OpenAI", deepseek: "DeepSeek", gemini: "Gemini" };
const chatEndpoints = {
  openai: "https://api.openai.com/v1/chat/completions",
  deepseek: "https://api.deepseek.com/chat/completions",
};

function cloudConfig(id: Exclude<Provider, "ollama" | Subscription>) {
  const prefix = "TUTOR_" + id.toUpperCase();
  const key = process.env[prefix + "_KEY"]?.trim();
  const model = process.env[prefix + "_MODEL"]?.trim();
  if (!key || !model || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(model) || model === key) return null;
  return { key, model };
}

export class BodyTooLarge extends Error {}
export class TutorBusy extends Error {}

export async function readLimitedJson(message: Request | Response, limit: number): Promise<unknown> {
  if (!message.body) throw new Error("Empty body");
  const reader = message.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    if (Number(message.headers.get("content-length")) > limit) throw new BodyTooLarge();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new BodyTooLarge();
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

const fetchOptions = { cache: "no-store", redirect: "error", credentials: "omit" } as const;
const tags = z.object({
  models: z.array(z.object({ name: z.string().optional(), model: z.string().optional() })),
});

async function localReady(signal: AbortSignal) {
  try {
    const response = await fetch(ollama + "/tags", {
      ...fetchOptions,
      signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return false;
    }
    const { models } = tags.parse(await readLimitedJson(response, 1024 * 1024));
    return models.some(({ name, model }) => name === localModel || model === localModel);
  } catch {
    return false;
  }
}

export async function tutorModels(signal: AbortSignal, usage = false): Promise<ModelOption[]> {
  const [installed, plans] = await Promise.all([localReady(signal), subscriptionOptions(signal, usage)]);
  const options: ModelOption[] = [
    { id: "ollama", local: true, ready: installed, model: localModel, label: labels.ollama },
    ...plans,
  ];
  for (const id of providers) {
    if (id === "ollama" || isSubscription(id)) continue;
    const model = cloudConfig(id)?.model ?? "";
    options.push({ id, model, ready: Boolean(model), label: labels[id], local: false });
  }
  return options;
}

const message = z.object({ content: z.string() });
const localReply = z.object({ message });
const chatReply = z.object({ choices: z.array(z.object({ message })).nonempty() });
const geminiReply = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({
          parts: z.array(z.object({ text: z.string(), thought: z.boolean().optional() })),
        }),
      }),
    )
    .nonempty(),
});

async function postJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  const response = await fetch(url, {
    ...fetchOptions,
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 429) throw new TutorBusy();
    throw new Error("Tutor request failed");
  }
  return readLimitedJson(response, 128 * 1024);
}

// Short local models often paraphrase a citation. Constrain their selectable
// spans to the submitted material before decoding, then validate again.
export function localFormat(input: CoachInput) {
  const format = z.toJSONSchema(coachOutput);
  function spans(text: string, required: boolean) {
    const out = new Set<string>();
    const groups = text
      .split(/\n+/u)
      .flatMap((line) =>
        line.length <= 260 && (line.match(/\b\d+(?:[.]\d+)?/g)?.length ?? 0) >= 3
          ? [line]
          : line.split(/(?<=[.!?。？！])\s+/u),
      );
    for (const sentence of groups) {
      let rest = sentence.trim();
      while (rest && out.size < 64) {
        let end = rest.length;
        if (end > 260) end = Math.max(120, rest.lastIndexOf(" ", 240));
        const part = rest.slice(0, end).trim();
        if (part) out.add(part);
        rest = rest.slice(end).trimStart();
      }
    }
    if (!required || !out.size) out.add("");
    return { type: "string", enum: [...out] };
  }
  return {
    ...format,
    properties: {
      ...format.properties,
      quote: spans(input.source, ["review", "retry", "recap", "ask"].includes(input.mode)),
      learnerQuote: spans(input.attempt, ["review", "retry", "oral"].includes(input.mode)),
    },
  };
}

export async function askTutor(
  input: CoachInput,
  provider: Provider,
  cancel: AbortSignal,
): Promise<Feedback | null> {
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(90_000)]);
  signal.throwIfAborted();
  const messages = buildMessages(input);
  let model: string;
  let key: string | undefined;
  let raw: string;
  if (isSubscription(provider)) {
    const result = await runSubscription(provider, input, messages, signal);
    model = result.model;
    raw = result.raw;
  } else if (provider === "ollama") {
    if (!(await localReady(signal))) return null;
    model = localModel;
    const reply = await postJson(
      ollama + "/chat",
      {
        model,
        messages,
        stream: false,
        format: localFormat(input),
        options: { temperature: 0, num_ctx: 8192, num_predict: 1024 },
      },
      {},
      signal,
    );
    raw = localReply.parse(reply).message.content;
  } else {
    const config = cloudConfig(provider);
    if (!config) return null;
    model = config.model;
    key = config.key;
    if (provider === "gemini") {
      const parts = (role: "system" | "user") =>
        messages.filter((m) => m.role === role).map((m) => ({ text: m.content }));
      const reply = await postJson(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
        {
          systemInstruction: { parts: parts("system") },
          contents: [{ role: "user", parts: parts("user") }],
          generationConfig: { responseMimeType: "application/json" },
        },
        { "x-goog-api-key": key },
        signal,
      );
      raw = geminiReply
        .parse(reply)
        .candidates[0].content.parts.filter((part) => !part.thought)
        .map((part) => part.text)
        .join("");
    } else {
      const reply = await postJson(
        chatEndpoints[provider],
        {
          model,
          messages,
          stream: false,
          response_format: { type: "json_object" },
        },
        { Authorization: "Bearer " + key },
        signal,
      );
      raw = chatReply.parse(reply).choices[0].message.content;
    }
  }
  signal.throwIfAborted();
  const output = parseFeedback(input, raw);
  if (key && JSON.stringify(output).includes(key)) throw new Error("Invalid tutor response");
  return { ...output, provider, model, at: Date.now() };
}
