"use client";

import { useMemo, useState } from "react";
import type { CoachInput, ToolProps } from "./index";
import {
  findEvidence,
  firstExplanation,
  lessonEvidence,
  questionFor,
  recallPrompt,
  type Evidence,
} from "./offline-evidence";
import styles from "./offline.module.css";

type Props = ToolProps & { query: string; compose: (input: CoachInput) => void };

export default function Offline(props: Props) {
  return <Search key={JSON.stringify([props.lesson.id, props.query])} {...props} />;
}

function Search(props: Props) {
  const { lesson, query } = props;
  const [term, setTerm] = useState(query);
  const [index, setIndex] = useState(0);
  const [drill, setDrill] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const rows = useMemo(() => lessonEvidence(lesson), [lesson]);
  const hits = useMemo(() => findEvidence(rows, term), [rows, term]);
  const position = index < hits.length ? index : 0;
  const row = hits[position];
  const draftKey = row && row.key + (drill ? ".drill" : ".explain");

  function search(value: string) {
    setTerm(value);
    setIndex(0);
  }

  return (
    <section className={styles.tool} aria-label="离线自学">
      <div className={styles.bar}>
        <strong>离线自学</strong>
        <div className={styles.actions}>
          <button type="button" aria-pressed={!drill} onClick={() => setDrill(false)}>
            查原文
          </button>
          <button type="button" aria-pressed={drill} onClick={() => setDrill(true)}>
            遮文自测
          </button>
        </div>
      </div>
      <p className={styles.hint}>只查本课正文和讲稿。自测由你对照原文，不调用模型或评分。</p>
      {rows.length === 0 ? (
        <p role="status">本课没有可检索的正文或讲稿，暂时无法进行离线自测。</p>
      ) : (
        <>
          <div className={styles.search}>
            <input
              type="search"
              aria-label="检索本课原文"
              value={term}
              placeholder={
                lesson.course === "CS6750" ? "试试「可供性」或 feedback" : "试试「过拟合」或 portfolio"
              }
              onChange={(event) => search(event.target.value)}
            />
            {term && (
              <button type="button" onClick={() => search("")}>
                清空
              </button>
            )}
          </div>
          {!row ? (
            <p role="status">本课没有匹配的证据。试试英文关键词，或清空后逐段浏览。</p>
          ) : (
            <>
              <div className={styles.bar}>
                <span role="status">
                  {row.label} · {position + 1} / {hits.length}
                </span>
                <div className={styles.actions}>
                  <button type="button" disabled={!position} onClick={() => setIndex(position - 1)}>
                    上一条
                  </button>
                  <button
                    type="button"
                    disabled={position >= hits.length - 1}
                    onClick={() => setIndex(position + 1)}
                  >
                    下一条
                  </button>
                </div>
              </div>
              <Practice
                key={draftKey}
                {...props}
                row={row}
                drill={drill}
                draft={drafts[draftKey] ?? ""}
                edit={(value) => setDrafts((old) => ({ ...old, [draftKey]: value }))}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}

function Practice({
  lesson,
  row,
  drill,
  draft,
  edit,
  progress,
  patch,
  jump,
  compose,
}: Props & {
  row: Evidence;
  drill: boolean;
  draft: string;
  edit: (value: string) => void;
}) {
  const [response, setResponse] = useState("");
  const [question, setQuestion] = useState("");
  const first = progress.fields[row.key];
  const hidden = drill && !response;
  const writing = hidden || (!drill && first === undefined);
  const full = first === undefined && Object.keys(progress.fields).length >= 4096;

  function submit() {
    const fields = firstExplanation(progress.fields, row, draft);
    if (fields) patch({ fields });
    if (drill) setResponse(draft);
    edit("");
  }

  return (
    <>
      {drill && (
        <p className={styles.prompt} lang="en">
          {recallPrompt(row)}
        </p>
      )}
      {response && <p className={styles.text}>本次回忆 · {response}</p>}
      {!hidden && (
        <>
          <blockquote className={styles.text}>{row.text}</blockquote>
          {row.kind === "clip" &&
            (lesson.mediaAvailable ? (
              <button type="button" onClick={() => jump(row.time)}>
                从这里回听
              </button>
            ) : (
              <span className={styles.hint}>当前设备没有本课音频。</span>
            ))}
          {first && !drill && <p className={styles.text}>我的首次解释 · {first}</p>}
          {drill && <p className={styles.hint}>对照原文，找出你漏掉的限定条件，再检查例子是否成立。</p>}
        </>
      )}
      {writing && (
        <>
          <label className={styles.label}>
            {drill ? "先凭记忆用英语回答" : "用自己的话解释这段内容"}
            <textarea
              value={draft}
              maxLength={4800}
              rows={3}
              onChange={(event) => edit(event.target.value)}
            />
          </label>
          <span className={styles.hint}>
            {full
              ? "本课记录已满，无法保存新解释。"
              : first !== undefined
                ? "首次解释已保留，本次只做对照。"
                : "提交后保留首次解释，随本课进度保存。"}
          </span>
          <button
            type="button"
            className="dl-button" data-variant="default"
            disabled={!draft.trim() || (full && !drill)}
            onClick={submit}
          >
            {drill ? "提交并对照原文" : "保存首次解释"}
          </button>
        </>
      )}
      {!hidden && (
        <details>
          <summary>针对这段原文提问</summary>
          <label className={styles.label}>
            想弄清什么？
            <textarea
              rows={2}
              value={question}
              maxLength={1600}
              placeholder="留空则请教练提示线索并追问"
              onChange={(event) => setQuestion(event.target.value)}
            />
          </label>
          <p className={styles.hint}>
            只带入当前原文{response || first ? "和你的这条回答" : ""}，不会自动发送。
          </p>
          <button
            type="button"
            onClick={() => compose(questionFor(lesson.id, row, question, response || first || ""))}
          >
            带入提问框
          </button>
        </details>
      )}
    </>
  );
}
