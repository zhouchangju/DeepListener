"use client";
import { active, forks, type History } from "./transfer";

function Draft({ history, head }: { history: History; head: string }) {
  const { notes, fields, cards } = active({ ...history, head });
  const excerpts = Object.entries(fields).filter(([key]) =>
    /\.(initial|revised|first|draft|retry)$/.test(key),
  );
  return (
    <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
      {notes && <p>笔记 · {notes}</p>}
      {excerpts.map(([k, value]) => (
        <p key={k}>
          <small>{k}</small>
          <br />
          {value}
        </p>
      ))}
      <small>复习记录 {cards.length} 条</small>
      <details>
        <summary>全部字段</summary>
        <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify({ fields, cards }, null, 2)}</pre>
      </details>
    </div>
  );
}

export default function Forks({ histories }: { histories: History[] }) {
  return (
    <>
      {histories.map((h) =>
        forks(h).map((branch) => (
          <details
            key={branch.id}
            style={{ borderBlockStart: "1px solid var(--border)", marginBlock: 12, paddingBlock: 8 }}
          >
            <summary style={{ cursor: "pointer" }}>
              {h.lesson.toUpperCase()} · 两端都改过，已保留两版
            </summary>
            <b>当前稿</b>
            <Draft history={h} head={h.head} />
            <b>
              另一版 · {branch.origin === "mobile" ? "手机" : "电脑"} ·{" "}
              {new Date(branch.at).toLocaleString()}
            </b>
            <Draft history={h} head={branch.id} />
            <small>可复制需要的段落到二稿。两版都会随记录导出。</small>
          </details>
        )),
      )}
    </>
  );
}
