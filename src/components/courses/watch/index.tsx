"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { Cue, PanelProps } from "@deeplistener/course-kit";
import { BookmarkPlus, EyeOff, Repeat } from "lucide-react";
import Shadow from "./Shadow";
import styles from "./watch.module.css";

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

// Same overlap and gap rules as video-subtitles/presentation, retaining the
// cue index so repeated phrases still scroll to the correct occurrence.
function activeIndex(cues: Cue[], time: number) {
  return cues.findLastIndex(({ startTime, endTime }) => time >= startTime && time <= endTime);
}

const Words = memo(function Words({ text, lookup }: { text: string; lookup: PanelProps["lookup"] }) {
  return (
    <span className={styles.words} lang="en">
      {text.split(/([a-zA-Z]+(?:['’-][a-zA-Z]+)*)/).map((part, i) =>
        i % 2 ? (
          <button type="button" key={i} onClick={() => lookup(part)}>{part}</button>
        ) : part,
      )}
    </span>
  );
});

export default function WatchPanel({ lesson, progress, patch, lookup, capture, done }: PanelProps) {
  const { cues, transcript } = lesson;
  const video = useRef<HTMLVideoElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const resume = useRef(progress.time);
  const lastSave = useRef(0);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [blind, setBlind] = useState(false);
  const [active, setActive] = useState(-1);
  const [repeat, setRepeat] = useState<Cue | null>(null);
  const [rate, setRate] = useState(1);
  const playable = lesson.mediaAvailable && !failed;
  const timed = cues.length > 0;
  const hidden = playable && blind;

  useEffect(() => {
    const player = video.current;
    return () => player?.pause();
  }, []);

  useEffect(() => {
    const container = list.current;
    const row = container?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!container || !row || hidden) return;
    container.scrollTop = row.offsetTop - (container.clientHeight - row.offsetHeight) / 2;
  }, [active, hidden]);

  const lookUpWord = useCallback((term: string) => {
    video.current?.pause();
    lookup(term);
  }, [lookup]);

  function save(player: HTMLVideoElement) {
    if (!player.readyState || !Number.isFinite(player.currentTime)) return;
    lastSave.current = performance.now();
    patch({ time: player.currentTime });
  }

  function sync(player: HTMLVideoElement) {
    if (repeat && !player.paused && !player.seeking && player.currentTime >= repeat.endTime) {
      player.currentTime = repeat.startTime;
    }
    setActive(activeIndex(cues, player.currentTime));
    if (!player.paused && performance.now() - lastSave.current >= 3000) save(player);
  }

  function playCue(cue: Cue) {
    const player = video.current;
    if (!player) return;
    player.currentTime = cue.startTime;
    void player.play().catch(() => {
      // Native controls remain available if the browser blocks playback.
    });
  }

  function bookmark(text: string, time?: number) {
    capture(text, time ?? (playable && ready ? video.current?.currentTime : undefined));
  }

  return (
    <section className={styles.panel} aria-label="课程精听">
      {playable ? (
        <video
          ref={video}
          className={styles.video}
          controls
          playsInline
          preload="metadata"
          src={`/api/courses/media/${encodeURIComponent(lesson.id)}`}
          onLoadedMetadata={({ currentTarget: player }) => {
            player.currentTime = Math.max(0, Math.min(resume.current, player.duration));
            lastSave.current = performance.now();
            setActive(activeIndex(cues, player.currentTime));
            setReady(true);
          }}
          onError={() => setFailed(true)}
          onRateChange={({ currentTarget }) => setRate(currentTarget.playbackRate)}
          onTimeUpdate={({ currentTarget }) => sync(currentTarget)}
          onPause={({ currentTarget }) => save(currentTarget)}
          onSeeked={({ currentTarget: player }) => {
            if (repeat && (player.currentTime < repeat.startTime || player.currentTime >= repeat.endTime)) {
              setRepeat(null);
            }
            setActive(activeIndex(cues, player.currentTime));
            if (player.paused) save(player);
          }}
          onEnded={() => { if (repeat) playCue(repeat); }}
        />
      ) : (
        <p className={styles.notice} role="status">视频暂时无法播放，仍可阅读英文原文、查词和收藏。</p>
      )}

      <div className={styles.tools}>
        {playable && (
          <>
            <select
              aria-label="播放速度"
              value={rate}
              onChange={(event) => {
                if (video.current) video.current.playbackRate = Number(event.target.value);
              }}
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((speed) => (
                <option key={speed} value={speed}>{speed}×</option>
              ))}
            </select>
            {timed && (
              <button
                type="button"
                disabled={!ready || (!repeat && active === -1)}
                aria-pressed={!!repeat}
                onClick={() => {
                  if (repeat) setRepeat(null);
                  else {
                    setRepeat(cues[active]);
                    playCue(cues[active]);
                  }
                }}
              >
                <Repeat size={16} aria-hidden /> 单句循环
              </button>
            )}
            <button type="button" aria-pressed={blind} onClick={() => setBlind(!blind)}>
              <EyeOff size={16} aria-hidden /> {blind ? "显示原文" : "盲听"}
            </button>
          </>
        )}
        <Shadow video={video} />
      </div>

      {!hidden && (
        <>
          <div className={styles.heading}>
            <h3>{timed && playable ? "同步字幕" : "英文原文"}</h3>
            <span>{timed && playable ? "点时间播放 · 点单词查词" : "点单词查词"}</span>
          </div>
          <div className={styles.list} ref={list} role="region" aria-label="英文原文" tabIndex={0}>
            {timed ? cues.map((cue, index) => (
              <div
                key={index}
                className={styles.row}
                aria-current={playable && active === index ? "true" : undefined}
              >
                {playable && (
                  <button
                    type="button"
                    className={styles.time}
                    disabled={!ready}
                    aria-label={`从 ${clock(cue.startTime)} 播放`}
                    onClick={() => {
                      if (repeat) setRepeat(cue);
                      playCue(cue);
                    }}
                  >
                    {clock(cue.startTime)}
                  </button>
                )}
                <Words text={cue.text} lookup={lookUpWord} />
                <button
                  type="button"
                  className={styles.capture}
                  aria-label={`收藏 ${clock(cue.startTime)} 的句子`}
                  onClick={() => bookmark(cue.text, cue.startTime)}
                >
                  <BookmarkPlus size={18} aria-hidden />
                </button>
              </div>
            )) : transcript.trim() ? transcript.trim().split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map((text, index) => (
              <div key={index} className={styles.row}>
                <Words text={text} lookup={lookUpWord} />
                <button
                  type="button"
                  className={styles.capture}
                  aria-label={`收藏第 ${index + 1} 段`}
                  onClick={() => bookmark(text)}
                >
                  <BookmarkPlus size={18} aria-hidden />
                </button>
              </div>
            )) : <p className={styles.notice}>本节暂无英文原文。</p>}
          </div>
        </>
      )}
      <button type="button" className={styles.next} onClick={()=>{patch({fields:{...progress.fields,"watch.finished":"yes"}});done()}}>{progress.fields["watch.finished"]==="yes"?"已记录精听":"完成精听"}</button>
    </section>
  );
}
