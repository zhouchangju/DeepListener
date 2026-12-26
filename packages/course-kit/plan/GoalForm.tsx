"use client";
import { useState, useRef, useEffect } from "react";
import { Check, X, Plus, Trash2 } from "lucide-react";
import type { LessonSummary, Tab } from "../schema";
import {
  actions,
  addDays,
  guidedTasks,
  schedule,
  studyDays,
  revision,
  type Task,
  type Goal,
} from "./model";
import s from "./plan.module.css";

const kinds: Tab[] = ["watch", "read", "write", "review"];
const scopes = ["英语读写", "HCI", "ML4T", "自定义"] as const;
type Scope = (typeof scopes)[number];
const titles = {
  英语读写: "用英语讲清两门课的概念",
  HCI: "HCI · 理解设计与评估",
  ML4T: "ML4T · 读懂实验，解释结果",
  自定义: "",
};
function lessonsFor(scope: Scope, rows: LessonSummary[]) {
  return rows.filter(
    (r) =>
      scope === "英语读写" ||
      (scope === "HCI" ? r.course === "CS6750" : scope === "ML4T" && r.course === "CS7646"),
  );
}
function presets(scope: Scope, rows: LessonSummary[]) {
  if (scope === "英语读写") return rows.filter((r) => r.id === "h01" || r.id === "m09").map((r) => r.id);
  return lessonsFor(scope, rows)
    .slice(0, 3)
    .map((r) => r.id);
}

export default function GoalForm({
  rows,
  original,
  now,
  submit,
  close,
  busy,
}: {
  rows: LessonSummary[];
  original?: Goal;
  now: string;
  submit: (goal: Goal) => Promise<void>;
  close: () => void;
  busy: boolean;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [scope, setScope] = useState<Scope>(rows.length ? "英语读写" : "自定义");
  const [title, setTitle] = useState(original?.title ?? titles[scope]);
  const [start, setStart] = useState(original?.start ?? now);
  const [due, setDue] = useState(original?.due ?? addDays(now, 6));
  const [pace, setPace] = useState<"daily" | "weekday" | "weekend">("daily");
  const [selected, setSelected] = useState(() => (original ? [] : presets(scope, rows)));
  const [modes, setModes] = useState<Tab[]>(["read", "write"]);
  const [minutes, setMinutes] = useState({ watch: 10, read: 20, write: 20, review: 5 });
  const [retained, setRetained] = useState<Task[]>(original?.tasks ?? []);
  const [extra, setExtra] = useState(""),
    [customMinutes, setCustomMinutes] = useState(15);
  const [planDate, setPlanDate] = useState(original?.due ?? now);
  const [redistribute, setRedistribute] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [addLessons, setAddLessons] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const available = lessonsFor(scope, rows);
  const custom = (): Task => ({
    id: crypto.randomUUID(),
    kind: "custom",
    title: extra.trim(),
    date: planDate,
    minutes: customMinutes,
  });
  const activeIds = original && !addLessons ? [] : selected;
  const newTasks = guidedTasks(
    activeIds,
    kinds.filter((k) => modes.includes(k)),
    minutes,
    start,
  ).filter((x) => !retained.some((t) => t.id === x.id));
  let dates: string[] = [];
  try {
    dates = studyDays(start, due, pace);
  } catch {
    dates = [];
  }
  const count = repeat ? dates.length : 1;
  const extras = () =>
    repeat ? studyDays(start, due, pace).map((date) => ({ ...custom(), date })) : [custom()];
  const total = retained.length + newTasks.length + (extra.trim() ? count : 0);
  const estimate =
    retained.concat(newTasks).reduce((n, t) => n + t.minutes, 0) +
    (extra.trim() ? customMinutes * count : 0);
  function setTemplate(value: Scope) {
    setScope(value);
    setTitle(titles[value]);
    setSearch("");
    setSelected(presets(value, rows));
    setModes(value === "英语读写" ? ["read", "write"] : ["watch", "read", "write"]);
  }
  async function save() {
    if (!title.trim() || !total) {
      setError("请填写目标名称，并至少安排一项任务。");
      return;
    }
    try {
      const old = extra.trim() ? [...retained, ...extras()] : retained;
      const tasks = redistribute
        ? schedule([...old, ...newTasks], start, due, pace)
        : [...(newTasks.length ? schedule(newTasks, start, due, pace) : []), ...old];
      if (tasks.length > 500) throw Error("单个目标最多 500 项，请缩短日期或减少任务。");
      if (tasks.some((t) => t.date < start || t.date > due))
        throw Error("任务日期超出计划，请调整任务日期或重新排期。");
      if (tasks.some((t) => !Number.isInteger(t.minutes) || t.minutes < 1 || t.minutes > 600))
        throw Error("请给每项任务安排 1 至 600 分钟。");
      await submit({
        id: original?.id ?? crypto.randomUUID(),
        ...revision(original),
        title: title.trim(),
        tasks,
        start,
        due,
        archived: original?.archived ?? false,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    }
  }
  return (
    <dialog
      className={s.dialog}
      ref={modal}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className={s.row}>
          <h2>{original ? "编辑目标" : "新建学习目标"}</h2>
          <button type="button" disabled={busy} onClick={close} aria-label="关闭">
            <X size={20} />
          </button>
        </div>
        {!original && (
          <div className={s.pills}>
            {scopes.map((x) => (
              <button type="button" key={x} aria-pressed={scope === x} onClick={() => setTemplate(x)}>
                {x}
              </button>
            ))}
          </div>
        )}
        <label>
          目标名称
          <input
            required
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如，能独立写出英文实验小结"
          />
        </label>
        <div className={s.dates}>
          <label>
            开始日期
            <input
              type="date"
              required
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                setPlanDate(e.target.value);
              }}
            />
          </label>
          <label>
            截止日期
            <input
              type="date"
              required
              min={start}
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
        </div>
        {original && (
          <label className={s.inline}>
            <input
              type="checkbox"
              checked={addLessons}
              onChange={(e) => setAddLessons(e.target.checked)}
            />
            追加课节练习
          </label>
        )}
        {((!original && scope !== "自定义") || addLessons) && (
          <>
            <div className={s.row}>
              <strong>课节 · 已选 {selected.length} 讲</strong>
              <button
                type="button"
                onClick={() =>
                  setSelected(selected.length === available.length ? [] : available.map((r) => r.id))
                }
              >
                {selected.length === available.length ? "取消全选" : "全选课节"}
              </button>
            </div>
            <input
              aria-label="筛选课节"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索课号或标题"
            />
            <div className={s.choices}>
              {available
                .filter((r) =>
                  (r.title + r.course + r.code).toLowerCase().includes(search.toLowerCase()),
                )
                .map((r) => (
                  <label key={r.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(r.id)}
                      onChange={() =>
                        setSelected((v) =>
                          v.includes(r.id) ? v.filter((i) => i !== r.id) : [...v, r.id],
                        )
                      }
                    />
                    {r.course.slice(2)} · {r.code} {r.title}
                  </label>
                ))}
            </div>
            <strong>每讲练什么 · 预计分钟</strong>
            <div className={s.steps}>
              {kinds.map((kind) => (
                <div key={kind}>
                  <label>
                    <input
                      type="checkbox"
                      checked={modes.includes(kind)}
                      onChange={() =>
                        setModes((v) => (v.includes(kind) ? v.filter((k) => k !== kind) : [...v, kind]))
                      }
                    />
                    {actions[kind].label}
                  </label>
                  <input
                    aria-label={actions[kind].label + "分钟"}
                    type="number"
                    min={1}
                    max={600}
                    disabled={!modes.includes(kind)}
                    value={minutes[kind] || ""}
                    onChange={(e) => setMinutes({ ...minutes, [kind]: Number(e.target.value) })}
                  />
                </div>
              ))}
            </div>
            <small>
              按选课顺序排期。已有提交计入覆盖。精听需本人确认，写作含造句首答，复习需先收藏。
            </small>
          </>
        )}
        {original && (
          <label className={s.inline}>
            <input
              type="checkbox"
              checked={redistribute}
              onChange={(e) => setRedistribute(e.target.checked)}
            />
            按新日期重新排期，保留原有勾选
          </label>
        )}
        {((!original && scope !== "自定义") || redistribute || repeat || addLessons) && (
          <label>
            学习日
            <select value={pace} onChange={(e) => setPace(e.target.value as typeof pace)}>
              <option value="daily">每天</option>
              <option value="weekday">周一至周五</option>
              <option value="weekend">周末</option>
            </select>
          </label>
        )}
        {retained.length > 0 && (
          <div className={s.retained}>
            {retained.map((t) => (
              <div key={t.id}>
                <span>
                  {t.lesson?.toUpperCase()} {t.title}
                </span>
                <input
                  type="date"
                  aria-label={t.title + "日期"}
                  disabled={redistribute}
                  value={t.date}
                  onChange={(e) =>
                    setRetained(
                      retained.map((r) => (r.id === t.id ? { ...r, date: e.target.value } : r)),
                    )
                  }
                />
                <input
                  type="number"
                  aria-label={t.title + "分钟"}
                  min={1}
                  max={600}
                  value={t.minutes || ""}
                  onChange={(e) =>
                    setRetained(
                      retained.map((r) =>
                        r.id === t.id ? { ...r, minutes: Number(e.target.value) } : r,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  onClick={() => setRetained(retained.filter((r) => r.id !== t.id))}
                  aria-label={"移除" + t.title}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
        <label>
          补充待办
          <input
            maxLength={120}
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder="例如，找同学盲读实验报告"
          />
        </label>
        <label className={s.inline}>
          <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
          每个学习日重复这项待办{repeat ? " · 共 " + dates.length + " 天" : ""}
        </label>
        <div className={s.custom}>
          <input
            type="date"
            disabled={repeat}
            aria-label="补充待办日期"
            value={planDate}
            onChange={(e) => setPlanDate(e.target.value)}
          />
          <input
            type="number"
            min={1}
            max={600}
            aria-label="补充待办分钟"
            value={customMinutes || ""}
            onChange={(e) => setCustomMinutes(Number(e.target.value))}
          />
          <button
            type="button"
            disabled={!extra.trim() || (repeat && !dates.length)}
            onClick={() => {
              setRetained([...retained, ...extras()]);
              setExtra("");
            }}
          >
            <Plus size={15} />
            添加
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className={s.formFoot}>
          <small>
            {total} 项 · 预计 {estimate} 分钟
            {dates.length && total
              ? " · 平均 " + Math.ceil(estimate / dates.length) + " 分钟/学习日"
              : ""}
          </small>
          <button type="submit" className="dl-button" data-variant="default" disabled={busy}>
            <Check size={16} />
            {original ? "保存修改" : "创建目标"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
