"use client";

import { useEffect, useState } from "react";
import type { CoachInput, CoachProps } from "./index";
import { completeTransfer, memoryItems, practiceFor, recheck } from "./memory";
import type { MemoryItem } from "./memory";
import styles from "./memory.module.css";

type Props = CoachProps & { compose: (input: CoachInput) => void };
type Session = { phase: "mini" | "delayed"; text: string; sealed: boolean };

function date(ms: number) {
  return new Date(ms).toLocaleString("zh-CN", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Practice({
  item,
  due,
  progress,
  patch,
  compose,
}: Pick<Props, "progress" | "patch" | "compose"> & {
  item: MemoryItem;
  due: boolean;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const practiced = item.practicedAt !== undefined;
  if (!session) {
    return (
      <button
        type="button"
        onClick={() => setSession({ phase: due ? "delayed" : "mini", text: "", sealed: false })}
      >
        {practiced ? "重练复测题" : due ? "开始独立复测" : "先做一道短练习"}
      </button>
    );
  }

  const { phase, text, sealed } = session;
  const drill = practiceFor(item)[phase];
  const willRecord = phase === "delayed" && !practiced;

  function submit() {
    if (sealed || !text.trim()) return;
    setSession({ phase, text, sealed: true });
    if (willRecord) patch(completeTransfer(progress, item, Date.now()));
  }

  return (
    <div className={styles.practice}>
      <strong>{phase === "mini" ? "即时短练 · 不计入复测" : "延迟复测 · 独立作答"}</strong>
      <div lang="en">
        <p>{drill.source}</p>
        <p>{drill.question}</p>
      </div>
      <label>
        我的英文回答
        <textarea
          rows={4}
          maxLength={4800}
          value={text}
          readOnly={sealed}
          autoComplete="off"
          onChange={(event) => setSession({ phase, text: event.target.value, sealed: false })}
        />
      </label>
      <small>回答只留在当前练习中。关闭或离开后清空。复核时可先检查要交给教练的内容。</small>
      {sealed ? (
        <>
          <p role="status">自查 · {drill.check}</p>
          <div className={styles.actions}>
            <button type="button" onClick={() => compose(recheck(item, phase, text))}>
              带到教练复核
            </button>
            <button type="button" className={styles.secondary} onClick={() => setSession(null)}>
              关闭并清空
            </button>
          </div>
        </>
      ) : (
        <div className={styles.actions}>
          <button type="button" disabled={!text.trim()} onClick={submit}>
            {willRecord ? "确认独立作答并记录复测时间" : "确认独立作答，开始自查"}
          </button>
          <button type="button" className={styles.secondary} onClick={() => setSession(null)}>
            放弃本次练习
          </button>
        </div>
      )}
    </div>
  );
}

export default function Memory({ byId, rows, lesson, progress, patch, enter, compose }: Props) {
  const items = memoryItems({ ...byId, [lesson.id]: progress });
  const [now, setNow] = useState<number | null>(null);
  const nextDue = items.find((item) => item.practicedAt === undefined && item.dueAt > (now ?? 0))?.dueAt;
  useEffect(() => {
    if (now !== null && nextDue === undefined) return;
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      now === null || nextDue === undefined
        ? 0
        : Math.min(86_400_000, Math.max(0, nextDue - Date.now())),
    );
    return () => window.clearTimeout(timer);
  }, [nextDue, now]);

  if (!items.length)
    return <p className={styles.empty}>确认教练指出的具体问题后，就能在这里换一份材料练习。</p>;
  return (
    <div className={styles.memory}>
      <p>共 {items.length} 条已确认的问题。满 168 小时后换材料复测。记录作答时间不代表已掌握。</p>
      <ul>
        {items.map((item) => {
          const row = rows.find((entry) => entry.id === item.lessonId);
          const active = item.lessonId === lesson.id;
          const due = now !== null && now >= item.dueAt;
          const { label } = practiceFor(item);
          return (
            <li key={item.lessonId + item.key}>
              <div className={styles.heading}>
                <strong>{label}</strong>
                <span>{item.practicedAt !== undefined ? "已做复测" : due ? "待复测" : "待到期"}</span>
              </div>
              <small>{row ? row.code + " · " + row.title : item.lessonId}</small>
              {now !== null && (
                <p>
                  复测到期 {date(item.dueAt)}
                  {item.practicedAt !== undefined && <span> · 已于 {date(item.practicedAt)} 作答</span>}
                </p>
              )}
              <details>
                <summary>查看原问题和来源</summary>
                {item.quote && (
                  <p>
                    材料片段 · <q>{item.quote}</q>
                  </p>
                )}
                {item.learnerQuote && (
                  <p>
                    我的片段 · <q>{item.learnerQuote}</q>
                  </p>
                )}
                <small>
                  {item.provider} · {item.model} · {item.mode} · #{item.taskRef}{" "}
                  {now !== null && date(item.at)}
                </small>
              </details>
              {active ? (
                now !== null && (
                  <Practice item={item} due={due} progress={progress} patch={patch} compose={compose} />
                )
              ) : row ? (
                <button type="button" onClick={() => enter(item.lessonId, "review")}>
                  前往 {row.code} 练习
                </button>
              ) : (
                <small>此设备尚未导入该课，请先导入课程材料。</small>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
