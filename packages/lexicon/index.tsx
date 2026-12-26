"use client";

import { useState, useSyncExternalStore } from "react";
import type { CourseId } from "@deeplistener/course-kit";
import { lookup, normalize } from "./lookup";
import styles from "./lexicon.module.css";

interface LexiconProps {
  course: CourseId;
  term: string;
  onTerm: (term: string) => void;
  onSave: (text: string) => void;
}

const collocations: Record<string, string> = {
  plausible: "equally plausible · 两种解释看起来都说得通",
  selection: "a menu selection · 一个菜单选项",
  keypad: "a numeric keypad · 数字键盘",
  overfitting: "signs of overfitting · 过拟合的迹象",
  validation: "validation error · 验证误差",
  feedback: "immediate feedback · 即时反馈",
};
const courseNames = { CS6750: "HCI", CS7646: "ML4T" };
const examples = {
  CS6750: ["interaction", "affordance", "usability"],
  CS7646: ["portfolio", "prediction", "overfitting"],
};

function localVoice() {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  return window.speechSynthesis
    .getVoices()
    .find((voice) => voice.localService && /^en(?:[-_]|$)/i.test(voice.lang));
}

function subscribeVoices(update: () => void) {
  const synth = window.speechSynthesis;
  synth?.addEventListener("voiceschanged", update);
  return () => synth?.removeEventListener("voiceschanged", update);
}

function Pronunciation({ text }: { text: string }) {
  const available = useSyncExternalStore(
    subscribeVoices,
    () => Boolean(localVoice()),
    () => false,
  );
  const [failed, setFailed] = useState(false);

  function pronounce() {
    const voice = localVoice();
    if (!voice) return;
    setFailed(false);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.onerror = () => setFailed(true);
    window.speechSynthesis.speak(utterance);
  }

  if (!available) return <span className={styles.hint}>无本机英语语音</span>;
  return (
    <button type="button" onClick={pronounce} aria-label={`朗读 ${text}`}>
      {failed ? "朗读失败，重试" : "听发音"}
    </button>
  );
}

export default function Lexicon({ course, term, onTerm, onSave }: LexiconProps) {
  const { entry, ipa, pronounced, relatives, suggestions } = lookup(course, term);
  const query = normalize(term);
  const choices = query ? suggestions : examples[course];

  return (
    <section className={styles.panel} aria-label="离线词典">
      <label className={styles.search}>
        <span>查词与词族</span>
        <input
          type="search"
          value={term}
          placeholder="输入英文或中文释义"
          onChange={(event) => onTerm(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <div aria-live="polite">
        {entry ? (
          <>
            <h3 lang="en" className={styles.head}>
              {query}
            </h3>
            {entry.word !== query && <small>对应词条 · {entry.word}</small>}
            {ipa && (
              <p className={styles.sound}>
                <span>{pronounced === query ? "美" : "词条美音"}</span>{" "}
                <span lang="en-fonipa">/{ipa}/</span>
              </p>
            )}
            <p className={styles.source}>
              {entry.course ? courseNames[entry.course] + " 课程义" : "通用义"}
              {entry.pos && " · " + entry.pos}
            </p>
            <p>{entry.zh}</p>
            {collocations[entry.word] && <p className={styles.phrase}>{collocations[entry.word]}</p>}
            {entry.phrase && (
              <p className={styles.phrase} lang="en">
                {entry.phrase}
              </p>
            )}
          </>
        ) : (
          <p className={styles.hint}>
            {ipa && <span lang="en-fonipa">美 /{ipa}/ · </span>}
            {query ? "暂未收录释义，可试试原形或拆开复合词。" : "选中正文里的英文，或试试这些词。"}
          </p>
        )}
      </div>
      {query && (
        <div className={styles.actions}>
          {/[a-z]/.test(query) && query.length <= 120 && <Pronunciation key={query} text={query} />}
          <button type="button" className="dl-button" data-variant="default" onClick={() => onSave(term.trim())}>
            加入复习
          </button>
        </div>
      )}
      {choices.length > 0 && (
        <div className={styles.chips}>
          {choices.map((word) => (
            <button type="button" lang="en" key={word} onClick={() => onTerm(word)}>
              {word}
            </button>
          ))}
        </div>
      )}
      {entry && entry.forms.length > 0 && (
        <div className={styles.group}>
          <h4>词形</h4>
          <div className={styles.chips}>
            {[entry.word, ...entry.forms].map((word) => (
              <button
                type="button"
                lang="en"
                key={word}
                onClick={() => onTerm(word)}
                aria-pressed={query === normalize(word)}
              >
                {word}
              </button>
            ))}
          </div>
        </div>
      )}
      {relatives.length > 0 && (
        <div className={styles.group}>
          <h4>同族词</h4>
          {relatives.map(({ word, pos, zh }) => (
            <button type="button" key={word} className={styles.relative} onClick={() => onTerm(word)}>
              <strong lang="en">{word}</strong>
              <span>
                {pos} {zh}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
