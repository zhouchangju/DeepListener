import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { GET, POST } from "./route";

const origin = "http://127.0.0.1:12345";
const url = origin + "/api/courses/tutor";
const input = {
  lessonId: "m01", mode: "review", question: "What did you observe?",
  source: "The line rose.", attempt: "It rise.", previous: "",
};
const payload = { input, provider: "openai", consent: true };
const output = {
  answer: "Use the past tense.", quote: input.source, learnerQuote: input.attempt,
  issue: "language", question: "What is the past tense of rise?",
};

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(new Request(url, {
    method: "POST",
    headers: { origin, "content-type": "application/json; charset=utf-8", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }));
}

const env = process.env;
afterEach(() => { process.env = env; });
beforeEach(() => {
  process.env = {
    NODE_ENV: "test", DEEPLISTENER_COURSE_PACK: "/synthetic/pack",
    TUTOR_OPENAI_KEY: "private-value", TUTOR_OPENAI_MODEL: "synthetic",
  };
});

test("rejects nonlocal, cross-origin and unconfigured requests before discovery or inference", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  const denied: Record<string, string>[] = [
    { origin: "http://localhost:12345" }, { host: "foreign.example" },
    { "x-forwarded-for": "203.0.113.1" }, { "sec-fetch-site": "cross-site" },
  ];
  for (const headers of denied) {
    assert.equal((await GET(new Request(url, { headers: { origin, ...headers } }))).status, 403);
    assert.equal((await post(payload, headers)).status, 403);
  }
  const missing = new Request(url, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  });
  assert.equal((await POST(missing)).status, 403);
  assert.equal((await GET(new Request(url))).status, 403);
  process.env.DEEPLISTENER_COURSE_PACK = "relative";
  assert.equal((await GET(new Request(url, { headers: { origin } }))).status, 403);
  assert.equal((await post(payload)).status, 403);
  assert.equal(network.mock.callCount(), 0);
});

test("validates consent, bounded JSON, provider and first attempt before any network request", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  for (const bad of [
    "{", { input, provider: "openai" }, { ...payload, consent: "true" }, { ...payload, consent: false },
    { ...payload, provider: "custom" }, { ...payload, model: "untrusted" },
    { ...payload, input: { ...input, attempt: " " } },
    { ...payload, input: { ...input, lessonId: "m99" } },
    { ...payload, input: { ...input, source: "x".repeat(6001) } },
  ]) assert.equal((await post(bad)).status, 400);
  assert.equal((await post(payload, { "content-type": "text/plain" })).status, 415);
  assert.equal((await post(payload, { "content-length": "70000" })).status, 413);
  const oversized = "界".repeat(23000);
  assert.equal((await post(oversized)).status, 413);
  assert.equal((await post(oversized, { "content-length": "1" })).status, 413);
  assert.equal((await post({ ...payload, provider: "gemini" })).status, 503);
  assert.equal(network.mock.callCount(), 0);
});

test("discovery tolerates offline Ollama and returns no-store public options only", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("private-value"); });
  const response = await GET(new Request(url, { headers: { "sec-fetch-site": "same-origin" } }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const list = await response.json();
  assert.ok(Array.isArray(list));
  assert.deepEqual(list.filter((item) => item.ready).map((item) => item.id), ["openai"]);
  assert.ok(!JSON.stringify(list).includes("private-value"));
  assert.equal(network.mock.callCount(), 1);
});

test("returns feedback directly with server provenance and no learner database", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({
    model: "spoofed", at: 1, choices: [{ message: { content: JSON.stringify(output) } }],
  }));
  const start = Date.now();
  const response = await post(payload);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const feedback = await response.json();
  assert.ok(feedback.at >= start && feedback.at <= Date.now());
  assert.deepEqual(feedback, { ...output, provider: "openai", model: "synthetic", at: feedback.at });
});

test("provider failures, untrusted output and oversize replies fail closed without fallback", async (t) => {
  const failures = [
    () => new Response("private-value", { status: 401 }),
    () => { throw new Error("private-value"); },
    () => Response.json({ choices: [{ message: { content: "invalid" } }] }),
    () => Response.json({ choices: [{ message: { content: JSON.stringify({ ...output, quote: "invented" }) } }] }),
    () => Response.json({ choices: [{ message: { content: JSON.stringify({ ...output, answer: "private-value" }) } }] }),
    () => Response.json({ choices: [{ message: { content: JSON.stringify(output) } }], extra: "x".repeat(140000) }),
  ];
  let next = failures[0];
  const network = t.mock.method(globalThis, "fetch", async () => next());
  for (next of failures) {
    const response = await post(payload);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const text = await response.text();
    assert.ok(!text.includes("private-value") && !text.includes(input.source));
  }
  assert.equal(network.mock.callCount(), failures.length);
});

test("rate limits and timeouts keep distinct statuses without upstream details", async (t) => {
  let timedOut = false;
  t.mock.method(globalThis, "fetch", async () => {
    if (timedOut) throw new DOMException("private-value", "TimeoutError");
    return new Response("private-value", { status: 429 });
  });
  const busy = await post(payload);
  assert.equal(busy.status, 429);
  assert.equal(await busy.json(), null);
  timedOut = true;
  const timeout = await post(payload);
  assert.equal(timeout.status, 504);
  assert.equal(await timeout.json(), null);
});

test("Go cannot be routed routine tutoring or run without balance protection confirmation", async()=>{
 const coding={...input,mode:"code"};
 assert.equal((await post({...payload,provider:"opencodeGo",goBalanceOff:true})).status,400);
 assert.equal((await post({...payload,input:coding,provider:"opencodeGo"})).status,400);
 assert.equal((await post({...payload,input:coding,provider:"opencodeGo",goBalanceOff:true})).status,412);
});
