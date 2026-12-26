"use client";

import { useEffect, useRef, useState } from "react";
import { actions } from "@deeplistener/course-kit/plan";
import type { CoachInput, CoachProps } from "./index";
import { conceptPaths, goalDelta, recapInput, reflection } from "./reflection-model";
import s from "./reflection.module.css";

type Props = CoachProps & { compose: (input: CoachInput) => void };

export default function Reflection({ rows, byId, lesson, book, enter, compose, savePlan }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const { start, end, totals, counts, step } = reflection(rows, byId, book, lesson.id, now);
  const groups = conceptPaths(rows);
  const [selected, select] = useState("");
  const group =
    groups.find((g) => g.name === selected) ??
    groups.find((g) => g.lessons.some((row) => row.id === lesson.id)) ??
    groups[0];
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const saving = useRef(false);
  const key = step ? step.task.id + ":" + step.task.date : "";
  async function confirm() {
    if (!step || step.existing || saving.current || key === saved) return;
    saving.current = true;
    setBusy(true);
    setError(false);
    try {
      await savePlan(goalDelta(step, end));
      setSaved(key);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
      saving.current = false;
    }
  }

  return (
    <div className={s.root}>
      <section aria-label="近七天练习">
        <h3>近七天练习</h3>
        <p className={s.note}>
          {start} 至 {end} · 本机课程 · {counts.days} 天 / {counts.lessons} 讲
        </p>
        <dl className={s.tallies}>
          <div>
            <dt>精听自报</dt>
            <dd>{counts.watch}</dd>
          </div>
          <div>
            <dt>精读自测</dt>
            <dd>{counts.read}</dd>
          </div>
          <div>
            <dt>英文首稿</dt>
            <dd>{counts.write}</dd>
          </div>
          <div>
            <dt>读写修订</dt>
            <dd>{counts.rewrite}</dd>
          </div>
          <div>
            <dt>卡片复习</dt>
            <dd>{counts.review}</dd>
          </div>
        </dl>
        {counts.days ? (
          <>
            <p>
              自测中有 {counts.assisted} 次用过辅助阅读，复习中有 {counts.again} 次标记为「仍有疑问」。
            </p>
            <button type="button" onClick={() => compose(recapInput(lesson.id, counts))}>
              用汇总数字起草复盘提问
            </button>
            <p className={s.note}>只填入计数，不带原文或答案。你决定是否发送。</p>
          </>
        ) : (
          <p>这七天还没有带日期的练习记录。可以先从一项短练习开始。</p>
        )}
        <p className={s.note}>不含手动勾选和无日期记录。次数只描述练习量，无法判断掌握程度。</p>
      </section>

      {step && (
        <section className={s.next} aria-label="下一步建议">
          <h3>下一步 · {step.task.title}</h3>
          <p lang="en">
            {step.row.id.toUpperCase()} · {step.row.title}
          </p>
          <p>{step.reason}</p>
          <p className={s.note}>
            {step.task.date} · 约 {step.task.minutes} 分钟
            {step.task.kind === "custom" && " · 完成后在计划中手动勾选"}
          </p>
          <div className={s.buttons}>
            <button type="button" className="dl-button" data-variant="default" onClick={() => enter(step.row.id, step.tab)}>
              去{actions[step.tab].label}
            </button>
            {!step.existing && key !== saved && (
              <button type="button" disabled={busy} onClick={confirm}>
                {busy ? "正在保存…" : "确认加入计划（1 项）"}
              </button>
            )}
          </div>
          <p role="status">
            {key === saved ? "已加入计划。" : step.existing ? "计划中已有这项安排。" : ""}
          </p>
          {error && <p role="alert">未能保存计划，请检查存储空间并重试。</p>}
        </section>
      )}

      {group && (
        <section aria-label="概念关联图">
          <h3>概念关联图</h3>
          <p className={s.note}>人工整理的关联问题，顺序仅供对照。只显示本机已有的讲次。</p>
          <select aria-label="选择概念主题" value={group.name} onChange={(e) => select(e.target.value)}>
            {groups.map((g) => (
              <option key={g.name} value={g.name}>
                {g.name}（{g.lessons.length}/{g.total}）
              </option>
            ))}
          </select>
          <p>{group.question}</p>
          <ol className={s.path}>
            {group.lessons.map((row) => (
              <li key={row.id}>
                <button type="button" onClick={() => enter(row.id, "read")}>
                  <span lang="en">
                    {row.id.toUpperCase()} · {row.title}
                  </span>
                  <small>
                    {row.id === lesson.id && "当前讲 · "}累计 {totals.get(row.id) ?? 0} 次练习 · 去精读
                  </small>
                </button>
              </li>
            ))}
          </ol>
          <p className={s.note}>累计含无日期的旧练习。同一讲可能出现在多个主题。</p>
        </section>
      )}
    </div>
  );
}
