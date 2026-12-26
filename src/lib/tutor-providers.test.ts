import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import type { CoachInput, CoachOutput } from "@deeplistener/coach";
import { askTutor, tutorModels } from "./tutor-providers";

const input: CoachInput = {
  lessonId: "h01",
  mode: "review",
  question: "What color is the label?",
  source: "The label is blue.",
  attempt: "It blue.",
  previous: "",
};
const output: CoachOutput = {
  answer: "Add the verb.",
  issue: "language",
  quote: input.source,
  learnerQuote: input.attempt,
  question: "Which verb is missing?",
};
const raw = JSON.stringify(output);
const local = "qwen3:4b-instruct-2507-q4_K_M";
const tags = "http://127.0.0.1:11437/api/tags";
const signal = new AbortController().signal;

const env = process.env;
afterEach(() => {
  process.env = env;
});
beforeEach(() => {
  process.env = { NODE_ENV: "test" };
});

test("discovery checks only the local tag and requires both dedicated cloud settings", async (t) => {
  process.env.OPENAI_API_KEY = "unrelated";
  process.env.TUTOR_OPENAI_MODEL = "example";
  process.env.TUTOR_DEEPSEEK_KEY = "incomplete";
  process.env.TUTOR_GEMINI_KEY = "private-value";
  process.env.TUTOR_GEMINI_MODEL = "gemini-example";
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return Response.json({ models: [{ name: local + "-other" }] });
  });
  const list = await tutorModels(signal);
  assert.deepEqual(
    list.filter((item) => item.ready).map((item) => item.id),
    ["gemini"],
  );
  assert.equal(JSON.stringify(list).includes("private-value"), false);
  assert.equal(await askTutor(input, "ollama", signal), null);
  assert.equal(await askTutor(input, "openai", signal), null);
  process.env.TUTOR_GEMINI_MODEL = "../untrusted?key=test";
  assert.equal(await askTutor(input, "gemini", signal), null);
  assert.deepEqual(calls, [tags, tags]);
});

test("installed Ollama receives structured JSON, no credentials and no streaming", async (t) => {
  const calls: Request[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(new Request(url, init));
    return url === tags
      ? Response.json({ models: [{ model: local }] })
      : Response.json({ message: { content: raw }, model: "spoofed", at: 2 });
  });
  const options = await tutorModels(signal);
  assert.ok(options.some((item) => item.local && item.ready && item.model === local));
  const before = Date.now();
  const feedback = await askTutor(input, "ollama", signal);
  assert.ok(feedback && feedback.at >= before && feedback.at <= Date.now());
  assert.deepEqual(feedback, { ...output, model: local, provider: "ollama", at: feedback.at });
  assert.deepEqual(
    calls.map((r) => r.url),
    [tags, tags, "http://127.0.0.1:11437/api/chat"],
  );
  const chat = calls[2];
  assert.equal(chat.headers.has("authorization"), false);
  assert.equal(chat.method, "POST");
  const body = await chat.json();
  assert.equal(body.model, local);
  assert.equal(body.stream, false);
  assert.ok(body.format.required.includes("learnerQuote"));
  assert.equal(body.format.additionalProperties, false);
  assert.ok(JSON.stringify(body.messages).includes(input.source));
});

for (const [provider, url] of [
  ["openai", "https://api.openai.com/v1/chat/completions"],
  ["deepseek", "https://api.deepseek.com/chat/completions"],
  ["gemini", "https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent"],
] as const) {
  test(provider + " sends only the selected model to the fixed endpoint", async (t) => {
    const prefix = "TUTOR_" + provider.toUpperCase();
    process.env[prefix + "_MODEL"] = "test-model";
    process.env[prefix + "_KEY"] = "private-value";
    const calls: Request[] = [];
    t.mock.method(globalThis, "fetch", async (target: string, init: RequestInit) => {
      calls.push(new Request(target, init));
      return Response.json(
        provider === "gemini"
          ? { candidates: [{ content: { parts: [{ thought: true, text: "hidden" }, { text: raw }] } }] }
          : { choices: [{ message: { content: raw } }] },
      );
    });
    const feedback = await askTutor(input, provider, signal);
    assert.deepEqual(feedback, { ...output, provider, model: "test-model", at: feedback?.at });
    assert.deepEqual(
      calls.map((r) => r.url),
      [url],
    );
    const request = calls[0];
    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "error");
    assert.equal(request.cache, "no-store");
    const body = await request.json();
    assert.ok(!JSON.stringify(body).includes("private-value"));
    if (provider === "gemini") {
      assert.equal(request.headers.get("x-goog-api-key"), "private-value");
      assert.equal(body.generationConfig.responseMimeType, "application/json");
      assert.ok(JSON.stringify(body.contents).includes(input.source));
    } else {
      assert.equal(request.headers.get("authorization"), "Bearer private-value");
      assert.equal(body.model, "test-model");
      assert.equal(body.response_format.type, "json_object");
      assert.ok(JSON.stringify(body.messages).includes(input.source));
    }
  });
}

test("both caller cancellation and the provider deadline abort the outbound request", async (t) => {
  process.env.TUTOR_OPENAI_KEY = "private-value";
  process.env.TUTOR_OPENAI_MODEL = "test-model";
  const deadline = new AbortController();
  t.mock.method(AbortSignal, "timeout", () => deadline.signal);
  const signals: AbortSignal[] = [];
  t.mock.method(globalThis, "fetch", (_: string, init: RequestInit) => {
    const signal = init.signal;
    assert.ok(signal);
    signals.push(signal);
    return new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });
  const client = new AbortController();
  const first = askTutor(input, "openai", client.signal);
  client.abort();
  await assert.rejects(first, { name: "AbortError" });
  const second = askTutor(input, "openai", signal);
  deadline.abort(new DOMException("Timeout", "TimeoutError"));
  await assert.rejects(second, { name: "TimeoutError" });
  assert.deepEqual(
    signals.map((item) => item.aborted),
    [true, true],
  );
});

test("local constrained decoding only selects evidence from this request", async () => {
  const { localFormat } = await import("./tutor-providers");
  const schema = localFormat({
    ...input,
    source: "One item arrived. Another is pending.",
    attempt: "Both arrived.",
  });
  assert.deepEqual(schema.properties.quote.enum, ["One item arrived.", "Another is pending."]);
  assert.deepEqual(schema.properties.learnerQuote.enum, ["Both arrived."]);
});
