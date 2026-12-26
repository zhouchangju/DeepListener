"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Bookmark, Check, Headphones } from "lucide-react";
import type { PanelProps } from "@deeplistener/course-kit";
import { paragraphs, relatedCue, reviewSections } from "./reading";
import styles from "./reading.module.css";

const levels = [
  ["easy", "简明"], ["standard", "标准"], ["advanced", "进阶"], ["zh", "中文"],
] as const;

function Words({ text, lookup }: { text: string; lookup: PanelProps["lookup"] }) {
  const parts = text.split(/(`[^`\n]+`|[A-Za-z]+(?:['’-][A-Za-z]+)*)/);
  const first = parts.findIndex((part, i) => i % 2 === 1 && !part.startsWith("`"));
  return (
    <span onKeyDown={event => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
      const index = buttons.findIndex(button => button === event.target);
      const next = buttons[index + (event.key === "ArrowRight" ? 1 : -1)];
      if (next) {
        event.preventDefault();
        buttons[index].tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
      }
    }}>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part;
        if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
        return (
          <button type="button" key={i} className={styles.word} tabIndex={i === first ? 0 : -1}
            onClick={() => lookup(part)}>
            {part}
          </button>
        );
      })}
    </span>
  );
}

function Review({ lesson, lookup, capture }: Pick<PanelProps, "lesson" | "lookup" | "capture">) {
  const { intro, sentences } = reviewSections(lesson.reading.review);
  return (
    <section className={styles.review}>
      <h3>自查与句子解析</h3>
      {intro.map((p, i) => <p key={i}>{p}</p>)}
      {sentences.map(({ quote, notes }, index) => (
        <div className={styles.sentence} key={index}>
          <p lang="en" className={styles.english}><Words text={quote} lookup={lookup} /></p>
          <button type="button" className={styles.action} onClick={() => capture(quote)}>
            <Bookmark size={15} aria-hidden />收藏例句
          </button>
          {notes.map((p, i) => <p key={i}>{p}</p>)}
        </div>
      ))}
    </section>
  );
}

function Reader({ lesson, progress, patch, lookup, capture, jump, done }: PanelProps) {
  const { reading, variants, cues, mediaAvailable, timed } = lesson;
  const { fields } = progress;
  const [testing, setTesting] = useState(false);
  const level = variants ? levels.find(([id]) => id === fields["read.level"])?.[0] ?? "standard" : "standard";
  const source = level === "standard" ? reading.body : variants?.[level] || reading.body;
  const parts = useMemo(() => paragraphs(source), [source]);
  const position = level === "standard" ? progress.paragraph : Number(fields["read.position." + level]) || 0;
  const index = Math.max(0, Math.min(Math.trunc(position), parts.length - 1));
  const passage = parts[index] ?? "";
  const cue = useMemo(() => timed && mediaAvailable && level !== "zh"
    ? relatedCue(passage, cues) : undefined, [timed, mediaAvailable, level, passage, cues]);
  const initial = fields["read.initial"] ?? "";
  const revised = fields["read.revised"] ?? "";
  const attempted = /[a-zA-Z]/.test(initial);
  const reviewed = attempted && fields["read.reviewed"] === "yes";
  const saved = progress.cards.some(card => card.text === passage);
  const update = (key: string, value: string) => patch({ fields: { ...fields, [key]: value } });
  function move(to: number) {
    if (level === "standard") patch({ paragraph: to });
    else update("read.position." + level, String(to));
  }

  return (
    <article className={styles.reader}>
      <header className={styles.header}>
        <div className={styles.row}>
          <span className={styles.label}>{testing ? "合卷自测" : "分段精读"}</span>
          <button type="button" className={styles.action} onClick={() => setTesting(!testing)}>
            {testing ? <><ArrowLeft aria-hidden size={16} />返回正文</> : <>进入自测<ArrowRight aria-hidden size={16} /></>}
          </button>
        </div>
        <h2 lang="en">{reading.title}</h2>
      </header>

      {!testing ? (
        <>
          {variants && <div className={styles.row}>
            <div role="group" aria-label="阅读版本" className={styles.levels}>
              {levels.map(([id, name]) => (
                <button type="button" key={id} aria-pressed={id === level}
                  onClick={() => patch({ fields: { ...fields, "read.level": id,
                    ...(id !== "standard" && { "read.assisted": "yes" }) } })}>
                  {name}
                </button>
              ))}
            </div>
            {level !== "standard" && <span className={styles.hint}>辅助阅读</span>}
          </div>}
          <nav aria-label="段落" className={styles.track}>
            {parts.map((_, i) => (
              <button type="button" key={i} aria-current={i === index ? "step" : undefined}
                aria-label={`第 ${i + 1} 段`} onClick={() => move(i)} />
            ))}
          </nav>
          <div className={styles.row}>
            <span className={styles.label} aria-live="polite">第 {index + 1} / {parts.length} 段</span>
            {level !== "zh" && <span className={styles.hint}>点词查义 · 方向键选词</span>}
          </div>
          <p lang={level === "zh" ? "zh" : "en"} className={styles.passage}>
            <Words key={level + index} text={passage} lookup={lookup} />
          </p>
          <div className={styles.tools}>
            <button type="button" className={styles.action} disabled={saved}
              onClick={() => capture(passage, cue?.startTime)}>
              {saved ? <Check size={16} aria-hidden /> : <Bookmark size={16} aria-hidden />}
              {saved ? "已收藏" : "收藏本段"}
            </button>
            {cue && <button type="button" className={styles.action} onClick={() => jump(cue.startTime)}>
              <Headphones size={16} aria-hidden />听相关原音
            </button>}
          </div>
          <footer className={styles.footer}>
            <button type="button" className={styles.action} disabled={index === 0} onClick={() => move(index - 1)}>
              <ArrowLeft aria-hidden size={17} />上一段
            </button>
            {index + 1 < parts.length
              ? <button type="button" className="dl-button" data-variant="default" onClick={() => move(index + 1)}>下一段<ArrowRight aria-hidden size={17} /></button>
              : <button type="button" className="dl-button" data-variant="default" onClick={() => setTesting(true)}>合上正文自测<ArrowRight aria-hidden size={17} /></button>}
          </footer>
        </>
      ) : (
        <section className={styles.test}>
          {fields["read.assisted"] === "yes" && <p className={styles.hint}>本篇已使用辅助阅读或导师答疑</p>}
          <p lang="en" className={styles.english}><Words text={reading.prompt} lookup={lookup} /></p>
          <label>
            <span className={styles.row}>我的初稿<span className={styles.hint}>{initial.trim().split(/\s+/).filter(Boolean).length} 词</span></span>
            <textarea lang="en" rows={6} value={initial} readOnly={reviewed}
              placeholder="先用自己的话回答，再看解析。" onChange={event => update("read.initial", event.target.value)} />
          </label>
          {!reviewed ? (
            <div className={styles.row}>
              <span className={styles.hint}>查看解析后保留初稿，可另写修改稿。</span>
              <button type="button" className="dl-button" data-variant="default" disabled={!attempted}
                onClick={() => update("read.reviewed", "yes")}>保留初稿并查看解析</button>
            </div>
          ) : (
            <>
              <Review lesson={lesson} lookup={lookup} capture={capture} />
              <label>我的修改稿
                <textarea lang="en" rows={6} value={revised} placeholder="对照初稿，补上遗漏的证据或条件。"
                  onChange={event => update("read.revised", event.target.value)} />
              </label>
              <footer className={styles.footer}>
                <button type="button" className={styles.action} onClick={() => setTesting(false)}>返回正文</button>
                <button type="button" className="dl-button" data-variant="default" onClick={done}>完成阅读<Check aria-hidden size={17} /></button>
              </footer>
            </>
          )}
        </section>
      )}
    </article>
  );
}

export default function ReadPanel(props: PanelProps) {
  return <Reader key={props.lesson.id} {...props} />;
}
