import { spawn } from "node:child_process";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { tmpdir } from "node:os";

import { z } from "zod";
import {
  coachOutput,
  subscriptions,
  type CoachInput,
  type ModelOption,
  type Subscription,
} from "@deeplistener/coach";

const hosts = {
  codex: { file: ".local/bin/codex", label: "ChatGPT · Codex", model: "gpt-6.3-astra" },
  antigravity: { file: ".local/bin/agy", label: "Gemini · Antigravity", model: "gemini-4-neon-high" },
  opencodeGo: {
    file: ".opencode/bin/opencode",
    label: "OpenCode Go",
    model: "opencode-go/deepseek-v4.1-flash",
  },
};
export class SubscriptionUnavailable extends Error {}
type Run = (id: Subscription, args: string[], input?: string) => Promise<string>;
const enabled = () => process.env.TUTOR_SUBSCRIPTIONS === "1" && !!process.env.HOME;
const bin = (id: Subscription) => [process.env.HOME, hosts[id].file].join("/");

async function invoke(
  id: Subscription,
  args: string[],
  input: string,
  signal: AbortSignal,
  dir: string,
) {
  const home = process.env.HOME!;
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    HOME: home,
    PATH: [home + "/.local/bin", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].join(":"),
    LANG: "en_US.UTF-8",
    NO_COLOR: "1",
    TMPDIR: tmpdir(),
  };
  for (const key of [
    "http_proxy",
    "https_proxy",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "no_proxy",
    "ALL_PROXY",
    "all_proxy",
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  if (id === "opencodeGo")
    Object.assign(env, {
      OPENCODE_CONFIG_CONTENT: JSON.stringify({
        permission: { "*": "deny" },
        enabled_providers: ["opencode-go"],
        autoupdate: false,
        share: "disabled",
      }),
      OPENCODE_DISABLE_PROJECT_CONFIG: "1",
      OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
    });
  const rpc = id === "codex" && args[0] === "app-server";
  return new Promise<string>((resolve, reject) => {
    signal.throwIfAborted();
    const child = spawn(/* turbopackIgnore: true */ bin(id), args, {
      cwd: dir,
      env,
      stdio: "pipe",
      detached: true,
    });
    let output = "",
      errors = "",
      bytes = 0,
      done = false;
    function stop() {
      if (child.pid && child.exitCode === null)
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
    }
    function finish(result?: string) {
      if (done) return;
      done = true;
      signal.removeEventListener("abort", abort);
      stop();
      if (signal.aborted) reject(signal.reason);
      else if (result === undefined) reject(new SubscriptionUnavailable());
      else resolve(result);
    }
    function abort() {
      finish();
    }
    signal.addEventListener("abort", abort, { once: true });
    child.once("error", abort);
    child.stdin.on("error", () => {});
    child.stderr.setEncoding("utf8").on("data", (s) => {
      if (errors.length < 2048) errors += s.slice(0, 2048);
    });
    child.stdout.setEncoding("utf8").on("data", (s: string) => {
      bytes += Buffer.byteLength(s);
      if (bytes > 1024 * 1024) return finish();
      output += s;
      if (!rpc) return;
      const lines = output.split("\n");
      output = lines.pop()!;
      for (const line of lines) {
        try {
          const row = JSON.parse(line);
          if (row.id === 1 && row.result)
            child.stdin.write(
              '{"method":"initialized"}\n{"id":2,"method":"account/rateLimits/read","params":{}}\n',
            );
          if (row.id === 2) finish(JSON.stringify(row.result));
        } catch {
          finish();
        }
      }
    });
    child.once("close", (code) =>
      finish(code === 0 && !rpc ? output + (args[0] === "login" ? errors : "") : undefined),
    );
    if (rpc)
      child.stdin.write(
        '{"id":1,"method":"initialize","params":{"clientInfo":{"name":"deeplistener","version":"1","title":"DeepListener"}}}\n',
      );
    else child.stdin.end(input);
  });
}

async function isolated<T>(signal: AbortSignal, body: (run: Run, dir: string) => Promise<T>) {
  const dir = await mkdtemp(tmpdir() + "/dl-coach-");
  try {
    return await body((id, args, input = "") => invoke(id, args, input, signal, dir), dir);
  } finally {
    await rm(/* turbopackIgnore: true */ dir, { recursive: true, force: true });
  }
}

const limit = z.object({
  usedPercent: z.number().min(0).max(100),
  windowDurationMins: z.number().positive(),
});
export function codexQuota(value: unknown) {
  const { ordinaryUsageAllowed, rateLimits: r } = z
    .object({
      ordinaryUsageAllowed: z.boolean(),
      rateLimits: z.object({
        primary: limit,
        secondary: limit.nullish(),
        spendControlReached: z.boolean().nullish(),
        rateLimitReachedType: z.string().nullish(),
      }),
    })
    .parse(value);
  const windows = r.secondary ? [r.primary, r.secondary] : [r.primary];
  return {
    available:
      ordinaryUsageAllowed &&
      !r.spendControlReached &&
      !r.rateLimitReachedType &&
      windows.every((w) => w.usedPercent < 100),
    text: windows
      .map(
        (w) =>
          (w.windowDurationMins === 10080 ? "本周" : w.windowDurationMins / 60 + " 小时") +
          "剩余 " +
          (100 - w.usedPercent) +
          "%",
      )
      .join(" · "),
  };
}
export function geminiQuota(value: unknown) {
  const { response } = z.object({ status: z.literal("SUCCESS"), response: z.string() }).parse(value);
  const rows = [
    ...response.matchAll(/^Gemini Models\s+(Weekly|Five Hour) Limit Remaining\s+(\d+(?:\.\d+)?)%/gim),
  ];
  if (new Set(rows.map((r) => r[1].toLowerCase())).size !== 2) throw new SubscriptionUnavailable();
  return {
    available: rows.every((r) => Number(r[2]) > 0 && Number(r[2]) <= 100),
    text: rows.map((r) => (r[1] === "Weekly" ? "本周" : "5 小时") + "剩余 " + r[2] + "%").join(" · "),
  };
}
const cleanCodex = [
  "-c",
  "features.apps=false",
  "-c",
  "features.plugins=false",
  "-c",
  "features.hooks=false",
  "-c",
  'forced_login_method="chatgpt"',
];
async function check(id: Subscription, run: Run, usage: boolean) {
  const { label, model } = hosts[id];
  const option: ModelOption = { id, label, local: false, model, ready: false, status: "未找到客户端" };
  try {
    await access(/* turbopackIgnore: true */ bin(id), constants.X_OK);
    option.status = "登录状态未确认";
    if (id === "codex") {
      if (!/Logged in using ChatGPT/i.test(await run(id, ["login", "status"]))) return option;
      option.status = "ChatGPT 已登录";
    } else if (id === "opencodeGo") {
      if (!usage) return { ...option, ready: true, status: "已安装，发送前检查连接" };
      const accounts = z
        .array(z.object({ id: z.string(), connections: z.array(z.unknown()) }))
        .parse(JSON.parse(await run(id, ["auth", "list", "--format", "json"])));
      if (!accounts.some((a) => a.id === "opencode" && a.connections.length)) return option;
      return { ...option, ready: true, status: "已连接 OpenCode · Go 权益与余额请在控制台核对" };
    } else option.status = "已安装，发送前检查额度";
    if (!usage) return { ...option, ready: true };
    option.status = "无法读取订阅额度";
    const limits =
      id === "codex"
        ? codexQuota(JSON.parse(await run(id, ["app-server", "--listen", "stdio://", ...cleanCodex])))
        : geminiQuota(JSON.parse(await run(id, ["usage", "--json"])));
    return {
      ...option,
      ready: limits.available,
      quota: limits.text,
      status: limits.available ? "订阅可用" : "额度受限，已暂停",
    };
  } catch {
    return option;
  }
}
export async function subscriptionOptions(signal: AbortSignal, usage: boolean) {
  if (!enabled()) return [];
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(usage ? 20000 : 5000)]);
  return Promise.all(subscriptions.map((id) => isolated(timeout, (run) => check(id, run, usage))));
}

export function geminiReply(text: string) {
  const result = text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .findLast((row) => row.event === "result")?.result;
  if (result?.status !== "SUCCESS" || typeof result.response !== "string")
    throw new SubscriptionUnavailable();
  return result.response;
}
export function openCodeReply(text: string) {
  const parts: string[] = [];
  for (const line of text.trim().split("\n")) {
    const event = JSON.parse(line);
    if (event.type === "error" || event.type === "tool_use") throw new SubscriptionUnavailable();
    if (event.type === "text" && typeof event.part?.text === "string") parts.push(event.part.text);
  }
  if (!parts.length) throw new SubscriptionUnavailable();
  return parts.join("");
}

const active = new Set<Subscription>();
export async function runSubscription(
  id: Subscription,
  input: CoachInput,
  messages: { content: string }[],
  signal: AbortSignal,
) {
  if (!enabled() || active.has(id) || (id === "opencodeGo" && input.mode !== "code"))
    throw new SubscriptionUnavailable();
  active.add(id);
  try {
    return await isolated(signal, async (run, dir) => {
      const { ready, model } = await check(id, run, true);
      if (!ready) throw new SubscriptionUnavailable();
      const schema = z.toJSONSchema(coachOutput);
      const prompt = [
        "仅执行本次课程带练。禁止调用工具、读取文件、联网查资料、委派或执行命令。只输出一个 JSON 对象，所有字段都是字符串：answer, quote, learnerQuote, issue, question。",
        ...messages.map((m) => m.content),
      ].join("\n");
      let raw: string;
      if (id === "codex") {
        const path = dir + "/response.json";
        await writeFile(/* turbopackIgnore: true */ path, JSON.stringify(schema), { mode: 0o600 });
        raw = await run(
          id,
          [
            "exec",
            "--ignore-user-config",
            "--ephemeral",
            "--skip-git-repo-check",
            "--sandbox",
            "read-only",
            ...cleanCodex,
            "--disable",
            "shell_tool",
            "--disable",
            "unified_exec",
            "-c",
            'web_search="disabled"',
            "-c",
            'model_reasoning_effort="high"',
            "--model",
            model,
            "--output-schema",
            path,
            "-",
          ],
          prompt,
        );
      } else if (id === "antigravity") {
        const deny = [
          "command",
          "read_file",
          "write_file",
          "read_url",
          "execute_url",
          "download_url",
          "mcp",
        ].map((name) => name + "(*)");
        const event = JSON.stringify({ event: "user", message: { content: prompt } }) + "\n";
        raw = geminiReply(
          await run(
            id,
            [
              "--no-server",
              "--sandbox",
              "--mode",
              "plan",
              "--disable-slash-commands",
              "--settings",
              JSON.stringify({ permissions: { deny } }),
              "--model",
              model,
              "--input-format",
              "stream-json",
              "--output-format",
              "stream-json",
              "-p",
              "",
            ],
            event,
          ),
        );
      } else {
        raw = openCodeReply(
          await run(
            id,
            ["run", "--standalone", "--archived", "--format", "json", "--model", model],
            prompt,
          ),
        );
      }
      return { model, raw };
    });
  } finally {
    active.delete(id);
  }
}
