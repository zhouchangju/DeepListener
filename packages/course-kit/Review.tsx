import type { Card, PanelProps } from "@deeplistener/course-kit";
import { calculateNextReview } from "./fsrs";
import { RotateCcw, Play, Check } from "lucide-react";
import styles from "./review.module.css";

function clock(t: number) {
  return Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
}

export default function Review({ progress, patch, jump, done, lookup }: PanelProps) {
  const { cards, fields } = progress;
  function rate(card: Card, rating: "again" | "good") {
    const key = "schedule:" + card.id;
    const previous = fields[key] ? JSON.parse(fields[key]) : {};
    const result = calculateNextReview(
      {
        ...previous,
        reps: card.reps,
        due: new Date(card.due),
        lastReview: previous.lastReview ? new Date(previous.lastReview) : undefined,
      },
      rating,
    );
    patch({
      cards: cards.map((item) =>
        item.id === card.id ? { ...item, due: result.nextReview.getTime(), reps: result.reps } : item,
      ),
      fields: { ...fields, [key]: JSON.stringify(result), ["rating:" + card.id]: rating },
    });
    if (rating === "good") done();
  }
  return (
    <div className={styles.review}>
      <h2>本课复习</h2>
      <p>先回忆这句话在讲什么，再回到原文核对。按下次复习时间排列。</p>
      {!cards.length && <p>在听课时收藏一句话，或在词典中保存一个词，就能在这里复习。</p>}
      {[...cards]
        .sort((a, b) => a.due - b.due)
        .map((c) => (
          <section key={c.id}>
            <small>{c.reps ? "下次复习 " + new Date(c.due).toLocaleString("zh-CN") : "首次复习"}</small>
            <p>{c.text}</p>
            <div className={styles.actions}>
              {/^[a-z]+(?:['’-][a-z]+)*$/i.test(c.text) && (
                <button onClick={() => lookup(c.text)}>核对词义与发音</button>
              )}
              {c.time != null && (
                <button onClick={() => jump(c.time!)}>
                  <Play size={15} /> 回听 {clock(c.time)}
                </button>
              )}
              <button onClick={() => rate(c, "again")}>
                <RotateCcw size={15} /> 仍有疑问
              </button>
              <button onClick={() => rate(c, "good")}>
                <Check size={15} /> 能解释
              </button>
            </div>
          </section>
        ))}
    </div>
  );
}
