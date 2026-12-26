"use client";

import { useRef, useState, useEffect } from "react";
import {
  ArrowRight,
  X,
  Sparkles,
  BookOpen,
  Radio,
  ChartSpline,
  Waypoints,
  Inbox,
  RefreshCw,
  History as HistoryIcon,
} from "lucide-react";
import {
  coachInput,
  isSubscription,
  recommendation,
  type CoachProps,
  type Feedback,
  type CoachInput,
  type Provider,
  type Mode,
} from "./index";
import { resolveContext } from "./context";
import { inbox, saveTicket, type Ticket } from "./exchange";
import { remember, dueCount, memoryItems } from "./memory";
import Memory from "./MemoryPanel";
import Experiments from "./ExperimentsPanel";
import Reflection from "./ReflectionPanel";
import Oral from "./OralPanel";
import Offline from "./OfflinePanel";
import s from "./panel.module.css";

const sections = {
  ask: ["问导师", Sparkles],
  find: ["查原文", BookOpen],
  lab: ["图解", ChartSpline],
  oral: ["答辩", Radio],
  memory: ["复测", HistoryIcon],
  week: ["复盘", Waypoints],
  box: ["收件箱", Inbox],
} as const;
type Page = keyof typeof sections;
const labels = {
  code: "编程辅导",
  ask: "课程答疑",
  review: "首稿批改",
  retry: "核对修改",
  oral: "英文追问",
  drill: "换题练习",
  recap: "七天复盘",
};
const issueNames = {
  clear: "未发现关键问题",
  meaning: "原意理解",
  scope: "范围与条件",
  evidence: "证据与推断",
  language: "语言表达",
  concept: "概念理解",
  unknown: "依据不足",
};
const hints = {
  code: "贴一小段自己的练习代码，说明卡在哪里。请勿粘贴作业。",
  ask: "用一个直观例子解释这段材料，再问我一个检验理解的问题。",
  review: "先检查关键事实和数字。如果没有明确的错误，请肯定合理的部分，并向我提问。",
  retry: "我的修改解决了原来的问题吗？请用证据说明。",
  drill: "围绕这段材料里最容易误解的条件，换一个情境出一道英文题。",
  oral: "根据我的回答，用英文追问一个问题。",
  recap: "根据这些学习记录，提出一项有证据的调整建议。",
};
type Result = { input: CoachInput; feedback: Feedback; task: string };
type Props = CoachProps & { close: () => void; checking?: boolean; refresh?: () => void; start?: Page };
function safeTime(mark: number) {
  return new Date(mark).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CoachPanel(props: Props) {
  const { lesson, progress, term, tab, models, ask, patch, close } = props;
  const context = resolveContext(lesson, progress, tab, term);
  const modal = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const tickets = inbox(progress.fields, lesson.id);
  const [page, setPage] = useState<Page>(props.start ?? (ask ? "ask" : "find"));
  const [provider, setProvider] = useState<Provider>("ollama");
  const [compare, setCompare] = useState(false);
  const [other, setOther] = useState<Feedback>();
  const [showApi, setShowApi] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState(false);
  const [result, setResult] = useState<Result>();
  const [ticket, setTicket] = useState<Ticket>();
  const [followUp, setFollowUp] = useState("");
  const [topic, setTopic] = useState("");
  const [retry, setRetry] = useState("");
  const [clock] = useState(() => Date.now());
  const [mode, setMode] = useState<Mode>(props.initial?.mode ?? (context.attempt ? "review" : "ask"));
  const [custom, setCustom] = useState<CoachInput | undefined>(props.initial);
  const [question, setQuestion] = useState(props.initial?.question ?? "");
  const [task, setTask] = useState(context.taskId);
  const [accepted, setAccepted] = useState(false);
  const [includeMemory, setIncludeMemory] = useState(false);
  const known = memoryItems(props.byId).filter(
    (item) => item.lessonId === lesson.id && item.practicedAt === undefined,
  );
  const concerns = [...new Set(known.map((item) => issueNames[item.issue]))].join("、");
  const recommended = models.find((m) => m.id === recommendation(mode));
  const alternate = models.find((m) => m.id === (provider === "codex" ? "antigravity" : "codex"));
  const canCompare =
    (provider === "codex" || provider === "antigravity") &&
    !!alternate?.ready &&
    (mode === "review" || mode === "retry");
  const second = canCompare && compare ? alternate : undefined;
  function choose(id: Provider) {
    setProvider(id);
    setConsent(false);
    setCompare(false);
    setError("");
  }
  const selected = models.find((m) => m.id === provider);
  const local = provider === "ollama";
  const due = dueCount(props.byId, clock);
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => {
      controller.current?.abort();
      el.close();
    };
  }, []);
  function navigate(key: Page) {
    if (sending) return;
    setPage(key);
    setError("");
    setMessage("");
    setConsent(false);
    body.current?.scrollTo(0, 0);
  }
  function noteReadingHelp(input: CoachInput) {
    if (
      tab === "read" &&
      input.mode === "ask" &&
      !progress.fields["read.reviewed"] &&
      progress.fields["read.assisted"] !== "yes"
    ) {
      patch({ fields: { ...progress.fields, "read.assisted": "yes" } });
    }
  }
  function prepare(input?: CoachInput, id = context.taskId, row?: Ticket) {
    navigate("ask");
    if (provider === "opencodeGo" && input?.mode !== "code") choose("ollama");
    setOther(undefined);
    setCompare(false);
    setCustom(input);
    setMode(input?.mode ?? "ask");
    setTask(id);
    setQuestion(input?.question ?? "");
    setIncludeMemory(false);
    setRetry("");
    setPreview(!!row);
    if (row?.feedback) noteReadingHelp(row.input);
    setTicket(row);
    setAccepted(false);
    setResult(row?.feedback ? { feedback: row.feedback, input: row.input, task: id } : undefined);
  }
  function compose(input: CoachInput) {
    prepare(input, lesson.id + "." + input.mode + "." + input.source.slice(0, 44));
  }
  const enter: CoachProps["enter"] = (id, t) => {
    close();
    props.enter(id, t);
  };
  const jump = (time: number) => {
    close();
    props.jump(time);
  };
  const tools = { ...props, enter, jump, compose };
  const source =
    mode === "review" && tab === "read"
      ? [lesson.reading.title, lesson.reading.prompt, lesson.reading.body].join("\n").slice(0, 6000)
      : context.source;
  const prepared: CoachInput = {
    ...(custom ?? {
      lessonId: lesson.id,
      mode,
      source,
      attempt: mode === "review" ? context.attempt : "",
      previous:
        includeMemory && concerns
          ? "本课本人确认过的难点类别为" + concerns + "。仅供参考，不能推断本次也犯了错。"
          : "",
    }),
    question: question.trim() || (mode === "code" ? "" : hints[mode]),
  };
  const ready = coachInput.safeParse(prepared);
  function act(kind: Mode) {
    prepare();
    setMode(kind);
  }
  function stageReply() {
    if (!result || !retry.trim()) return;
    const drill = result.input.mode === "drill";
    prepare(
      {
        lessonId: lesson.id,
        mode: drill ? "review" : "retry",
        question: drill ? hints.review : hints.retry,
        source: drill ? result.feedback.question : result.input.source,
        attempt: retry.trim(),
        previous: drill
          ? ""
          : [
              result.input.attempt.slice(0, 650),
              result.feedback.answer.slice(0, 900),
              result.feedback.question.slice(0, 350),
            ].join("\n"),
      },
      result.task + (drill ? ".transfer" : ""),
    );
  }
  async function submit() {
    if (!ask || sending || props.checking || !selected?.ready || (!local && !consent) || !ready.success)
      return;
    const ctrl = new AbortController();
    controller.current = ctrl;
    setOther(undefined);
    setResult(undefined);
    setSending(true);
    setError("");
    setMessage("");
    setConsent(false);
    setAccepted(false);
    try {
      const responses = await Promise.allSettled([
        ask(ready.data, provider, ctrl.signal),
        ...(second ? [ask(ready.data, second.id, ctrl.signal)] : []),
      ]);
      if (ctrl.signal.aborted) return;
      const replies = responses.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
      const failure = responses.find((r) => r.status === "rejected");
      if (!replies.length) throw failure?.reason;
      const feedback = replies[0];
      setOther(replies[1]);
      if (failure) setError("一位导师未能返回有效讲评。仅显示成功的一份。");
      noteReadingHelp(ready.data);
      setResult({ input: ready.data, feedback, task });
      setRetry(mode === "review" ? context.revision : "");
      setPreview(false);
      requestAnimationFrame(() =>
        output.current?.scrollIntoView({ block: "start", behavior: "instant" }),
      );
    } catch (e) {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "请求未完成，请重试。");
    } finally {
      if (controller.current === ctrl) {
        controller.current = null;
        setSending(false);
      }
    }
  }
  function keep(input: CoachInput, feedback?: Feedback) {
    try {
      const fields = saveTicket(progress.fields, task, input, feedback, ticket);
      patch({ fields });
      setMessage(
        feedback
          ? "已放入本课收件箱，可导出给另一台设备。"
          : "已留待电脑处理。请导出本课记录，在电脑导入后打开本课收件箱。",
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法保存");
    }
  }
  const answer = result?.feedback;
  return (
    <dialog
      aria-label="课程导师"
      ref={modal}
      className={s.dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className={s.head}>
        <div className={s.flex}>
          <span className={s.mark}>
            <Sparkles size={17} />
          </span>
          <b>课程导师</b>
          {props.saveWarning && <small role="alert">{props.saveWarning}</small>}
          <small>
            {lesson.course}　{lesson.code}
          </small>
        </div>
        <button type="button" aria-label="关闭导师" onClick={close}>
          <X size={19} />
        </button>
      </div>
      <nav aria-label="导师工具" className={s.tabs}>
        {(Object.keys(sections) as Page[]).map((key) => {
          const [label, Icon] = sections[key];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={page === key}
              disabled={sending}
              onClick={() => navigate(key)}
            >
              <Icon size={16} />
              {label}
              {key === "memory" && due > 0 ? " " + due : ""}
              {key === "box" && tickets.length ? " " + tickets.length : ""}
            </button>
          );
        })}
      </nav>
      <div className={s.body} ref={body}>
        {page === "find" && <Offline {...tools} query={term} />}
        {page === "memory" && <Memory {...tools} />}
        {page === "lab" && <Experiments {...tools} topic={topic} />}
        {page === "oral" && <Oral {...tools} followUp={followUp || undefined} />}
        {page === "week" && <Reflection {...tools} />}
        {page === "box" && (
          <section>
            <h2>本课收件箱</h2>
            <p>保存的提问、材料片段和反馈随学习记录手动交换。导入后不会自动请求模型。</p>
            {!tickets.length && (
              <p className={s.notice}>
                还没有留存内容。可将手机上的问题带回电脑，或把电脑的讲评带到手机。
              </p>
            )}
            {tickets.map((row) => (
              <div className={s.ticket} key={row.id}>
                <small>
                  {row.feedback ? "有讲评 · " + row.feedback.model : "待处理"} · {labels[row.input.mode]}{" "}
                  · {safeTime(row.created)}
                </small>
                <p>{row.input.question || row.input.source.slice(0, 90)}</p>
                <div className={s.flex}>
                  <button onClick={() => prepare(row.input, row.task, row)}>
                    {row.feedback ? "查看讲评" : "打开问题"}
                  </button>
                  <button
                    onClick={() => {
                      const fields = { ...progress.fields };
                      delete fields["coach.ticket." + row.id];
                      patch({ fields });
                      setMessage("已从当前收件箱移除。此前导出的版本仍保留。");
                    }}
                  >
                    移出收件箱
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
        {page === "ask" && (
          <>
            <div className={s.row}>
              <strong>{custom ? labels[mode] : context.label}</strong>
              <button disabled={sending} onClick={() => prepare()}>
                回到当前材料
              </button>
            </div>
            {!custom && (
              <div className={s.flex}>
                {(["ask", "review", "drill", "code"] as const)
                  .filter((k) => k !== "code" || lesson.course === "CS7646")
                  .map((k) => (
                    <button
                      key={k}
                      disabled={sending || (k === "review" && !context.attempt)}
                      aria-pressed={mode === k}
                      onClick={() => act(k)}
                    >
                      {labels[k]}
                    </button>
                  ))}
              </div>
            )}
            {!context.attempt && !custom && (
              <small>要批改首稿，请先在精读或写作中独立提交。这里不会代写作业。</small>
            )}
            {!custom && mode === "ask" && (
              <div className={s.suggestions}>
                {["只给我一个提示", "拆解这段英文的逻辑", "Explain in simple English"].map((t) => (
                  <button
                    key={t}
                    disabled={sending}
                    onClick={() => {
                      setQuestion(t);
                      setConsent(false);
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
            <label className={s.label}>
              你想弄清什么？
              <textarea
                aria-label="导师问题"
                rows={2}
                maxLength={1600}
                value={question}
                disabled={sending}
                onChange={(e) => {
                  setQuestion(e.target.value);
                  setConsent(false);
                }}
                placeholder={hints[mode]}
              />
            </label>
            {!custom && concerns && (
              <label className={s.prior}>
                <input
                  type="checkbox"
                  disabled={sending}
                  checked={includeMemory}
                  onChange={(event) => {
                    setIncludeMemory(event.target.checked);
                    setConsent(false);
                  }}
                />{" "}
                本次参考已确认的难点类别 · {concerns}
              </label>
            )}
            <details
              className={s.preview}
              open={preview || !local}
              onToggle={(e) => setPreview(e.currentTarget.open)}
            >
              <summary>
                核对本次内容 · {prepared.source.length} 字符材料{prepared.attempt ? " + 本人作答" : ""}
              </summary>
              <b>问题</b>
              <p>{prepared.question}</p>
              <b>依据</b>
              <p>{prepared.source}</p>
              {prepared.attempt && (
                <>
                  <b>我的原话</b>
                  <p>{prepared.attempt}</p>
                </>
              )}
              {prepared.previous && (
                <>
                  <b>上一轮</b>
                  <p>{prepared.previous}</p>
                </>
              )}
            </details>
            {!ready.success && (
              <p role="alert">
                {mode === "code" && !question.trim()
                  ? "请先写下你的编程问题。"
                  : "本次内容超出长度或缺少必要材料，请选择较短的段落或作答。"}
              </p>
            )}
            {ask ? (
              <div className={s.setup}>
                <div className={s.row}>
                  <select
                    aria-label="选择导师模型"
                    value={provider}
                    disabled={sending}
                    onChange={(e) => choose(e.target.value as Provider)}
                  >
                    {!models.length && <option value="ollama">正在检查本机服务</option>}
                    {models
                      .filter((m) => m.local || isSubscription(m.id) || showApi)
                      .map((m) => (
                        <option
                          key={m.id}
                          value={m.id}
                          disabled={!m.ready || (m.id === "opencodeGo" && mode !== "code")}
                        >
                          {m.local ? "本机" : isSubscription(m.id) ? "订阅" : "API"} · {m.label}
                          {!m.ready
                            ? " · 未就绪"
                            : m.id === "opencodeGo" && mode !== "code"
                              ? " · 仅编程辅导"
                              : ""}
                        </option>
                      ))}
                  </select>
                  <button
                    disabled={sending || props.checking}
                    onClick={() => {
                      setConsent(false);
                      props.refresh?.();
                    }}
                    aria-label="刷新模型状态"
                    title="读取订阅额度"
                  >
                    <RefreshCw size={16} />
                  </button>
                </div>
                {props.checking && <small role="status">正在核对客户端状态…</small>}
                {recommended?.ready && recommended.id !== provider && (
                  <button
                    className={s.suggest}
                    disabled={sending}
                    onClick={() => choose(recommended.id)}
                  >
                    {labels[mode]}推荐 · {recommended.label}　选用
                  </button>
                )}
                {local ? (
                  <small>
                    {selected?.ready
                      ? "本机处理，不上传课文或作答。"
                      : "本机模型未就绪，仍可查原文、保存问题。"}
                  </small>
                ) : (
                  <>
                    <small>
                      {selected?.model} · {selected?.status ?? "独立 API，可能按量收费"}{" "}
                      {selected?.quota}
                    </small>
                    {canCompare && alternate && (
                      <label>
                        <input
                          type="checkbox"
                          checked={compare}
                          disabled={sending}
                          onChange={(e) => {
                            setCompare(e.target.checked);
                            setConsent(false);
                          }}
                        />
                        交叉评审 · 请 {alternate.label} 独立审阅同一份原稿
                      </label>
                    )}
                    {selected?.ready && (
                      <label>
                        <input
                          type="checkbox"
                          disabled={sending}
                          checked={consent}
                          onChange={(e) => setConsent(e.target.checked)}
                        />
                        我确认材料允许发送，
                        {isSubscription(provider)
                          ? provider === "opencodeGo"
                            ? "已关闭 Go 超额使用余额，仅用于编程练习，"
                            : "已确认订阅设置不使用额外积分，"
                          : "同意按 API 计费，"}
                        本次发送至 {selected.label}
                        {second ? " 和 " + second.label : ""}
                      </label>
                    )}
                  </>
                )}
                <details className={s.config}>
                  <summary>订阅管理与费用保护</summary>
                  <p>
                    只调用你勾选的服务。点击刷新向官方客户端查询额度，不发送课文。未显示额度时请到对应客户端核对。
                  </p>
                  {models
                    .filter((m) => isSubscription(m.id))
                    .map((m) => (
                      <div className={s.subscription} key={m.id}>
                        <b>{m.label}</b>
                        <span>{m.status}</span>
                        <small>
                          {m.model}　{m.quota}
                        </small>
                      </div>
                    ))}
                  <button
                    disabled={sending || props.checking}
                    onClick={() => {
                      setConsent(false);
                      props.refresh?.();
                    }}
                  >
                    {props.checking ? "正在查询…" : "刷新订阅额度"}
                  </button>
                  <p>
                    登录由 Mac 上的官方客户端管理。Codex 和 Gemini 发送前检查额度，查询失败即暂停。Go
                    仅限 ML4T 编程辅导，请先在控制台关闭 Use
                    balance。服务商的积分和自动充值设置需在原账户管理。
                  </p>
                  <label>
                    <input
                      type="checkbox"
                      disabled={sending}
                      checked={showApi}
                      onChange={(e) => {
                        setShowApi(e.target.checked);
                        choose("ollama");
                      }}
                    />
                    本次打开导师时显示按量计费的 API
                  </label>
                  <small>
                    客户端可能保留会话。请勿发送正式作业、考题、同学作品或敏感材料。服务失败不会自动切换。
                  </small>
                </details>
              </div>
            ) : (
              <small>离线设备可查原文、做实验和复测。模型答疑请保存问题后带到电脑。</small>
            )}
            <div className={s.flex}>
              {ask &&
                (!sending ? (
                  <button
                    className="dl-button" data-variant="default"
                    disabled={
                      props.checking || !ready.success || !selected?.ready || (!local && !consent)
                    }
                    onClick={() => void submit()}
                  >
                    {local
                      ? "请本机导师分析"
                      : second
                        ? "提交两位导师独立评审"
                        : "本次发送至 " + selected?.label}
                    <ArrowRight size={16} />
                  </button>
                ) : (
                  <>
                    <span role="status" className={s.thinking}>
                      正在核对材料…
                    </span>
                    <button
                      onClick={() => {
                        controller.current?.abort();
                        setSending(false);
                        setMessage("已取消本次请求。");
                      }}
                    >
                      取消
                    </button>
                  </>
                ))}
              {!sending && (
                <button disabled={!ready.success} onClick={() => keep(prepared)}>
                  保存问题到收件箱
                </button>
              )}
            </div>
            {error && <p role="alert">{error} 没有自动切换模型。</p>}
            {!props.saveWarning && message && (
              <p role="status" className={s.notice}>
                {message}
              </p>
            )}
            {result && answer && (
              <section className={s.answer} ref={output}>
                <div className={s.row}>
                  <b>
                    {labels[result.input.mode]}
                    {["review", "retry"].includes(result.input.mode) && " · " + issueNames[answer.issue]}
                  </b>
                  <small>
                    {answer.model} · {safeTime(answer.at)}
                  </small>
                </div>
                {other && (
                  <div className={s.compare}>
                    <b>{other.issue === answer.issue ? "两份讲评的分类一致" : "两份讲评的判断有分歧"}</b>
                    <p>
                      {issueNames[answer.issue]} / {issueNames[other.issue]} · 请对照双方引文判断。
                    </p>
                    <button
                      disabled={sending}
                      onClick={() => {
                        setOther(answer);
                        setResult({ ...result, feedback: other });
                        setAccepted(false);
                        setMessage("");
                      }}
                    >
                      切换查看另一份
                    </button>
                    <small>{other.model}</small>
                    <p>{other.answer}</p>
                    {other.quote && <blockquote>{other.quote}</blockquote>}
                    {other.learnerQuote && <blockquote>{other.learnerQuote}</blockquote>}
                    <strong>当前讲评 · {answer.model}</strong>
                  </div>
                )}
                <small>请对照原文判断。模型可能误解限定词或推断过度，存疑时可继续追问。</small>
                <p>{answer.answer}</p>
                {answer.quote && (
                  <blockquote>
                    <small>材料原句</small>
                    {answer.quote}
                  </blockquote>
                )}
                {answer.learnerQuote && (
                  <blockquote>
                    <small>我的原话</small>
                    {answer.learnerQuote}
                  </blockquote>
                )}
                {answer.question && <p className={s.question}>{answer.question}</p>}
                <div className={s.flex}>
                  {result.input.attempt &&
                    answer.learnerQuote &&
                    !["clear", "unknown"].includes(answer.issue) && (
                      <button
                        disabled={accepted || sending}
                        onClick={() => {
                          const delta = remember(progress, result.task, result.input, {
                            ...answer,
                            at: Date.now(),
                          });
                          if (delta.fields) patch(delta);
                          setAccepted(true);
                          setMessage(
                            delta.fields
                              ? "已加入复测。七天后在「复测」中换材料再练。"
                              : "该任务已有同类记录。",
                          );
                        }}
                      >
                        {accepted ? "已确认" : "确认错因，安排复测"}
                      </button>
                    )}
                  <button disabled={sending} onClick={() => keep(result.input, answer)}>
                    保存这次讲评
                  </button>
                  <button
                    disabled={sending}
                    onClick={() =>
                      prepare(
                        {
                          ...result.input,
                          mode: "ask",
                          question: "",
                          attempt: "",
                          previous: [result.input.question, answer.answer].join("\n").slice(0, 1900),
                        },
                        result.task,
                      )
                    }
                  >
                    继续追问
                  </button>
                  <button
                    disabled={sending}
                    onClick={() => {
                      setTopic(result.input.question + " " + answer.answer);
                      navigate("lab");
                    }}
                  >
                    用图验证
                  </button>
                  {result.input.mode === "oral" && answer.question && (
                    <button
                      disabled={sending}
                      onClick={() => {
                        setFollowUp(answer.question);
                        navigate("oral");
                      }}
                    >
                      继续答辩
                    </button>
                  )}
                </div>
                {answer.issue !== "unknown" &&
                  result.input.mode !== "recap" &&
                  result.input.mode !== "oral" && (
                    <>
                      <label className={s.label}>
                        {result.input.mode === "drill" ? "独立作答" : "试着自己再解释一次"}
                        <textarea
                          value={retry}
                          rows={3}
                          maxLength={4800}
                          onChange={(e) => setRetry(e.target.value)}
                        />
                      </label>
                      <div className={s.flex}>
                        <button disabled={sending || !retry.trim()} onClick={stageReply}>
                          准备核对我的回答
                        </button>
                        <button
                          disabled={sending}
                          onClick={() =>
                            prepare(
                              {
                                ...result.input,
                                mode: "drill",
                                question: hints.drill,
                                attempt: "",
                                previous: answer.answer.slice(0, 900),
                              },
                              result.task,
                            )
                          }
                        >
                          换一个情境练习
                        </button>
                      </div>
                    </>
                  )}
                <small>引文经过文本匹配，模型判断仍需对照材料。不会自动改变能力等级。</small>
              </section>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
