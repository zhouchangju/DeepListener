"use client";
import Launcher from "@deeplistener/coach/launcher";
import { askTutor, loadModels, transcribeClip } from "./tutor-client";
import Planner, { GoalLine } from "@deeplistener/course-kit/planner";
import { emptyBook, combine, record, type Book } from "@deeplistener/course-kit/plan";

import Exchange from "./Exchange";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import {
  BookOpen,
  ChartNoAxesCombined,
  BookOpenCheck,
  Captions,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Headphones,
  NotebookPen,
  PanelRight,
  PenLine,
  Search,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import {
  emptyProgress,
  type Lesson,
  type LessonSummary,
  type PanelProps,
  type Progress,
  type Tab,
} from "@deeplistener/course-kit";
import Lexicon from "@deeplistener/lexicon";
import Reading from "@deeplistener/reading";
import Writing from "@deeplistener/writing";
import Watch from "@/components/courses/watch";
import Review from "@deeplistener/course-kit/review";
import { createProgressQueue, type SaveStatus, type Snapshots } from "./progress-queue";
import s from "./studio.module.css";

const courseNames = { CS6750: "Human-Computer Interaction", CS7646: "Machine Learning for Trading" };
const modes = {
  watch: { label: "听课", icon: Headphones, panel: Watch },
  read: { label: "精读", icon: BookOpen, panel: Reading },
  write: { label: "写作", icon: PenLine, panel: Writing },
  review: { label: "复习", icon: BookOpenCheck, panel: Review },
};
const saveLabels = {
  saved: "本机已保存",
  saving: "保存中",
  offline: "保存失败，点击重试",
  conflict: "其他窗口已修改，请先导出再刷新",
};
const ids = Object.keys(modes) as Tab[];
const pilots = ["h01", "m09"];

async function request<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/courses" + path, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

function Count({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const start = Number(el.textContent),
      since = performance.now();
    let frame = 0;
    function tick(t: number) {
      const p = matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 1
        : Math.min(1, (t - since) / 420);
      if (el) el.textContent = String(Math.round(start + (value - start) * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={ref}>0</span>;
}

function ripple(event: MouseEvent<HTMLElement>) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const button = (event.target as HTMLElement).closest("button");
  if (!button || !button.isConnected) return;
  const rect = button.getBoundingClientRect(),
    dot = document.createElement("i");
  dot.className = s.ripple;
  dot.style.left = (event.detail ? event.clientX : rect.left + rect.width / 2) + "px";
  dot.style.top = (event.detail ? event.clientY : rect.top + rect.height / 2) + "px";
  document.body.appendChild(dot);
  dot.addEventListener("animationend", () => dot.remove(), { once: true });
  window.setTimeout(() => dot.remove(), 800);
}

type Library = { rows: LessonSummary[]; queue: ReturnType<typeof createProgressQueue> };
type Opened = { lesson: Lesson; progress: Progress };

export default function CourseStudio() {
  const [book, setBook] = useState<Book>(emptyBook);
  const [planning, setPlanning] = useState(false);
  const [selected, select] = useState<string>();
  const [library, setLibrary] = useState<Library>();
  const [opened, setOpened] = useState<Opened>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [filter, setFilter] = useState("");
  const [course, setCourse] = useState("all");
  const [save, setSave] = useState<SaveStatus>("saved");
  const [term, setTerm] = useState("");
  const [rail, setRail] = useState(true);
  const [seek, setSeek] = useState(0);
  const [burst, setBurst] = useState(0);
  const [last, setLast] = useState("");
  const fetchRef = useRef<AbortController | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  const open = useCallback(async (lib: Library, id: string, tab?: Tab) => {
    fetchRef.current?.abort();
    const controller = new AbortController();
    fetchRef.current = controller;
    lib.queue.flush();
    setError("");
    setBusy(true);
    try {
      const lesson = await request<Lesson>("/" + id, controller.signal);
      if (controller.signal.aborted) return;
      const previous = lib.queue.byId[id];
      const progress = { ...(previous ?? emptyProgress()), ...(tab ? { tab } : {}) };
      setPlanning(false);
      lib.queue.byId[id] = progress;
      setOpened({ lesson, progress });
      setTerm("");
      setRail(true);
      setLast(id);
      if (!previous || previous.tab !== progress.tab) lib.queue.change(id, { tab: progress.tab });
      window.history.replaceState(null, "", "#" + id);
      top.current?.closest("main")?.scrollTo(0, 0);
    } catch {
      if (!controller.signal.aborted) setError("课节加载失败，请检查本地课程包。");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    let queue: Library["queue"] | undefined;
    const flush = () => queue?.flush();
    const guard = (event: BeforeUnloadEvent) => {
      if (queue?.unsaved()) {
        flush();
        event.preventDefault();
        event.returnValue = true;
      }
    };
    Promise.all([
      request<LessonSummary[]>("", ctrl.signal),
      request<Book>("/plan", ctrl.signal),
      request<{ last: string | null; byId: Snapshots }>("/progress", ctrl.signal),
    ])
      .then(([rows, plan, saved]) => {
        if (ctrl.signal.aborted) return;
        queue = createProgressQueue(saved.byId, setSave);
        const lib = { rows, queue };
        setLibrary(lib);
        setBook(plan);
        const [hash, targetTab] = location.hash.slice(1).split("/");
        const planned = hash === "plan" || (!hash && plan.goals.some((g) => !g.archived));
        setPlanning(planned);
        setLast(saved.last ?? "");
        const target = planned ? undefined : hash || saved.last;
        if (target && rows.some((l) => l.id === target))
          void open(
            lib,
            target,
            ids.find((tab) => tab === targetTab),
          );
        else setBusy(false);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setError("未能读取课程包或本机进度。请用已配置课程包的本机服务打开。");
          setBusy(false);
        }
      });
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", guard);
    document.addEventListener("visibilitychange", flush);
    return () => {
      ctrl.abort();
      fetchRef.current?.abort();
      queue?.stop();
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", guard);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [open]);

  const id = opened?.lesson.id;
  const patch = useCallback(
    (delta: Partial<Progress>) => {
      if (!id || !library) return;
      if (delta.tab && delta.tab !== "watch") {
        const player = top.current?.querySelector("video");
        if (player?.readyState) {
          player.pause();
          delta = { ...delta, time: player.currentTime };
        }
      }
      const before = library.queue.byId[id];
      const progress = library.queue.change(id, delta);
      if (delta.fields || delta.cards) setBook((prev) => record(prev, id, before, progress));
      setOpened((old) => (old?.lesson.id === id ? { ...old, progress } : old));
    },
    [id, library],
  );
  const lookup = useCallback((word: string) => {
    setTerm(word);
    setRail(true);
    if (matchMedia("(max-width: 920px)").matches)
      requestAnimationFrame(() => side.current?.scrollIntoView({ block: "start" }));
  }, []);
  const done = useCallback(() => setBurst((n) => n + 1), []);
  const capture = useCallback(
    (text: string, time?: number) => {
      if (!library || !id || !text.trim()) return;
      const cards = library.queue.byId[id].cards;
      if (cards.some((c) => c.text === text && c.time === time)) {
        toast("已在本课复习中");
        return;
      }
      const now = Date.now();
      patch({
        cards: [...cards, { id: crypto.randomUUID(), text, time, created: now, due: now, reps: 0 }],
      });
      toast.success("已加入本课复习");
      done();
    },
    [library, id, patch, done],
  );
  const jump = useCallback(
    (time: number) => {
      patch({ tab: "watch", time });
      setSeek((n) => n + 1);
      top.current?.scrollIntoView();
    },
    [patch],
  );
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ last, byId: library?.queue.byId, plan: book }, null, 2)], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "course-notes.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function savePlan(delta: Book) {
    const response = await fetch("/api/courses/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(delta),
    });
    if (!response.ok) throw Error("未能保存");
    const latest: Book = await response.json();
    setBook((current) => combine(current, latest));
  }
  function showPlan() {
    library?.queue.flush();
    setOpened(undefined);
    setPlanning(true);
    setTerm("");
    history.replaceState(null, "", "#plan");
    top.current?.closest("main")?.scrollTo(0, 0);
  }
  function catalog() {
    setPlanning(false);
    library?.queue.flush();
    setOpened(undefined);
    setTerm("");
    history.replaceState(null, "", "#catalog");
    top.current?.closest("main")?.scrollTo(0, 0);
  }
  const rows = library?.rows ?? [];
  const filtered = rows.filter(
    (row) =>
      (course === "all" || course === row.course) &&
      [row.title, row.code, row.course, row.id]
        .join(" ")
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
  );
  const tab = opened?.progress.tab ?? "watch";
  const Panel = modes[tab].panel;
  const props: PanelProps | undefined = opened && { ...opened, patch, lookup, capture, jump, done };
  const current = opened?.lesson;
  const progress = opened?.progress;
  const favorites = progress?.cards.length ?? 0;
  return (
    <div ref={top} className={s.studio} onClickCapture={ripple}>
      <div className={s.inner}>
        <div className={s.top}>
          {opened ? (
            <button onClick={catalog}>
              <ChevronLeft size={17} /> 课程目录
            </button>
          ) : (
            <button onClick={catalog} aria-pressed={!planning}>
              <BookOpen size={18} />
              课程目录
            </button>
          )}
          {library && (
            <button className={s.planLink} aria-pressed={planning} onClick={showPlan}>
              <ChartNoAxesCombined size={17} />
              学习计划
            </button>
          )}
          {opened && (
            <label className={s.selector}>
              <select
                value={id}
                aria-label="切换课节"
                onChange={(e) => void open(library!, e.target.value)}
              >
                {rows.map((row) => (
                  <option value={row.id} key={row.id}>
                    {row.course}　{row.code}　{row.title}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
          )}
          {library && (
            <div className={s.actions}>
              <button
                className={save === "conflict" || save === "offline" ? s.warning : s.status}
                onClick={() => library.queue.flush()}
                aria-live="polite"
              >
                {save === "saved" && <Check size={14} />}
                {saveLabels[save]}
              </button>
              <a href="/dashboard" className={s.planLink} onClick={() => library.queue.flush()}>
                学习分析
              </a>
              <Exchange locked={save !== "saved" || busy} id={id} />
              <button onClick={download} aria-label="导出学习记录" title="导出学习记录">
                <Download size={16} />
              </button>
              {opened && (
                <button
                  aria-label="词典与笔记"
                  title="词典与笔记"
                  aria-pressed={rail}
                  onClick={() => {
                    if (matchMedia("(max-width: 920px)").matches) {
                      setRail(true);
                      requestAnimationFrame(() => side.current?.scrollIntoView());
                    } else setRail((v) => !v);
                  }}
                >
                  <PanelRight size={17} />
                </button>
              )}
            </div>
          )}
        </div>
        {error && (
          <div className={s.error} role="alert">
            {error} <button onClick={() => location.reload()}>重新加载</button>
          </div>
        )}
        {busy && (
          <div className={s.busy} role="status">
            <i /> 正在准备课程…
          </div>
        )}
        {!busy && library && planning && (
          <Planner
            rows={rows}
            byId={library.queue.byId}
            book={book}
            selected={selected}
            select={select}
            save={savePlan}
            enter={(key, mode) => void open(library, key, mode)}
          />
        )}
        {!busy && library && !opened && !planning && (
          <>
            <header className={s.hero}>
              <span className={s.badge}>DeepListener</span>
              <h1>今天，想听哪一课？</h1>
              <p>在同一节课里听讲、精读和写作。切换时保留你的进度。</p>
            </header>
            <button className={s.planCta} onClick={showPlan}>
              <ChartNoAxesCombined size={18} />
              {book.goals.length ? "查看学习进度与今天的待办" : "设定目标，安排本周学习"}
              <ChevronRight size={17} />
            </button>
            <div className={s.picks}>
              {pilots
                .map((key) => rows.find((row) => row.id === key))
                .filter(Boolean)
                .map(
                  (row) =>
                    row && (
                      <button
                        className={s.pick}
                        key={row.id}
                        onClick={() => void open(library, row.id)}
                        onPointerMove={(e) => {
                          const el = e.currentTarget,
                            b = el.getBoundingClientRect();
                          const x = (e.clientX - b.left) / b.width,
                            y = (e.clientY - b.top) / b.height;
                          el.style.setProperty("--x", x * 100 + "%");
                          el.style.setProperty("--y", y * 100 + "%");
                          el.style.setProperty("--rx", (0.5 - y) * 3 + "deg");
                          el.style.setProperty("--ry", (x - 0.5) * 3 + "deg");
                        }}
                      >
                        <span>
                          {row.course}　{row.code}
                        </span>
                        <strong>{row.title}</strong>
                        <span>
                          {row.timed ? "同步字幕" : "讲稿"}　{Math.round(row.duration / 60)} 分钟　
                          {library.queue.byId[row.id] ? "继续学习" : "开始学习"}
                        </span>
                      </button>
                    ),
                )}
            </div>
            <div className={s.filter}>
              <div className={s.actions}>
                {["all", "CS6750", "CS7646"].map((c) => (
                  <button key={c} onClick={() => setCourse(c)} aria-pressed={course === c}>
                    {c === "all" ? "全部" : c === "CS6750" ? "HCI" : "ML4T"}
                  </button>
                ))}
                <small>
                  <Count value={filtered.length} /> 讲
                </small>
              </div>
              <label>
                <Search size={17} />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="查找课节或主题"
                  aria-label="查找课节或主题"
                />
              </label>
            </div>
            <div className={s.list}>
              {filtered.map((row) => (
                <button key={row.id} onClick={() => void open(library, row.id)}>
                  <small>
                    {row.course}　{row.code}
                  </small>
                  <b>{row.title}</b>
                  <span>
                    {row.timed && <Captions size={17} aria-label="同步字幕" />}
                    {Math.round(row.duration / 60)} 分钟
                  </span>
                </button>
              ))}
              {!filtered.length && <p>没有匹配的课节。</p>}
            </div>
          </>
        )}
        {opened && current && progress && props && (
          <>
            <header className={s.lesson}>
              <div>
                <span className={s.badge}>{current.course}</span> {courseNames[current.course]}
              </div>
              <h1>{current.title}</h1>
              <div
                className={s.track}
                role="progressbar"
                aria-label="视频播放位置"
                aria-valuenow={Math.min(
                  100,
                  Math.round((progress.time * 100) / (current.duration || 1)),
                )}
              >
                <i
                  style={{ width: Math.min(100, (progress.time * 100) / (current.duration || 1)) + "%" }}
                />
              </div>
            </header>
            <div className={s.tabs}>
              {library && (
                <Launcher
                  key={current.id}
                  saveWarning={
                    save === "conflict"
                      ? "本次修改尚未保存。请关闭导师，导出备份后刷新。"
                      : save === "offline"
                        ? "保存失败，请关闭导师后点重试。"
                        : undefined
                  }
                  {...props}
                  tab={tab}
                  term={term}
                  rows={rows}
                  byId={library.queue.byId}
                  book={book}
                  savePlan={savePlan}
                  enter={(key, mode) => void open(library, key, mode)}
                  ask={askTutor}
                  loadModels={loadModels}
                  transcribe={transcribeClip}
                />
              )}
              {ids.map((key, i) => {
                const { icon: Icon, label } = modes[key];
                return (
                  <button key={key} aria-pressed={key === tab} onClick={() => patch({ tab: key })}>
                    <Icon size={17} />
                    {label}
                    {i === 3 && (
                      <small>
                        <Count value={favorites} />
                      </small>
                    )}
                  </button>
                );
              })}
            </div>
            {library && (
              <GoalLine
                book={book}
                byId={library.queue.byId}
                lesson={current.id}
                tab={tab}
                selected={selected}
                open={(goal) => {
                  select(goal);
                  showPlan();
                }}
              />
            )}
            <div className={rail ? s.grid : s.focus}>
              <section className={s.stage} key={id + ":" + tab + ":" + seek}>
                <Panel {...props} />
              </section>
              {rail && (
                <aside className={s.rail} ref={side}>
                  <button
                    className={s.back}
                    onClick={() => top.current?.querySelector("section")?.scrollIntoView()}
                  >
                    返回学习内容
                  </button>
                  <section>
                    <Lexicon
                      course={current.course}
                      term={term}
                      onTerm={setTerm}
                      onSave={(text) => capture(text)}
                    />
                  </section>
                  <section>
                    <label htmlFor="lesson-notes">
                      <NotebookPen size={18} />
                      本课笔记
                    </label>
                    <textarea
                      id="lesson-notes"
                      placeholder="记一条判断，或者一句还没听清的话…"
                      value={progress.notes}
                      onChange={(e) => patch({ notes: e.target.value })}
                    />
                    <button
                      onClick={() => capture(progress.notes.trim(), progress.time)}
                      disabled={!progress.notes.trim()}
                    >
                      <Sparkles size={14} /> 连同播放位置加入复习
                    </button>
                  </section>
                </aside>
              )}
            </div>
          </>
        )}
        {burst > 0 && (
          <div className={s.burst} key={burst} aria-hidden="true">
            {Array.from({ length: 14 }, (_, i) => (
              <i key={i} style={{ transform: "rotate(" + i * 26 + "deg)" }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
