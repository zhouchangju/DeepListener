"use client";
import { useState, useEffect } from "react";
import type { LessonSummary, Progress, Tab } from "../schema";
import {
  actions,
  addDays,
  distance,
  type Entry,
  type Goal,
  type Receipt,
  type activities,
} from "./model";
import s from "./plan.module.css";

export const compact = (day: string) => day.slice(5).replace("-", "/");
export const weekday = (day: string) => "日一二三四五六"[new Date(day).getUTCDay()];

export function Pace({
  goal,
  items,
  now,
  choose,
}: {
  goal: Goal;
  items: Entry[];
  now: string;
  choose: (day: string) => void;
}) {
  const [cursor, setCursor] = useState<number>();
  const lastDate = items.reduce(
    (last, t) => (t.finished && t.finished > last && t.finished <= now ? t.finished : last),
    goal.due,
  );
  const length = distance(goal.start, lastDate) + 1;
  const end = Math.min(length - 1, Math.max(0, distance(goal.start, now)));
  const pos = Math.min(length - 1, cursor ?? end);
  const selected = addDays(goal.start, pos);
  const data = (index: number) => {
    const date = addDays(goal.start, index);
    return {
      date,
      scheduled: items.filter((t) => t.date <= date).length,
      actual: items.filter((t) => t.done && t.finished && t.finished <= date).length,
    };
  };
  const W = 520,
    H = 142,
    X = (n: number) => 35 + (W - 53) * (length === 1 ? 0.5 : n / (length - 1)),
    Y = (n: number) => H - 12 - (n * (H - 29)) / items.length;
  const sample = new Set([
    0,
    length - 1,
    end,
    ...items.flatMap((t) =>
      [t.date, t.finished]
        .filter(Boolean)
        .map((d) => Math.min(length - 1, Math.max(0, distance(goal.start, d!)))),
    ),
  ]);
  const points = Array.from(sample)
    .sort((a, b) => a - b)
    .map((i) => ({ ...data(i), i }));
  function line(key: "scheduled" | "actual") {
    if (length === 1) return "M35 " + Y(data(0)[key]) + "H502";
    return points
      .filter((p) => key === "scheduled" || p.i <= end)
      .map((p, i) => (i ? "H" + X(p.i) + "V" : "M" + X(p.i) + " ") + Y(p[key]))
      .join(" ");
  }
  const point = data(pos),
    unknown = items.filter((t) => t.done && !t.finished).length;
  return (
    <div className={s.chart}>
      <div className={s.row}>
        <b>累计完成</b>
        <div className={s.legend}>
          <span>实际</span>
          <span>计划</span>
        </div>
      </div>
      <div className={s.plot}>
        <svg
          viewBox={"0 0 " + W + " " + H}
          role="img"
          aria-label="累计任务进度，虚线为计划，实线为有日期的实际完成数"
        >
          {[0, 0.5, 1].map((f) => (
            <line
              key={f}
              x1="24"
              y1={Y(items.length * f)}
              x2={W - 18}
              y2={Y(items.length * f)}
              stroke="var(--border)"
            />
          ))}
          {[0, items.length].map((n) => (
            <text key={n} x={27} textAnchor="end" y={Y(n) + 5} fontSize={13} fill="currentColor">
              {n}
            </text>
          ))}
          <path
            d={line("scheduled")}
            fill="none"
            stroke="var(--chart-3)"
            strokeWidth="2.6"
            strokeDasharray="6 5"
          />
          {now >= goal.start && (
            <path
              d={line("actual")}
              fill="none"
              stroke="var(--primary)"
              strokeWidth="3.6"
              strokeLinejoin="round"
            />
          )}
          {now >= goal.start && (
            <circle cx={X(end)} cy={Y(data(end).actual)} r="4.5" fill="var(--primary)" />
          )}
          <line x1={X(pos)} x2={X(pos)} y1="10" y2={H - 9} stroke="currentColor" opacity=".32" />
          <circle cx={X(pos)} cy={Y(point.scheduled)} r="4" fill="var(--chart-3)" />
          {selected <= now && (
            <circle
              cx={X(pos)}
              cy={Y(point.actual)}
              r="6"
              fill="var(--primary)"
              stroke="var(--card)"
              strokeWidth="2"
            />
          )}
        </svg>
        <input
          type="range"
          min="0"
          max={length - 1}
          value={pos}
          aria-label="查看计划日期"
          aria-valuetext={selected}
          onChange={(e) => setCursor(+e.target.value)}
        />
      </div>
      <div className={s.row}>
        <small>{compact(goal.start)}</small>
        <button onClick={() => choose(selected)}>
          {compact(selected)}　{selected <= now ? "完成 " + point.actual + " · " : ""}计划{" "}
          {point.scheduled} 项
        </button>
        <small>{compact(lastDate)}</small>
      </div>
      <small>
        {length > 1 ? "拖动查看，点日期筛选。" : "单日计划。"}
        {unknown > 0 ? "有 " + unknown + " 项旧记录没有日期，仅计入总进度。" : ""}
      </small>
    </div>
  );
}

const types: (Receipt["kind"] | "manual")[] = ["watch", "read", "write", "rewrite", "review", "manual"];
const names = {
  manual: "手动勾选",
  watch: "精听确认",
  read: "精读自测",
  write: "写作首稿",
  rewrite: "改写",
  review: "卡片复习",
};
const colors = ["var(--chart-4)", "var(--chart-2)", "var(--chart-1)", "var(--chart-3)", "var(--chart-6)", "var(--chart-7)"];

export function Insights({
  rows,
  byId,
  events,
  now,
  enter,
  overview,
}: {
  rows: LessonSummary[];
  byId: Record<string, Progress>;
  events: ReturnType<typeof activities>;
  overview?: (filter: string) => React.ReactNode;
  now: string;
  enter: (id: string, tab: Tab) => void;
}) {
  const [period, setPeriod] = useState(7),
    [focus, setFocus] = useState<string>(),
    [filter, setFilter] = useState("all");
  const [lesson, setLesson] = useState<string>();
  const [kind, setKind] = useState<Receipt["kind"] | "manual">();
  const included = (id: string) => filter === "all" || id.startsWith(filter);
  const history = events.filter((r) => included(r.lesson));
  const dates = Array.from({ length: period }, (_, i) => addDays(now, i - period + 1));
  const groups = dates.map((date) =>
    history.filter((r) => r.date === date && (!kind || r.kind === kind)),
  );
  const peak = Math.max(1, ...groups.map((g) => g.length));
  const counts = groups.flat();
  const daily = focus && dates.includes(focus) ? groups[dates.indexOf(focus)] : counts;
  const previous = history.filter(
    (r) =>
      r.date && r.date < dates[0] && r.date >= addDays(dates[0], -period) && (!kind || r.kind === kind),
  );
  const active = groups.filter((g) => g.length > 0).length;
  const find = (id: string) => rows.find((r) => r.id === id);
  const cards = Object.entries(byId).flatMap(([id, p]) =>
    included(id) ? p.cards.map((c) => ({ ...c, lesson: id })) : [],
  );
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const due = cards.filter((c) => c.due <= clock).sort((a, b) => a.due - b.due);
  const recorded = history.filter((r) => r.date && r.date >= dates[0] && r.date <= now);
  const good = recorded.filter((r) => r.signal === "good").length;
  const again = recorded.filter((r) => r.signal === "again").length;
  const assisted = recorded.filter((r) => r.kind === "read" && r.signal === "assisted").length;
  const read = recorded.filter((r) => r.kind === "read").length;
  const old = history.filter((r) => !r.date).length;
  const detail = lesson ? find(lesson) : null;
  const hasPrior = history.some((e) => e.date && e.date < dates[0]);
  const difference = counts.length - previous.length;
  const ratings = [
    { name: "复习自评 · 能解释", part: good, total: good + again, color: "var(--chart-2)" },
    { name: "精读自测 · 使用辅助", part: assisted, total: read, color: "var(--chart-3)" },
  ];

  return (
    <>
      <div className={s.row}>
        <div className={s.pills}>
          {[
            ["all", "全部"],
            ["h", "HCI"],
            ["m", "ML4T"],
          ].map(([id, title]) => (
            <button
              key={id}
              aria-pressed={filter === id}
              onClick={() => {
                setFilter(id);
                setLesson(undefined);
                setFocus(undefined);
              }}
            >
              {title}
            </button>
          ))}
        </div>
        <div className={s.pills}>
          {[7, 28].map((p) => (
            <button
              key={p}
              aria-pressed={period === p}
              onClick={() => {
                setPeriod(p);
                setFocus(undefined);
              }}
            >
              近 {p} 天
            </button>
          ))}
        </div>
      </div>
      {overview?.(filter)}
      <div className={s.summary}>
        <div>
          <small>有记录的天数</small>
          <strong>
            {active}
            <em> / {period}</em>
          </strong>
        </div>
        <div>
          <small>{kind ? names[kind] : "学习记录"}</small>
          <strong>
            {counts.length}
            <em> 次</em>
          </strong>
        </div>
        <div>
          <small>前 {period} 天</small>
          <strong>
            {hasPrior ? previous.length : "—"}
            <em>{hasPrior ? " 次" : " 无记录"}</em>
          </strong>
        </div>
        <div>
          <small>到期卡片</small>
          <strong>
            {due.length}
            <em> 张</em>
          </strong>
        </div>
      </div>
      <div className={s.box}>
        <div className={s.row}>
          <h3>每天留下了什么</h3>
          <small>
            {compact(dates[0])} 至 {compact(now)} · 点击类别或日期
          </small>
        </div>
        <div className={s.keys}>
          {types.map((t, i) => (
            <button
              key={t}
              aria-pressed={kind === t}
              onClick={() => setKind((v) => (v === t ? undefined : t))}
            >
              <i style={{ background: colors[i] }} />
              {names[t]} {recorded.filter((r) => r.kind === t).length}
            </button>
          ))}
        </div>
        <div className={s.columns}>
          {dates.map((d, i) => (
            <button
              key={d}
              aria-pressed={focus === d}
              aria-label={d + " " + groups[i].length + " 次"}
              title={d + " · " + groups[i].length + " 次"}
              onClick={() => setFocus((v) => (v === d ? undefined : d))}
            >
              <span>
                {period === 7 && groups[i].length > 0 && <b>{groups[i].length}</b>}
                {types.map((t, j) => (
                  <i
                    key={t}
                    style={{
                      height: (groups[i].filter((r) => r.kind === t).length / peak) * 82 + "%",
                      background: colors[j],
                    }}
                  />
                ))}
              </span>
              <small>
                {period === 7 ? weekday(d) : i % 7 === 0 || i === 27 ? Number(d.slice(-2)) : ""}
              </small>
            </button>
          ))}
        </div>
        {hasPrior && (
          <div className={s.paceNote}>
            相比前 {period} 天，{kind ? names[kind] : "记录数"}
            {difference === 0 ? "持平" : (difference > 0 ? "多 " : "少 ") + Math.abs(difference) + " 次"}
            。<small>比较的是练习量，不是语言水平。</small>
          </div>
        )}
        <p>
          {focus ? compact(focus) : "这段时间"} ·{" "}
          {daily.length ? daily.length + " 条记录" : "暂无符合条件的记录"}
          {old ? "。另有 " + old + " 条历史记录没有日期，仅显示在课节图中。" : ""}
        </p>
        {daily.some((r) => r.kind === "manual") && (
          <details>
            <summary>查看手动完成的待办</summary>
            {daily.map((r) =>
              r.kind === "manual" ? (
                <p key={r.key}>
                  {compact(r.date)}　{r.title}
                </p>
              ) : null,
            )}
          </details>
        )}
        <div className={s.links}>
          {Array.from(new Set(daily.filter((r) => r.kind !== "manual").map((r) => r.lesson))).map(
            (id) => (
              <button key={id} onClick={() => setLesson(id)}>
                {find(id)?.title ?? id} ·{" "}
                {daily.filter((r) => r.lesson === id && r.kind !== "manual").length}
              </button>
            ),
          )}
        </div>
        <small>手动勾选为本人自报，同项练习提交后只计提交。浏览与反复打开不计。天数随类别筛选。</small>
      </div>
      <div className={s.box}>
        <div className={s.row}>
          <h3>课节覆盖</h3>
          <small>全部历史 · 每格一讲 · 点格子继续</small>
        </div>
        {(["CS6750", "CS7646"] as const).map((c) => {
          const lessons = rows.filter((l) => included(l.id) && l.course === c);
          if (!lessons.length) return null;
          return (
            <div className={s.cover} key={c}>
              <div className={s.row}>
                <b>{c === "CS6750" ? "HCI" : "ML4T"}</b>
                <small>
                  {lessons.filter((l) => history.some((e) => e.lesson === l.id)).length} /{" "}
                  {lessons.length} 讲有记录
                </small>
              </div>
              <div>
                {lessons.map((l) => {
                  const seen = new Set(history.filter((e) => e.lesson === l.id).map((e) => e.kind));
                  return (
                    <button
                      key={l.id}
                      title={l.code + " " + l.title}
                      aria-label={l.title + " · " + seen.size + " 类记录"}
                      onClick={() => setLesson(l.id)}
                      aria-pressed={lesson === l.id}
                      data-depth={Math.min(seen.size, 3)}
                    >
                      {l.id.slice(1)}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        <small>格内是读写册编号。颜色由浅至深表示 0、1、2、3 类及以上活动，不代表掌握。</small>
        {detail && (
          <section className={s.detail}>
            <strong>
              {detail.code}　{detail.title}
            </strong>
            <p>
              {types
                .map(
                  (t) =>
                    names[t] +
                    " " +
                    history.filter((r) => r.lesson === detail.id && r.kind === t).length,
                )
                .join("　")}
            </p>
            <div className={s.links}>
              {(["watch", "read", "write", "review"] as Tab[]).map((t) => (
                <button key={t} onClick={() => enter(detail.id, t)}>
                  {actions[t].label}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      <div className={s.box}>
        <h3>下次先练什么</h3>
        {ratings
          .filter((m) => m.total)
          .map((m) => (
            <div className={s.rate} key={m.name}>
              <small>{m.name}</small>
              <span>
                <i style={{ width: (m.part * 100) / m.total + "%", background: m.color }} />
              </span>
              <b>
                {m.part} / {m.total}
              </b>
            </div>
          ))}
        <p>
          {good + again
            ? "这段时间的复习自评中，" + good + " 次能解释，" + again + " 次仍有疑问。"
            : "还没有这段时间的复习自评。"}
          {read ? "精读自测 " + read + " 次，其中 " + assisted + " 次使用过辅助。" : ""}
        </p>
        {due.length ? (
          <button
            className="dl-button" data-variant="default"
            disabled={!find(due[0].lesson)}
            onClick={() => enter(due[0].lesson, "review")}
          >
            复习最早到期的一张
          </button>
        ) : (
          <small>暂无到期卡片。提交量与自评只能说明练习情况，独立迁移另行复测。</small>
        )}
      </div>
    </>
  );
}

export function InsightLayout({ children }: { children: React.ReactNode }) {
  return <div className={s.planner}>{children}</div>;
}
