"use client";
import {
  Page,
  PageHeader,
  FilterBar,
  EmptyState,
  ErrorState,
  SaveStatus as SaveIndicator,
  WorkspaceLayout,
} from "@deeplistener/design-system";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip } from "@/components/ui/tooltip";
import { Input, Select } from "@/components/ui/fields";
import { Textarea } from "@/components/ui/textarea";
import { Progress as PlaybackProgress } from "@/components/ui/progress";
import Launcher from "@deeplistener/coach/launcher";
import { askTutor, loadModels, transcribeClip } from "./tutor-client";
import Planner, { GoalLine } from "@deeplistener/course-kit/planner";
import { emptyBook, combine, record, type Book } from "@deeplistener/course-kit/plan";

import Exchange from "./Exchange";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChartNoAxesCombined,
  BookOpen,
  BookOpenCheck,
  Captions,
  Check,
  ChevronLeft,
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
  const done = useCallback(() => {
    toast.success("已完成");
  }, []);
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
    },
    [library, id, patch],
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
  const current = opened?.lesson;
  const progress = opened?.progress;
  const favorites = progress?.cards.length ?? 0;
  return (
    <Page ref={top}>
      <PageHeader
        title={current?.title ?? (planning ? "学习计划" : "课程目录")}
        description={
          current ? (
            <>
              <Badge variant="secondary">{current.course}</Badge> {courseNames[current.course]}
            </>
          ) : planning ? (
            "安排学习目标，查看进度和待办。"
          ) : (
            "在同一节课里听讲、精读和写作。切换时保留你的进度。"
          )
        }
        actions={
          <div className={s.actions}>
            {(opened || planning) && (
              <Button variant="outline" onClick={catalog}>
                <ChevronLeft /> 课程目录
              </Button>
            )}
            {library && !planning && (
              <Button onClick={showPlan} variant={opened ? "outline" : "default"}>
                <ChartNoAxesCombined /> 学习计划
              </Button>
            )}
            {library && <Exchange locked={save !== "saved" || busy} id={id} />}
          </div>
        }
      />
      {library && (
        <div className={s.tools}>
          {opened && (
            <Select
              className={s.selector}
              value={id}
              aria-label="切换课节"
              onChange={(e) => void open(library!, e.target.value)}
            >
              {rows.map((row) => (
                <option value={row.id} key={row.id}>
                  {row.course}　{row.code}　{row.title}
                </option>
              ))}
            </Select>
          )}
          <div className={s.actions}>
            <SaveIndicator
              warning={save === "conflict" || save === "offline"}
              onRetry={() => library.queue.flush()}
            >
              {save === "saved" && <Check size={14} />}
              {saveLabels[save]}
            </SaveIndicator>
            <Button asChild variant="ghost" size="sm">
              <a href="/dashboard" onClick={() => library.queue.flush()}>
                学习分析
              </a>
            </Button>
            <Tooltip label="导出学习记录">
              <Button variant="ghost" size="icon" onClick={download} aria-label="导出学习记录">
                <Download />
              </Button>
            </Tooltip>
            {opened && (
              <Button
                variant="ghost"
                size="icon"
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
                <PanelRight />
              </Button>
            )}
          </div>
        </div>
      )}
      {error && (
        <ErrorState>
          {error}{" "}
          <Button variant="outline" onClick={() => location.reload()}>
            重新加载
          </Button>
        </ErrorState>
      )}
      {busy && (
        <div className={s.busy} role="status">
          正在准备课程…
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
          <div className={s.picks}>
            {pilots
              .map((key) => rows.find((row) => row.id === key))
              .filter(Boolean)
              .map(
                (row) =>
                  row && (
                    <button
                      className={`dl-card ${s.pick}`}
                      key={row.id}
                      onClick={() => void open(library, row.id)}
                    >
                      <Badge variant="secondary" className="bg-primary/10 text-primary">
                        {row.course}　{row.code}
                      </Badge>
                      <strong>{row.title}</strong>
                      <span>
                        {row.timed ? "同步字幕" : "讲稿"}　{Math.round(row.duration / 60)} 分钟　
                        {library.queue.byId[row.id] ? "继续学习" : "开始学习"}
                      </span>
                    </button>
                  ),
              )}
          </div>
          <FilterBar>
            <div className={s.filters}>
              {["all", "CS6750", "CS7646"].map((c) => (
                <Button
                  size="sm"
                  variant="ghost"
                  key={c}
                  onClick={() => setCourse(c)}
                  aria-pressed={course === c}
                >
                  {c === "all" ? "全部" : c === "CS6750" ? "HCI" : "ML4T"}
                </Button>
              ))}
              <small>{filtered.length} 讲</small>
            </div>
            <label className={s.search}>
              <Search size={17} />
              <Input
                className="w-full pl-10"
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="查找课节或主题"
                aria-label="查找课节或主题"
              />
            </label>
          </FilterBar>
          {filtered.length ? (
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
            </div>
          ) : (
            <EmptyState>没有匹配的课节。</EmptyState>
          )}
        </>
      )}
      {current && progress && (
        <>
          <PlaybackProgress
            className="h-1"
            aria-label="视频播放位置"
            value={Math.min(100, Math.round((progress.time * 100) / (current.duration || 1)))}
          />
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
                lesson={current}
                progress={progress}
                patch={patch}
                lookup={lookup}
                capture={capture}
                jump={jump}
                done={done}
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
            {ids.map((key) => {
              const { icon: Icon, label } = modes[key];
              return (
                <Button
                  variant="ghost"
                  key={key}
                  aria-pressed={key === tab}
                  onClick={() => patch({ tab: key })}
                >
                  <Icon size={17} />
                  {label}
                  {key === "review" && <small>{favorites}</small>}
                </Button>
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
          <WorkspaceLayout
            sidebar={
              rail && (
                <aside className={s.rail} ref={side}>
                  <Button
                    variant="ghost"
                    className={s.back}
                    onClick={() => top.current?.querySelector("section")?.scrollIntoView()}
                  >
                    返回学习内容
                  </Button>
                  <section className="dl-card">
                    <Lexicon
                      course={current.course}
                      term={term}
                      onTerm={setTerm}
                      onSave={(text) => capture(text)}
                    />
                  </section>
                  <section className="dl-card">
                    <label htmlFor="lesson-notes">
                      <NotebookPen size={18} />
                      本课笔记
                    </label>
                    <Textarea
                      id="lesson-notes"
                      placeholder="记一条判断，或者一句还没听清的话…"
                      value={progress.notes}
                      onChange={(e) => patch({ notes: e.target.value })}
                    />
                    <Button
                      variant="secondary"
                      className="max-w-full whitespace-normal h-auto"
                      onClick={() => capture(progress.notes.trim(), progress.time)}
                      disabled={!progress.notes.trim()}
                    >
                      <Sparkles size={14} /> 连同播放位置加入复习
                    </Button>
                  </section>
                </aside>
              )
            }
          >
            <section className="dl-card wrap-anywhere" key={id + ":" + tab + ":" + seek}>
              <Panel
                lesson={current}
                progress={progress}
                patch={patch}
                lookup={lookup}
                capture={capture}
                jump={jump}
                done={done}
              />
            </section>
          </WorkspaceLayout>
        </>
      )}
    </Page>
  );
}
