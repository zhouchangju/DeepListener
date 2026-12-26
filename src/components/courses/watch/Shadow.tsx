"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Mic, Square } from "lucide-react";
import styles from "./watch.module.css";

type Phase = "idle" | "requesting" | "recording" | "finishing" | "error";

export default function Shadow({ video }: { video: RefObject<HTMLVideoElement | null> }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [clip, setClip] = useState("");
  const audio = useRef<HTMLAudioElement>(null);
  const session = useRef<AbortController | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    const player = video.current;
    const pauseClip = () => audio.current?.pause();
    player?.addEventListener("play", pauseClip);
    return () => {
      player?.removeEventListener("play", pauseClip);
      session.current?.abort();
    };
  }, [video]);

  useEffect(() => () => {
    if (clip) URL.revokeObjectURL(clip);
  }, [clip]);

  function stop() {
    const current = recorder.current;
    if (current?.state === "recording") {
      setPhase("finishing");
      current.stop();
    }
  }

  async function start() {
    video.current?.pause();
    audio.current?.pause();
    setPhase("requesting");
    const controller = new AbortController();
    session.current = controller;
    const { signal } = controller;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const release = () => stream.getTracks().forEach((track) => track.stop());
      if (signal.aborted) return release();
      signal.addEventListener("abort", release, { once: true });
      video.current?.pause();
      const current = new MediaRecorder(stream);
      recorder.current = current;
      const chunks: Blob[] = [];
      current.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      current.onerror = () => {
        if (signal.aborted) return;
        controller.abort();
        setPhase("error");
      };
      current.onstop = () => {
        if (signal.aborted) return;
        controller.abort();
        if (!chunks.length) return setPhase("error");
        setClip(URL.createObjectURL(new Blob(chunks, { type: current.mimeType })));
        setPhase("idle");
      };
      current.start();
      setPhase("recording");
      const timeout = window.setTimeout(stop, 60000);
      video.current?.addEventListener("play", stop, { signal });
      signal.addEventListener("abort", () => {
        window.clearTimeout(timeout);
        if (current.state !== "inactive") current.stop();
        recorder.current = null;
      }, { once: true });
    } catch {
      if (signal.aborted) return;
      controller.abort();
      setPhase("error");
    }
  }

  const recording = phase === "recording";
  return (
    <>
      <button
        type="button"
        disabled={phase === "requesting" || phase === "finishing"}
        aria-pressed={recording}
        onClick={recording ? stop : start}
        title="录音最多 60 秒，仅供本次回听"
      >
        {recording ? <Square size={15} aria-hidden /> : <Mic size={16} aria-hidden />}
        {recording ? "停止录音" : phase === "requesting" ? "等待授权" : "跟读录音"}
      </button>
      {phase === "error" && <span role="status">无法录音，请检查麦克风权限和浏览器支持。</span>}
      {clip && (phase === "idle" || phase === "error") && (
        <audio
          ref={audio}
          controls
          src={clip}
          aria-label="回听跟读录音"
          onPlay={() => video.current?.pause()}
          className={styles.audio}
        />
      )}
    </>
  );
}
