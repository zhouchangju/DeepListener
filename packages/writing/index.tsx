"use client";

import type { PanelProps } from "@deeplistener/course-kit";
import { selectWritingTask, wordCount, type Workshop } from "./task";
import styles from "./writing.module.css";

const modes = { lesson: "随课案例", sentence: "造句", paragraph: "读图写段落" } as const;

function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*")) return <em key={i}>{part.slice(1, -1)}</em>;
    if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    return part;
  });
}

function Passage({ text }: { text: string }) {
  return (
    <div className={styles.passage}>
      {text.trim().split(/\r?\n\s*\r?\n/).map((block, i) => {
        if (/^#{1,6} /.test(block)) return <h4 key={i}>{inline(block.replace(/^#+ /, ""))}</h4>;
        if (/^[-*] /.test(block)) {
          return <ul key={i}>{block.slice(2).split(/\r?\n[-*] /).map((line, j) => (
            <li key={j}>{inline(line)}</li>
          ))}</ul>;
        }
        return <p key={i}>{inline(block)}</p>;
      })}
    </div>
  );
}

function Chart({ chart }: { chart: Workshop["chart"] }) {
  const values = chart.rows.flatMap(row => row.slice(1).map(Number));
  const min = Math.min(0, ...values);
  const span = Math.max(0, ...values) - min || 1;
  return (
    <table className={styles.chart} lang="en">
      <caption>{chart.caption}</caption>
      <thead><tr>{chart.columns.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>
        {chart.rows.map(([label, ...cells]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {cells.map((value, i) => (
              <td key={i}>
                {value}
                <span aria-hidden="true" className={styles.track}>
                  <span style={{
                    left: ((Math.min(0, Number(value)) - min) / span) * 100 + "%",
                    width: (Math.abs(Number(value)) / span) * 100 + "%",
                  }} />
                </span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function WritingPanel({ lesson, progress, patch, capture, done }: PanelProps) {
  const { fields } = progress;
  const { course, base, mode, unit, group, items, index, item, id, first, submitted, instruction } =
    selectWritingTask(lesson, fields);
  function save(key: string, value: string) {
    patch({ fields: { ...fields, [key]: value } });
  }

  const editor = id + (submitted ? ".retry" : ".draft");
  const value = fields[editor] ?? "";
  const words = wordCount(value);
  const go = (n: number) => save(group + ".cursor", String(n));

  return (
    <section aria-label="课程写作" className={styles.panel}>
      <div className={styles.modes} role="group" aria-label="练习方式">
        {Object.entries(modes).map(([key, label]) => (
          key !== "lesson" || lesson.writing ? (
            <button type="button" key={key} aria-pressed={mode === key}
              onClick={() => save(base + ".mode", key)}>{label}</button>
          ) : null
        ))}
      </div>
      {mode === "lesson" ? <h3>{item.title}</h3> : (
        <div className={styles.controls}>
          <label>练习主题
            <select value={unit.unit} onChange={event => save(base + ".unit", event.target.value)}>
              {course.map(topic => (
                <option key={topic.unit} value={topic.unit}>
                  {topic.unit} · {topic.title}{topic.unit === lesson.workshop ? "（本课推荐）" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>题目
            <select value={index} onChange={event => go(Number(event.target.value))}>
              {items.map((_, i) => (
                <option key={i} value={i}>
                  {i + 1} / {items.length}{fields[`${group}.${i}.first`] ? " · 已答" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div key={id} className={styles.task}>
        {mode === "lesson" && (
          <div lang="en">
            <h4>Read · 阅读材料</h4>
            <Passage text={item.body} />
          </div>
        )}
        {mode === "paragraph" && (
          <>
            <details className={styles.context}>
              <summary>阅读案例背景 · 虚构练习</summary>
              <div lang="en"><Passage text={item.body} /></div>
            </details>
            <Chart chart={unit.chart} />
          </>
        )}
        <div className={styles.prompt}>
          <h4>{instruction}</h4>
          <Passage text={item.prompt} />
        </div>
        {submitted && (
          <>
            <div>
              <h4>首次作答 · 已锁定</h4>
              <p lang="en" className={styles.first}>{first}</p>
              <button type="button" onClick={() => capture(first)}>加入复习</button>
            </div>
            <details className={styles.review} open>
              <summary>{mode === "lesson" ? "Review · 对照讲评" : item.title}</summary>
              <Passage text={item.review} />
            </details>
          </>
        )}
        <label className={styles.editor}>
          <span>{submitted ? "再写一次" : "我的首稿"}<small>{words} 词</small></span>
          <textarea lang="en" value={value} rows={mode === "sentence" ? 3 : 6}
            onChange={event => save(editor, event.target.value)}
            placeholder={submitted ? "折起讲评，试着换一种写法。" : "先独立作答，提交后可查看讲评。"} />
        </label>
        <div className={styles.actions}>
          <small>{submitted ? "改写单独保留，首答不变。" : "至少写 3 个英文单词。提交后首答将锁定。"}</small>
          {!submitted ? (
            <button type="button" className="dl-button" data-variant="default" disabled={words < 3}
              onClick={() => { save(id + ".first", value.trim()); done(); }}>提交并查看讲评</button>
          ) : (
            <button type="button" disabled={words < 3} onClick={() => capture(value.trim())}>
              将改写加入复习
            </button>
          )}
        </div>
      </div>
      {items.length > 1 && (
        <div className={styles.nav}>
          <button type="button" disabled={index === 0} onClick={() => go(index - 1)}>上一题</button>
          <small>句间 · 虚构练习</small>
          <button type="button" disabled={index === items.length - 1} onClick={() => go(index + 1)}>下一题</button>
        </div>
      )}
    </section>
  );
}
