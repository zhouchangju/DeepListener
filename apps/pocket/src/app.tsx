import { SaveStatus } from "@deeplistener/design-system";
import Launcher from "@deeplistener/coach/launcher";
import Planner, { GoalLine } from "@deeplistener/course-kit/planner";
import { emptyBook, combine, record, type Book } from "@deeplistener/course-kit/plan";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  Bookmark,
  BookOpenCheck,
  ChevronLeft,
  Download,
  Headphones,
  LibraryBig,
  PenLine,
  Play,
  Repeat,
  Search,
  Upload,
} from "lucide-react";
import { emptyProgress, type PanelProps, type Progress, type Tab } from "@deeplistener/course-kit";
import { maxPackBytes, type PocketLesson } from "@deeplistener/course-kit/transfer";
import Reading from "@deeplistener/reading";
import Writing from "@deeplistener/writing";
import Lexicon from "@deeplistener/lexicon";
import Review from "@deeplistener/course-kit/review";
import Forks from "@deeplistener/course-kit/forks";
import { android, bridge, exportFile, importFile, persist, restore, type Library } from "./storage";
import "./app.css";

const modes = {
  watch: ["听课", Headphones],
  read: ["精读", BookOpen],
  write: ["写作", PenLine],
  review: ["复习", BookOpenCheck],
} as const;
const stamp = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

function Listening({ item, progress, patch, lookup, capture }: { item: PocketLesson } & PanelProps) {
  const { excerpt, content } = item;
  const player = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState(0);
  const [loop, setLoop] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [broken, setBroken] = useState(false);
  const last = useRef(0);
  const offset = excerpt?.offset ?? 0;
  const position = useRef(progress.time - offset);
  const active = content.cues[current];
  const transcript = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = transcript.current?.querySelector<HTMLElement>('[aria-current="true"]');
    if (row && transcript.current)
      transcript.current.scrollTop = row.offsetTop - transcript.current.clientHeight / 3;
  }, [current, hidden]);
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!excerpt) return;
    const src = URL.createObjectURL(
      new Blob([Uint8Array.from(atob(excerpt.mp3), (a) => a.charCodeAt(0))], { type: "audio/mpeg" }),
    );
    const frame = requestAnimationFrame(() => setUrl(src));
    return () => {
      cancelAnimationFrame(frame);
      URL.revokeObjectURL(src);
    };
  }, [excerpt]);
  function sync(el: HTMLAudioElement) {
    const t = el.currentTime + offset;
    if (loop && active && !el.paused && !el.seeking && t >= active.endTime) {
      el.currentTime = active.startTime - offset;
      return;
    }
    const index = content.cues.findIndex((c) => t >= c.startTime && t < c.endTime);
    if (index >= 0) setCurrent(index);
    if (Math.abs(t - last.current) > 3) {
      last.current = t;
      patch({ time: t });
    }
  }
  function play(i: number) {
    const el = player.current;
    if (!el) return;
    setCurrent(i);
    el.currentTime = content.cues[i].startTime - offset;
    void el.play().catch(() => setBroken(true));
  }
  function words(line: string) {
    return line.split(/([a-z]+(?:[’'-][a-z]+)*)/gi).map((w, i) =>
      i % 2 === 1 ? (
        <button
          className="word"
          key={i}
          onClick={() => {
            player.current?.pause();
            lookup(w);
          }}
        >
          {w}
        </button>
      ) : (
        w
      ),
    );
  }
  if (!excerpt)
    return (
      <div>
        <h2>英文讲稿</h2>
        <p>这节课未打包音频。点词查义，或切到精读。</p>
        <div className="article">
          {content.transcript.split(/\n+/).map((row, i) => (
            <p key={i}>{words(row)}</p>
          ))}
        </div>
      </div>
    );
  return (
    <>
      <div className="player">
        <div className="line">
          <b>原声片段</b>
          <small>
            原课 {stamp(offset)} 起 · {Math.round(excerpt.duration)} 秒
          </small>
        </div>
        {url && (
          <audio
            controls
            ref={player}
            src={url}
            preload="metadata"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              v.currentTime =
                position.current >= 0 && position.current < excerpt.duration ? position.current : 0;
              sync(v);
            }}
            onTimeUpdate={(e) => sync(e.currentTarget)}
            onPause={(e) => patch({ time: offset + e.currentTarget.currentTime })}
            onSeeked={(e) => {
              sync(e.currentTarget);
              patch({ time: offset + e.currentTarget.currentTime });
            }}
            onError={() => setBroken(true)}
          />
        )}
        {broken && <p role="alert">音频无法播放，请重新导入课程包。</p>}
        <div className="line">
          <button aria-pressed={loop} onClick={() => setLoop(!loop)}>
            <Repeat size={16} />
            循环
          </button>
          <button onClick={() => setHidden(!hidden)}>{hidden ? "看字幕" : "盲听"}</button>
          <button onClick={() => active && capture(active.text, active.startTime)}>
            <Bookmark size={15} />
            收藏
          </button>
        </div>
        <div className="sentence">
          {hidden ? "试着复述刚才的一句话。" : active && words(active.text)}
        </div>
      </div>
      {!hidden && (
        <div className="transcript" ref={transcript}>
          {content.cues.map((c, i) => (
            <button key={i} onClick={() => play(i)} aria-current={current === i ? "true" : undefined}>
              <small>
                <Play size={12} />
                {stamp(c.startTime)}
              </small>
              {c.text}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function App() {
  const [planning, setPlanning] = useState(false);
  const [selected, select] = useState<string>();
  const [lib, setLib] = useState<Library>();
  const [open, setOpen] = useState<string>();
  const [status, setStatus] = useState("正在打开本机记录");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [seek, setSeek] = useState(0);
  const serial = useRef(0);
  const live = useRef<Library | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const toast = useRef<number | undefined>(undefined);
  const replace = (v: Library) => {
    live.current = v;
    setLib(v);
  };
  const say = useCallback((text: string) => {
    setMessage(text);
    clearTimeout(toast.current);
    toast.current = window.setTimeout(() => setMessage(""), 4300);
  }, []);
  useEffect(() => {
    let gone = false;
    restore()
      .then((v) => {
        if (gone) return;
        replace(v);
        setStatus("本机已保存");
        if (v.data.plan?.goals.some((g) => !g.archived)) setPlanning(true);
        else if (v.data.last && v.lessons[v.data.last]) setOpen(v.data.last);
      })
      .catch(() => {
        if (!gone) setStatus("无法读取本机数据。请检查可用空间并重启。");
      });
    return () => {
      gone = true;
      clearTimeout(toast.current);
    };
  }, []);
  const item = (open && lib?.lessons[open]) || undefined;
  const p = (open && lib?.data.byId[open]) || emptyProgress();
  const save = useCallback((id: string, delta: Partial<Progress>) => {
    const current = live.current;
    if (!current) return;
    const data = {
      ...current.data,
      last: id,
      byId: { ...current.data.byId, [id]: { ...(current.data.byId[id] ?? emptyProgress()), ...delta } },
    };
    if (delta.fields || delta.cards)
      data.plan = record(current.data.plan ?? emptyBook(), id, current.data.byId[id], data.byId[id]);
    replace({ ...current, data });
    const seq = ++serial.current;
    setStatus("保存中");
    persist(data)
      .then(() => {
        if (seq === serial.current) setStatus("本机已保存");
      })
      .catch(() => {
        if (seq === serial.current) setStatus("保存失败，请导出或重试");
      });
  }, []);
  const patch = useCallback(
    (delta: Partial<Progress>) => {
      if (open) save(open, delta);
    },
    [open, save],
  );
  const done = useCallback(() => say("已记录本次练习"), [say]);
  function lookup(word: string) {
    setTerm(word);
    if (!sheet.current?.open) sheet.current?.showModal();
  }
  function capture(text: string, time?: number) {
    if (!text.trim()) return;
    if (p.cards.some((c) => c.text === text && c.time === time)) {
      say("已收藏过这条内容");
      return;
    }
    const now = Date.now();
    patch({
      cards: [...p.cards, { id: crypto.randomUUID(), text, time, due: now, reps: 0, created: now }],
    });
    say("已加入本课复习");
  }
  function jump(time: number) {
    if (
      !item?.excerpt ||
      time < item.excerpt.offset ||
      time >= item.excerpt.offset + item.excerpt.duration
    ) {
      say("这句不在手机片段中，可在电脑回听。");
      return;
    }
    patch({ tab: "watch", time });
    setSeek((v) => v + 1);
    window.scrollTo(0, 0);
  }
  async function exchange(action: "save" | "load", source?: File) {
    if (!lib || busy) return;
    setBusy(true);
    try {
      if (action === "load") {
        if (source && source.size > maxPackBytes) throw Error("请使用较小的课包。");
        const raw = source ? await source.text() : (await bridge.openFile()).text;
        const r = await importFile(lib, raw);
        replace(r.library);
        say(r.message);
        if (!android && navigator.storage?.persist) void navigator.storage.persist().catch(() => {});
      } else {
        const r = await exportFile(lib, open);
        replace(r.library);
        const name = "DeepListener-attempts.json";
        if (android) await bridge.saveFile({ name, text: r.text });
        else {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([r.text], { type: "application/json" }));
          a.download = name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        }
        say("记录已导出，回到电脑后用「手机互传」导入。");
      }
      setStatus("本机已保存");
    } catch (e) {
      say(
        e instanceof Error && e.message.length < 90
          ? e.message
          : "请检查课包或记录文件，未覆盖本机数据。",
      );
    } finally {
      setBusy(false);
    }
  }
  function toolbar() {
    return (
      <div className="line">
        <button
          className="dl-button" data-variant="default"
          disabled={busy}
          onClick={() => (android ? void exchange("load") : input.current?.click())}
        >
          <Download size={16} />
          导入文件
        </button>
        <button disabled={busy} onClick={() => void exchange("save")}>
          <Upload size={16} />
          导出记录
        </button>
        <input
          hidden
          type="file"
          accept=".json,application/json"
          ref={input}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void exchange("load", f);
          }}
        />
      </div>
    );
  }
  async function savePlan(delta: Book) {
    const v = live.current;
    if (!v) throw Error("记录未加载");
    const data = { ...v.data, plan: combine(v.data.plan ?? emptyBook(), delta) };
    const seq = ++serial.current;
    setStatus("保存中");
    try {
      await persist(data);
      if (seq === serial.current) {
        replace({ ...v, data });
        setStatus("本机已保存");
      }
    } catch (e) {
      setStatus("保存失败");
      throw e;
    }
  }
  function showPlan() {
    setOpen(undefined);
    setPlanning(true);
    window.scrollTo(0, 0);
  }
  let body: ReactNode = null;
  if (lib && !item) {
    const rows = Object.values(lib.lessons).map((x) => x.content);
    body = planning ? (
      <Planner
        rows={rows}
        byId={lib.data.byId}
        book={lib.data.plan ?? emptyBook()}
        save={savePlan}
        selected={selected}
        select={select}
        enter={(id, tab) => {
          save(id, { tab });
          setOpen(id);
          setPlanning(false);
          window.scrollTo(0, 0);
        }}
      />
    ) : (
      <>
        <header className="hero">
          <span className="badge">随身课</span>
          <h1>{rows.length ? "今天练哪一课？" : "带一节课出门。"}</h1>
          <p>
            {rows.length
              ? "选一小段，听完就写一句。"
              : "在手机中选择电脑发来的 DeepListener 课程包，离线听读，随时续写。"}
          </p>
          {toolbar()}
          <small>目录页导出全部记录和目标，课内只导出本课。请定期备份。</small>
        </header>
        <Forks histories={Object.values(lib.data.histories)} />
        {rows.length > 0 && (
          <>
            <input
              type="search"
              aria-label="搜索课程"
              placeholder="搜索课节、主题或编号"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="lessons">
              {rows
                .filter((l) =>
                  (l.id + " " + l.title + " " + l.course + " " + l.code)
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )
                .sort((a, b) => Number(b.timed) - Number(a.timed))
                .map((l) => (
                  <button
                    key={l.id}
                    disabled={busy}
                    onClick={() => {
                      save(l.id, {});
                      setOpen(l.id);
                      window.scrollTo(0, 0);
                    }}
                  >
                    <small>
                      {l.course}　{l.code}　{l.timed ? "有声" : "文字"}
                    </small>
                    <strong>{l.title}</strong>
                    <span>{lib.data.byId[l.id] ? "继续" : "开始"}学习 ›</span>
                  </button>
                ))}
            </div>
          </>
        )}
      </>
    );
  } else if (item && open && lib) {
    const props: PanelProps = {
      lesson: { ...item.content, mediaAvailable: !!item.excerpt },
      progress: p,
      patch,
      lookup,
      capture,
      jump,
      done,
    };
    const Panel = { watch: Listening, read: Reading, write: Writing, review: Review }[p.tab];
    body = (
      <>
        <div className="line title">
          <small>
            {item.content.course}　{item.content.code}
          </small>
          <Launcher
            key={open}
            canRecord={!android}
            saveWarning={status.includes("失败") ? status : undefined}
            {...props}
            tab={p.tab}
            term={term}
            rows={Object.values(lib.lessons).map((x) => x.content)}
            byId={lib.data.byId}
            book={lib.data.plan ?? emptyBook()}
            savePlan={savePlan}
            enter={(id, tab) => {
              save(id, { tab });
              setOpen(id);
              setPlanning(false);
              window.scrollTo(0, 0);
            }}
          />
          <button aria-label="查词" onClick={() => lookup("")}>
            <Search size={18} />
            查词
          </button>
        </div>
        <h1>{item.content.title}</h1>
        <div className="tabs">
          {(Object.keys(modes) as Tab[]).map((k) => {
            const [name, Icon] = modes[k];
            return (
              <button
                key={k}
                aria-pressed={p.tab === k}
                onClick={() => {
                  const audio = document.querySelector("audio");
                  patch({
                    tab: k,
                    ...(audio?.readyState && item.excerpt
                      ? { time: item.excerpt.offset + audio.currentTime }
                      : {}),
                  });
                  window.scrollTo(0, 0);
                }}
              >
                <Icon size={18} />
                {name}
              </button>
            );
          })}
        </div>
        <GoalLine
          book={lib.data.plan ?? emptyBook()}
          byId={lib.data.byId}
          lesson={open}
          tab={p.tab}
          open={(goal) => {
            select(goal);
            showPlan();
          }}
          selected={selected}
        />
        <div className="paper" key={open + p.tab + seek}>
          <Panel {...props} item={item} />
          {p.tab === "watch" && item.excerpt && (
            <button
              className="finishAudio"
              onClick={() => {
                patch({ fields: { ...p.fields, "watch.finished": "yes" } });
                done();
              }}
            >
              {p.fields["watch.finished"] === "yes" ? "已记录精听" : "完成精听"}
            </button>
          )}
        </div>
        <details className="notes" open={!!p.notes}>
          <summary>本课笔记</summary>
          <textarea
            aria-label="本课笔记"
            placeholder="记下这一刻的想法…"
            value={p.notes}
            onChange={(e) => patch({ notes: e.target.value })}
          />
        </details>
        <div className="line">
          <small>练习只保存在本机</small>
          <button disabled={busy} onClick={() => void exchange("save")}>
            导出本课记录
          </button>
        </div>
        <dialog ref={sheet}>
          <div className="line">
            <b>随手查词</b>
            <button onClick={() => sheet.current?.close()}>返回</button>
          </div>
          <Lexicon
            term={term}
            course={item.content.course}
            onTerm={setTerm}
            onSave={(text) => {
              capture(text);
              sheet.current?.close();
            }}
          />
        </dialog>
      </>
    );
  }
  return (
    <main>
      <div className="bar">
        {item || planning ? (
          <button
            aria-label="课程目录"
            onClick={() => {
              setOpen(undefined);
              setPlanning(false);
              window.scrollTo(0, 0);
            }}
          >
            <ChevronLeft size={18} />
            课程
          </button>
        ) : (
          <b>
            <LibraryBig size={20} />
            DeepListener
          </b>
        )}
        {lib && !planning && (
          <button className="planLink" disabled={busy} onClick={showPlan}>
            学习计划
          </button>
        )}
        <SaveStatus warning={status.includes("失败") || status.startsWith("无法")}>{busy ? "正在处理文件…" : status}</SaveStatus>
      </div>
      {message && (
        <div className="toast" role="alert">
          {message}
        </div>
      )}
      {body}
    </main>
  );
}
if (!android && "serviceWorker" in navigator)
  void navigator.serviceWorker.register("./sw.js").catch(() => {});
const appearance = matchMedia("(prefers-color-scheme: dark)");
function syncTheme() {
  document.documentElement.classList.toggle("dark", appearance.matches);
  const color = getComputedStyle(document.body).backgroundColor;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
}
appearance.addEventListener("change", syncTheme);
syncTheme();
createRoot(document.getElementById("root")!).render(<App />);
