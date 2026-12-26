"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import type { CoachInput, ToolProps } from "./index";
import styles from "./oral.module.css";

type Props = ToolProps & {
  compose: (input: CoachInput) => void;
  followUp?: string;
  canRecord?: boolean;
  transcribe?: (url: string, signal: AbortSignal) => Promise<string>;
};
type Phase = "ready" | "requesting" | "speaking" | "review" | "saved";
const seconds = 60;
const prefix = "coach.oral.v1.";
const response = z.object({
  question: z.string().trim().min(1).max(1600),
  attempt: z.string().trim().min(1).max(4800),
  at: z.number().int().nonnegative(),
});
type Response = z.infer<typeof response>;

function savedRounds(fields: ToolProps["progress"]["fields"]) {
  return Object.entries(fields)
    .flatMap(([key, value]) => {
      if (!key.startsWith(prefix)) return [];
      try {
        const result = response.safeParse(JSON.parse(value));
        return result.success ? [{ key, ...result.data }] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.at - a.at);
}

function localVoice() {
  if (typeof window.SpeechSynthesisUtterance !== "function") return;
  return window.speechSynthesis
    ?.getVoices()
    .find((voice) => voice.localService && /^en(?:[-_]|$)/i.test(voice.lang));
}

function listenForVoices(update: () => void) {
  window.speechSynthesis?.addEventListener("voiceschanged", update);
  return () => window.speechSynthesis?.removeEventListener("voiceschanged", update);
}

function recordingFormat() {
  if (
    !window.isSecureContext ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === "undefined" ||
    !MediaRecorder.isTypeSupported ||
    (navigator.maxTouchPoints > 0 && window.matchMedia("(pointer: coarse)").matches) ||
    /android|mobile|iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  )
    return "";
  const player = document.createElement("audio");
  return (
    ["audio/webm", "audio/mp4", "audio/ogg"].find(
      (mime) => MediaRecorder.isTypeSupported(mime) && player.canPlayType(mime),
    ) ?? ""
  );
}

const noEvents = () => () => {};
const inBrowser = () => true;
const unavailable = () => false;
const hasVoice = () => Boolean(localVoice());

function useRecording() {
  const client = useSyncExternalStore(noEvents, inBrowser, unavailable);
  const format = useMemo(() => (client ? recordingFormat() : ""), [client]);
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState("");
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const pending = useRef<AbortController | null>(null);
  const url = useRef("");

  function stop() {
    pending.current?.abort();
    const active = recorder.current;
    if (active && active.state !== "inactive") active.stop();
    active?.stream.getTracks().forEach((track) => track.stop());
  }

  useEffect(
    () => () => {
      if (recorder.current) {
        recorder.current.onstop = null;
        recorder.current.onerror = null;
      }
      stop();
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  async function record() {
    const request = new AbortController();
    pending.current = request;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (request.signal.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      const active = new MediaRecorder(stream, { mimeType: format });
      recorder.current = active;
      const chunks: Blob[] = [];
      active.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      active.onerror = () => {
        setRecording(false);
        setError("录音中断，仍可手写回答。");
        stop();
      };
      active.onstop = () => {
        setRecording(false);
        active.stream.getTracks().forEach((track) => track.stop());
        if (!chunks.length) {
          setError("没有录到声音，请直接手写回答。");
          return;
        }
        url.current = URL.createObjectURL(new Blob(chunks, { type: active.mimeType || format }));
        setClip(url.current);
      };
      active.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (request.signal.aborted) return false;
      setError("无法使用麦克风，已切换到无录音练习。");
    }
    return true;
  }

  return { format, recording, clip, error, record, stop };
}

function Defense(props: Props) {
  const { lesson } = props;
  const topic = lesson.title.trim().slice(0, 300) || lesson.reading.title.slice(0, 300);
  const first =
    lesson.course === "CS6750"
      ? `What does “${topic}” teach us about designing for people? Explain it to a beginner using one everyday example.`
      : `How would you explain “${topic}” to a new teammate? Give one example of a trading decision it could affect and explain why.`;
  const second = `Think back to your example for “${topic}”. What could change to make your explanation misleading, and how would you revise it?`;
  const [round, setRound] = useState({ id: 0, question: first });
  function change(question: string) {
    setRound({ id: round.id + 1, question });
  }
  return (
    <Round
      key={round.id}
      {...props}
      first={first}
      second={second}
      question={round.question}
      change={change}
    />
  );
}

function Round({
  lesson,
  progress,
  patch,
  compose,
  followUp,
  canRecord = true,
  transcribe,
  first,
  second,
  question,
  change,
}: Props & {
  first: string;
  second: string;
  question: string;
  change: (question: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [savedKey, setSavedKey] = useState("");
  const [attempt, setAttempt] = useState("");
  const [transcribing, setTranscribing] = useState(false);
  const [suggested, setSuggested] = useState("");
  const [speechError, setSpeechError] = useState("");
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  async function recognize() {
    if (!transcribe || transcribing) return;
    const ctrl = new AbortController();
    running.current = ctrl;
    setSpeechError("");
    setTranscribing(true);
    try {
      const words = await transcribe(audio.clip, ctrl.signal);
      if (!ctrl.signal.aborted) setSuggested(words);
    } catch {
      if (!ctrl.signal.aborted) setSpeechError("本机转写不可用，请回听录音并自行输入。");
    } finally {
      if (!ctrl.signal.aborted) setTranscribing(false);
    }
  }
  const [left, setLeft] = useState(seconds);
  const [voiceError, setVoiceError] = useState(false);
  const voiceAvailable = useSyncExternalStore(listenForVoices, hasVoice, unavailable);
  const speaking = useRef<SpeechSynthesisUtterance | null>(null);
  const audio = useRecording();
  const history = useMemo(() => savedRounds(progress.fields), [progress.fields]);
  const current = history.find((entry) => entry.key === savedKey);
  const past = history.filter((entry) => entry.key !== savedKey);
  const full = Object.keys(progress.fields).length >= 4096;
  const next = followUp?.trim().slice(0, 1600);
  const idle = phase === "ready" || phase === "saved";

  function silence() {
    if (!speaking.current) return;
    speaking.current.onerror = null;
    speaking.current.onend = null;
    speaking.current = null;
    window.speechSynthesis.cancel();
  }

  useEffect(() => silence, []);

  function readAloud() {
    silence();
    const voice = localVoice();
    if (!voice) return setVoiceError(true);
    setVoiceError(false);
    const utterance = new SpeechSynthesisUtterance(question);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.onerror = () => setVoiceError(true);
    utterance.onend = () => {
      speaking.current = null;
    };
    speaking.current = utterance;
    window.speechSynthesis.speak(utterance);
  }

  function finish() {
    audio.stop();
    setPhase("review");
  }

  const expire = useEffectEvent(finish);
  useEffect(() => {
    if (phase !== "speaking") return;
    const end = Date.now() + seconds * 1000;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(remaining);
      if (!remaining) expire();
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase]);

  async function start(record: boolean) {
    silence();
    if (record) {
      setPhase("requesting");
      if (!(await audio.record())) return;
    }
    setPhase("speaking");
  }

  function save() {
    if (phase !== "review" || !attempt.trim() || full) return;
    const entry: Response = { question, attempt: attempt.trim(), at: Date.now() };
    const key = prefix + crypto.getRandomValues(new Uint32Array(4)).join("-");
    patch({ fields: { ...progress.fields, [key]: JSON.stringify(entry) } });
    setSavedKey(key);
    setPhase("saved");
  }

  function prepare(entry: Response) {
    compose({
      lessonId: lesson.id,
      mode: "oral",
      question: entry.question,
      attempt: entry.attempt,
      source: (lesson.reading.body.trim() || lesson.transcript.trim() || lesson.title).slice(0, 6000),
      previous: "",
    });
  }

  function renderAnswer(entry: Response & { key: string }) {
    return (
      <div key={entry.key} className={styles.saved}>
        {entry.key !== savedKey && <strong lang="en">{entry.question}</strong>}
        <p lang="en">{entry.attempt}</p>
        <button type="button" onClick={() => prepare(entry)}>
          准备 AI 追问
        </button>
        <small>在教练里确认后才发送。</small>
      </div>
    );
  }

  return (
    <div className={styles.oral}>
      <div className={styles.row}>
        <strong>{question === first ? "用英语讲给新手听" : "英语追问"}</strong>
        {phase === "speaking" && (
          <span role="timer" className={styles.clock}>
            剩余 {left} 秒
          </span>
        )}
      </div>
      <p className={styles.question} lang="en">
        {question}
      </p>
      {phase === "ready" && (
        <>
          <p>先合上资料，用自己的话说 60 秒。也可以直接打字。</p>
          <div className={styles.row}>
            <button type="button" className="dl-button" data-variant="default" onClick={() => start(false)}>
              开始计时
            </button>
            {canRecord && audio.format && (
              <button type="button" onClick={() => start(true)}>
                录音并计时
              </button>
            )}
            {voiceAvailable && (
              <button type="button" onClick={readAloud}>
                本机朗读题目
              </button>
            )}
          </div>
          {canRecord && audio.format && <small>录音仅在本轮保留。可选择本机转写，换题或离开即清除。</small>}
          {(!voiceAvailable || voiceError) && <small>本机英语朗读不可用，请直接读题。</small>}
        </>
      )}
      {phase === "requesting" && (
        <div className={styles.row}>
          <span role="status">正在等候麦克风权限…</span>
          <button
            type="button"
            onClick={() => {
              audio.stop();
              setPhase("speaking");
            }}
          >
            跳过录音
          </button>
        </div>
      )}
      {phase === "speaking" && (
        <div className={styles.row}>
          {audio.recording && <strong role="status">正在录音</strong>}
          <button type="button" onClick={finish}>
            结束作答
          </button>
        </div>
      )}
      {audio.error && <small role="status">{audio.error}</small>}
      {audio.clip && (
        <audio
          controls
          controlsList="nodownload noremoteplayback"
          ref={(player) => {
            if (player) player.disableRemotePlayback = true;
          }}
          src={audio.clip}
          aria-label="回听本轮录音"
        />
      )}
      {audio.clip && transcribe && phase === "review" && (
        <div>
          <button disabled={transcribing} type="button" onClick={() => void recognize()}>
            {transcribing ? "本机转写中…" : "用本机 Whisper 转写"}
          </button>
          {suggested && (
            <>
              <p lang="en">{suggested}</p>
              <button disabled={!!attempt.trim()} onClick={() => setAttempt(suggested)}>
                放入空白回答框，核对后再保存
              </button>
            </>
          )}
          {speechError && <small>{speechError}</small>}
        </div>
      )}
      {(phase === "speaking" || phase === "review") && (
        <label>
          我的英文原话
          <textarea
            lang="en"
            rows={5}
            value={attempt}
            maxLength={4800}
            spellCheck={false}
            onChange={(event) => setAttempt(event.target.value)}
            placeholder="Write down what you actually said…"
          />
        </label>
      )}
      {phase === "review" && (
        <>
          <p role="status">{left === 0 ? "时间到。" : "计时结束。"}按原话补全转述，保留卡住的地方。</p>
          <div className={styles.row}>
            <button
              type="button"
              className="dl-button" data-variant="default"
              disabled={!attempt.trim() || full}
              onClick={save}
            >
              保存本轮文字
            </button>
            {!attempt.trim() && (
              <button type="button" onClick={() => change(question)}>
                重新开始
              </button>
            )}
            <small>
              {full ? "本课记录已满，请先复制原话留存。" : "只保存题目和文字，不发送给 AI。"}
            </small>
          </div>
        </>
      )}
      {phase === "saved" && <p role="status">已记录。回想一下，哪句话还需要一个例子才能说清？</p>}
      {idle && (
        <>
          {current && renderAnswer(current)}
          {past.length > 0 && (
            <details>
              <summary>查看之前的回答（{past.length}）</summary>
              {past.map(renderAnswer)}
            </details>
          )}
          <div className={styles.row}>
            {next && next !== question && (
              <button type="button" onClick={() => change(next)}>
                回答 AI 追问
              </button>
            )}
            {history.length > 0 && question !== second && (
              <button type="button" onClick={() => change(second)}>
                离线追问
              </button>
            )}
            {(phase === "saved" || question !== first) && (
              <button type="button" onClick={() => change(first)}>
                回到首题
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function Oral(props: Props) {
  return <Defense key={props.lesson.id} {...props} />;
}
