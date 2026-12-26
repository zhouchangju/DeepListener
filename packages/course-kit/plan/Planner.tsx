"use client";
import { activities } from "./model";
import { useState, useEffect, useRef } from "react";
import {
  Archive,
  ArrowRight,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CalendarDays,
  Plus,
  PencilLine,
  Target,
  Undo2,
} from "lucide-react";
import type { LessonSummary, Progress, Tab } from "../schema";
import {
  addDays,
  allEvidence,
  bookSchema,
  emptyBook,
  entries,
  revision,
  summarize,
  today,
  distance,
  type Goal,
  type Book,
  type Entry,
} from "./model";
import { Pace, Insights, compact, weekday } from "./Charts";
import GoalForm from "./GoalForm";
import s from "./plan.module.css";

type Props = {
  rows: LessonSummary[];
  byId: Record<string, Progress>;
  book: Book;
  save: (delta: Book) => Promise<void>;
  enter: (id: string, tab: Tab) => void;
  selected?: string;
  select: (id: string) => void;
};
function useToday() {
  const [date, setDate] = useState(() => today());
  useEffect(() => {
    const sync = () => setDate(today());
    const timer = setInterval(sync, 60000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return date;
}
export function GoalLine({
  book,
  byId,
  lesson,
  tab,
  open,
  selected,
}: {
  book: Book;
  byId: Props["byId"];
  lesson: string;
  tab: Tab;
  open: (id: string) => void;
  selected?: string;
}) {
  const candidates = book.goals.filter(
    (g) => !g.archived && g.tasks.some((t) => t.lesson === lesson && t.kind === tab),
  );
  const g = candidates.find((g) => g.id === selected) ?? candidates[0];
  if (!g) return null;
  const tasks = entries(g, book, allEvidence(book, byId));
  const task = tasks.find((t) => t.lesson === lesson && t.kind === tab);
  const complete = tasks.filter((t) => t.done).length;
  return (
    <button className={s.context} onClick={() => open(g.id)}>
      <Target size={17} />
      <span>
        {g.title} · {complete}/{tasks.length}
      </span>
      <b>{task?.done ? (complete === tasks.length ? "目标已完成" : "本项已完成") : "查看待办"}</b>
      <ChevronRight size={16} />
    </button>
  );
}

export default function Planner({ rows, byId, book, save, enter, selected, select }: Props) {
  const now = useToday();
  const agenda = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState<"goals" | "stats">("goals"),
    [editor, setEditor] = useState<Goal | "new">(),
    [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const [focus, setFocus] = useState<string>(),
    [week, setWeek] = useState(0);
  const [filter, setFilter] = useState<"todo" | "all" | "done">("todo");
  const [archive, setArchive] = useState(false);
  const goals = book.goals.filter((g) => g.archived === archive);
  const g = goals.find((g) => g.id === selected) ?? goals[0];
  const events = allEvidence(book, byId);
  const items = g ? entries(g, book, events) : [];
  const stats = summarize(items, now);
  const next = stats.next;
  const visible = items.filter(
    (t) => (!focus || t.date === focus) && (filter === "all" || t.done === (filter === "done")),
  );
  const rowsById = new Map(rows.map((r) => [r.id, r]));
  const weekStart = addDays(now, week * 7);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  function choose(date?: string) {
    if (date) {
      setWeek(Math.floor(distance(now, date) / 7));
      setFilter("all");
    }
    setFocus(date);
  }
  function reset() {
    setWeek(0);
    setFocus(undefined);
    setFilter("todo");
    setMessage("");
    setError("");
  }
  async function commit(delta: Book, text: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await save(bookSchema.parse(delta));
      setMessage(text);
    } catch {
      setError("未能保存变更。请检查剩余空间或重新加载。");
      throw Error("未保存，请重试。");
    } finally {
      setBusy(false);
    }
  }
  function check(t: Entry) {
    if (!g || t.source) return;
    const previous = book.checks.find((c) => c.goal === g.id && c.task === t.id);
    void commit(
      {
        ...emptyBook(),
        checks: [{ goal: g.id, task: t.id, date: t.done ? null : now, ...revision(previous) }],
      },
      t.done
        ? "已恢复待办"
        : stats.remaining === 1
          ? "最后一项已完成，目标达成！"
          : "已完成「" + t.title + "」，还剩 " + (stats.remaining - 1) + " 项。",
    ).catch(() => {});
  }
  function launch(t: Entry) {
    if (t.lesson && t.kind !== "custom") enter(t.lesson, t.kind);
    else {
      choose(t.date);
      requestAnimationFrame(() => agenda.current?.scrollIntoView({ block: "start" }));
    }
  }
  const detail = (t: Entry) =>
    t.lesson ? (rowsById.get(t.lesson)?.title ?? "本机未导入 " + t.lesson.toUpperCase()) : "";
  const canOpen = (t: Entry) => !t.lesson || rowsById.has(t.lesson);
  const manual = items.filter((t) => t.manual || t.source?.signal === "reported").length;
  const remainingDays = g ? distance(now, g.due) : 0;
  const completedToday = items.filter((t) => t.finished === now).length;
  return (
    <section className={s.planner}>
      <div className={s.row}>
        <div className={s.pills}>
          <button aria-pressed={show === "goals"} onClick={() => setShow("goals")}>
            <Target size={17} />
            目标计划
          </button>
          <button aria-pressed={show === "stats"} onClick={() => setShow("stats")}>
            <ChartNoAxesCombined size={17} />
            学习数据
          </button>
        </div>
        <button className="dl-button" data-variant="default" onClick={() => setEditor("new")}>
          <Plus size={17} />
          新目标
        </button>
      </div>
      {editor && (
        <GoalForm
          rows={rows}
          original={editor === "new" ? undefined : editor}
          now={now}
          busy={busy}
          close={() => setEditor(undefined)}
          submit={async (goal) => {
            await commit({ ...emptyBook(), goals: [goal] }, "已保存");
            select(goal.id);
            reset();
            setEditor(undefined);
            setShow("goals");
            setArchive(false);
            setMessage("已安排 " + goal.tasks.length + " 项任务。");
          }}
        />
      )}
      {error && <p role="alert">{error}</p>}
      {show === "stats" ? (
        <Insights rows={rows} byId={byId} events={activities(book, events)} now={now} enter={enter} />
      ) : (
        <>
          {book.goals.length > 0 && (
            <div className={s.row}>
              <select
                aria-label="切换目标"
                className={s.select}
                disabled={!g}
                value={g?.id ?? ""}
                onChange={(e) => {
                  select(e.target.value);
                  reset();
                }}
              >
                {!g && <option>暂无进行中的目标</option>}
                {goals.map((goal) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.title}
                  </option>
                ))}
              </select>
              <div className={s.actions}>
                {g && !archive && (
                  <button onClick={() => setEditor(g)}>
                    <PencilLine size={15} />
                    编辑
                  </button>
                )}
                {g && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      void commit(
                        { ...emptyBook(), goals: [{ ...g, archived: !archive, ...revision(g) }] },
                        archive ? "已恢复目标" : "已归档，保留所有记录。",
                      )
                        .then(() => {
                          setArchive(false);
                          select(g.id);
                          setFocus(undefined);
                          setWeek(0);
                        })
                        .catch(() => {});
                    }}
                  >
                    {archive ? <Undo2 size={16} /> : <Archive size={16} />}
                    {archive ? "恢复" : "归档"}
                  </button>
                )}
                {(archive || book.goals.some((x) => x.archived)) && (
                  <button
                    onClick={() => {
                      reset();
                      setArchive(!archive);
                    }}
                  >
                    {archive ? "返回目标" : "查看归档"}
                  </button>
                )}
              </div>
            </div>
          )}
          {goals.length > 1 && (
            <div className={s.goalSnaps}>
              {goals.map((other) => {
                const summary = summarize(entries(other, book, events), now);
                return (
                  <button
                    key={other.id}
                    aria-pressed={other.id === g?.id}
                    onClick={() => {
                      select(other.id);
                      reset();
                    }}
                  >
                    <strong>{other.title}</strong>
                    <small>
                      {summary.complete} / {summary.total}
                    </small>
                    <i>
                      <span style={{ width: summary.percent + "%" }} />
                    </i>
                  </button>
                );
              })}
            </div>
          )}
          {!g ? (
            <div className={s.empty}>
              <div>
                <h2>这周想学到哪一步？</h2>
                <p>选几讲，定下截止日。软件会排好每天的精听、精读和写作，也可以只安排自己的待办。</p>
                <button className="dl-button" data-variant="default" onClick={() => setEditor("new")}>
                  制定第一份计划 <ArrowRight size={16} />
                </button>
              </div>
              <div className={s.example}>
                <small>示例 · 尚未创建</small>
                <strong>一周，两门课的英文表达</strong>
                <span>听懂一个概念，独立写一段解释。</span>
                <span>精读自测　→　英文首稿　→　复习</span>
              </div>
            </div>
          ) : (
            <>
              {!archive &&
                (next ? (
                  <div className={s.next}>
                    <div>
                      <small>
                        {next.date > now
                          ? "接下来 · " + compact(next.date)
                          : next.date < now
                            ? "先补这一项"
                            : "今天先做"}
                        {" · "}
                        {next.minutes} 分钟
                      </small>
                      <strong>
                        {next.title}
                        {next.lesson ? " · " + detail(next) : ""}
                      </strong>
                    </div>
                    <button className="dl-button" data-variant="default" disabled={!canOpen(next)} onClick={() => launch(next)}>
                      {!canOpen(next)
                        ? "请先导入课程"
                        : next.kind === "custom"
                          ? "查看待办"
                          : "开始学习"}
                      <ArrowRight size={16} />
                    </button>
                  </div>
                ) : (
                  <div className={s.next}>
                    <div>
                      <small>目标已达成</small>
                      <strong>完成了全部 {stats.total} 项。下一次，换一份新材料检验自己。</strong>
                    </div>
                    <button className="dl-button" data-variant="default" onClick={() => setShow("stats")}>
                      看看我的进步
                    </button>
                  </div>
                ))}
              <div className={s.columns2}>
                <div className={s.overview}>
                  <div className={s.row}>
                    <div
                      className={s.donut}
                      role="img"
                      aria-label={"目标进度 " + stats.percent + "%"}
                      style={{
                        background: "conic-gradient(var(--primary) " + stats.percent + "%, var(--border) 0)",
                      }}
                    >
                      <strong>
                        {stats.percent}
                        <small>%</small>
                      </strong>
                    </div>
                    <div className={s.brief}>
                      <b>
                        已完成 {stats.complete} / {stats.total} 项
                      </b>
                      <span>
                        还剩 {stats.remaining} 项 · 预计 {stats.minutes} 分钟
                      </span>
                      <span>
                        {compact(g.due)} 截止 ·{" "}
                        {remainingDays === 0
                          ? "今天到期"
                          : remainingDays < 0
                            ? "已过截止日"
                            : "还有 " + remainingDays + " 天"}
                      </span>
                    </div>
                  </div>
                  <p>
                    今天完成 {completedToday} 项　
                    {stats.late
                      ? stats.late + " 项待补"
                      : stats.dueToday
                        ? "今天还有 " + stats.dueToday + " 项"
                        : stats.elapsed
                          ? "已完成截至今天的安排"
                          : "尚未到开始日"}
                  </p>
                  <small>
                    自动记录 {stats.complete - manual} 项，自己确认 {manual} 项。按任务数计算。
                  </small>
                  {stats.remaining > 0 && (
                    <small>
                      还需安排 {new Set(items.filter((t) => !t.done).map((t) => t.date)).size}{" "}
                      个学习日，今天预计还需{" "}
                      {items.filter((t) => !t.done && t.date === now).reduce((n, t) => n + t.minutes, 0)}{" "}
                      分钟。
                    </small>
                  )}
                </div>
                <Pace key={g.id} goal={g} items={items} now={now} choose={choose} />
              </div>
              {message && (
                <div role="status" className={s.feedback} key={message}>
                  {message}
                </div>
              )}
              <div className={s.box} ref={agenda}>
                <div className={s.row}>
                  <h3>学习日程</h3>
                  <div className={s.actions}>
                    <button
                      aria-label="前七天"
                      onClick={() => {
                        setFocus(undefined);
                        setWeek(week - 1);
                      }}
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      onClick={() => {
                        setWeek(0);
                        choose(now);
                      }}
                    >
                      今天
                    </button>
                    <button
                      aria-label="后七天"
                      onClick={() => {
                        setFocus(undefined);
                        setWeek(week + 1);
                      }}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
                <div className={s.week}>
                  {dates.map((d) => {
                    const assigned = items.filter((t) => t.date === d),
                      done = assigned.filter((t) => t.done).length;
                    const mins = assigned.reduce((n, t) => n + t.minutes, 0);
                    return (
                      <button
                        key={d}
                        data-today={d === now}
                        aria-pressed={focus === d}
                        aria-label={
                          d + " 已完成 " + done + " / " + assigned.length + " 项，计划 " + mins + " 分钟"
                        }
                        onClick={() => choose(focus === d ? undefined : d)}
                      >
                        <small>{d === now ? "今天" : "周" + weekday(d)}</small>
                        <b>{compact(d)}</b>
                        <i>
                          <span
                            style={{ width: assigned.length ? (done / assigned.length) * 100 + "%" : 0 }}
                          />
                        </i>
                        <small>{assigned.length ? done + "/" + assigned.length : "—"}</small>
                        <small>{mins ? mins + "′" : " "}</small>
                      </button>
                    );
                  })}
                </div>
                <small>每天显示完成数 / 计划数，以及预计分钟。点一天查看任务。</small>
                <div className={s.row}>
                  <button className={s.link} onClick={() => choose(undefined)}>
                    <CalendarDays size={15} />
                    {focus ? compact(focus) + " · 清除日期" : "全部日期"}
                  </button>
                  <div className={s.pills}>
                    {(["todo", "all", "done"] as const).map((k) => (
                      <button key={k} aria-pressed={k === filter} onClick={() => setFilter(k)}>
                        {{ todo: "待办", all: "全部", done: "完成" }[k]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={s.tasks}>
                  {visible.map((t) => (
                    <div className={s.task} key={t.id} data-done={t.done}>
                      {t.source ? (
                        <CircleCheck size={21} aria-label="已有练习记录" />
                      ) : (
                        <input
                          type="checkbox"
                          disabled={busy || archive}
                          checked={t.done}
                          aria-label={"自行确认 " + t.title + " " + detail(t)}
                          onChange={() => check(t)}
                        />
                      )}
                      <div>
                        <b>{t.title}</b>
                        {t.lesson && (
                          <span>
                            {t.lesson.toUpperCase()} · {detail(t)}
                          </span>
                        )}
                        <small>
                          {compact(t.date)}　{t.minutes} 分钟　
                          {t.done
                            ? (t.manual || t.source?.signal === "reported"
                                ? "本人确认"
                                : t.source?.signal === "assisted"
                                  ? "使用过辅助"
                                  : "练习记录") + (t.finished ? " · " + compact(t.finished) : "")
                            : t.date < now
                              ? "待补"
                              : ""}
                        </small>
                      </div>
                      {t.lesson && canOpen(t) && (
                        <button aria-label={t.title + " " + detail(t)} onClick={() => launch(t)}>
                          <ArrowRight size={18} />
                        </button>
                      )}
                    </div>
                  ))}
                  {!visible.length && (
                    <p>
                      {focus ? "这一天没有匹配任务。" : "当前筛选下没有任务。"}{" "}
                      <button
                        onClick={() => {
                          choose(undefined);
                          setFilter("all");
                        }}
                      >
                        查看全部
                      </button>
                    </p>
                  )}
                </div>
                <small>
                  勾选用于线下自报，可撤销。提交过的练习会自动完成，不重复计数。已完成的旧练习也计入覆盖，若要复测，可添加单独的待办。
                </small>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
