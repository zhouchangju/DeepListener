"use client";

import { PageHeader, ErrorState } from "@deeplistener/design-system";
import { Button } from "@/components/ui/button";
import { useState, useEffect } from "react";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import { z } from "zod";
import { indexSchema, progressSchema, lessonId, type Tab } from "@deeplistener/course-kit/schema";
import {
  today,
  bookSchema,
  allEvidence,
  entries,
  summarize,
  activities,
  actions,
} from "@deeplistener/course-kit/plan";
import { Insights, InsightLayout } from "@deeplistener/course-kit/insights";
import { memoryItems } from "@deeplistener/coach/memory";
import { getCountdownDays } from "./date-utils";
import s from "./course-dashboard.module.css";

async function load(signal: AbortSignal) {
  const [catalog, plan, state] = await Promise.all(
    ["", "/plan", "/progress"].map(async (path) => {
      const r = await fetch("/api/courses" + path, { cache: "no-store", signal });
      if (!r.ok) throw Error();
      return r.json();
    }),
  );
  const rows = indexSchema.parse(catalog);
  const book = bookSchema.parse(plan);
  const { byId } = z.object({ byId: z.record(lessonId, progressSchema) }).parse(state);
  const evidence = allEvidence(book, byId);
  return { rows, book, byId, evidence, events: activities(book, evidence), memory: memoryItems(byId) };
}

type Data = Awaited<ReturnType<typeof load>>;
function url(id: string, tab: Tab) {
  return "/courses#" + id + "/" + tab;
}

function Overview({ data, filter, now }: { data: Data; filter: string; now: number }) {
  const { rows, events, book, evidence, memory } = data;
  const active = rows.filter((row) => filter === "all" || row.id.startsWith(filter));
  const ids = new Set(active.map((row) => row.id));
  const scope = filter === "h" ? "HCI" : filter === "m" ? "ML4T" : "OMSCS";
  const goals = book.goals
    .filter((g) => !g.archived)
    .map((g) => ({
      due: g.due,
      items: entries(g, book, evidence).filter((t) => (t.lesson ? ids.has(t.lesson) : filter === "all")),
    }));
  const deadline = goals
    .filter((g) => g.items.some((t) => !t.done))
    .map((g) => g.due)
    .sort()[0];
  const days = deadline ? getCountdownDays(new Date(now), new Date(deadline + "T00:00:00")) : 0;
  const tasks = goals.flatMap((g) => g.items).sort((a, b) => a.date.localeCompare(b.date));
  const stats = summarize(tasks, today(new Date(now)));
  const next = stats.next;
  const due = memory.filter((i) => ids.has(i.lessonId) && !i.practicedAt && i.dueAt <= now);
  const attempted = new Set(
    events.filter((e) => ids.has(e.lesson) && e.kind !== "manual").map((e) => e.lesson),
  );
  const upcoming = active.find((r) => r.id === next?.lesson);
  const target =
    next && upcoming && next.kind !== "custom" ? url(upcoming.id, next.kind) : "/courses#plan";
  const title = next
    ? next.kind === "custom"
      ? next.title
      : actions[next.kind].verb
    : stats.total
      ? "计划已完成"
      : "安排学习计划";
  return (
    <section className={s.cards} aria-label={scope + " 学习进度"}>
      <article className={s.hero}>
        <span>
          {scope} · {next ? next.date : "下一步"}
        </span>
        <strong>{title}</strong>
        <p>
          {upcoming?.title ??
            (stats.total ? "可以安排一次新材料复测。" : "选几讲，设定读写目标与日期。")}
        </p>
        {deadline && (
          <small>
            最近目标 · {deadline}{" "}
            {deadline < today(new Date(now))
              ? "已到期"
              : days === 0
                ? "今天到期"
                : "还剩 " + days + " 天"}
          </small>
        )}
        <a href={target}>
          {target === "/courses#plan" ? "打开学习计划" : "继续练习"} <ArrowUpRight size={16} />
        </a>
      </article>
      <article>
        <span>进行中的目标 · 任务完成度</span>
        <strong>{stats.total ? stats.percent + "%" : "暂无任务"}</strong>
        <progress value={stats.complete} max={stats.total || 1} aria-label="任务完成度" />
        <p>
          已完成 {stats.complete} 项 · 剩余 {stats.remaining} 项
        </p>
        <small>
          今天待办 {stats.dueToday} 项 · 逾期 {stats.late} 项
        </small>
      </article>
      <article>
        <span>有练习记录的课节 · 累计</span>
        <strong>
          {attempted.size} <small>/ {active.length} 讲</small>
        </strong>
        <progress value={attempted.size} max={active.length || 1} aria-label="课节练习覆盖率" />
        <p>仅计入有练习的课节，不代表掌握。</p>
        {due.length ? (
          <a href={url(due[0].lessonId, "review")}>{due.length} 项复测到期 · 打开本课导师</a>
        ) : (
          <small>暂无到期的导师复测</small>
        )}
      </article>
    </section>
  );
}
export default function CourseDashboard() {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let pending: AbortController | undefined;
    const refresh = () => {
      pending?.abort();
      const ctrl = (pending = new AbortController());
      load(ctrl.signal)
        .then((result) => {
          if (!ctrl.signal.aborted) {
            setData(result);
            setError(false);
          }
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setError(true);
        });
    };
    refresh();
    const timer = setInterval(() => setNow(Date.now()), 60000);
    window.addEventListener("focus", refresh);
    return () => {
      pending?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return (
    <section className={s.dashboard}>
      <PageHeader
        title="学习分析"
        description="OMSCS · 课程与英语"
        actions={<Button asChild variant="outline"><a href="/courses#plan"><CalendarDays />学习计划</a></Button>}
      />
      {error ? (
        <ErrorState>未能读取课程记录，请确认课程盘已连接并刷新。</ErrorState>
      ) : !data ? (
        <p role="status">正在读取课程记录…</p>
      ) : (
        <InsightLayout>
          <Insights
            rows={data.rows}
            byId={data.byId}
            events={data.events}
            now={today(new Date(now))}
            overview={(filter) => <Overview data={data} filter={filter} now={now} />}
            enter={(id, tab) => location.assign(url(id, tab))}
          />
        </InsightLayout>
      )}
    </section>
  );
}
