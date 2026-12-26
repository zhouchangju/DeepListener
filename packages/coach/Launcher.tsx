"use client";
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Sparkles } from "lucide-react";
import type { CoachProps, ModelOption } from "./index";
import { dueCount } from "./memory";
import { inbox } from "./exchange";
import CoachPanel from "./CoachPanel";
import s from "./launcher.module.css";

type Props = Omit<CoachProps, "models"> & {
  loadModels?: (signal: AbortSignal, usage?: boolean) => Promise<ModelOption[]>;
};
export default function Launcher({ loadModels, ...props }: Props) {
  const [visible, setVisible] = useState(false);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const probe = useRef<AbortController | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => {
      clearInterval(timer);
      probe.current?.abort();
    };
  }, []);
  const refresh = (usage = false) => {
    if (!loadModels) return;
    probe.current?.abort();
    const ctrl = new AbortController();
    probe.current = ctrl;
    setChecking(true);
    void loadModels(ctrl.signal, usage)
      .then((options) => {
        if (!ctrl.signal.aborted) setModels(options);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          setModels([{ id: "ollama", label: "本机连接失败", local: true, model: "", ready: false }]);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setChecking(false);
      });
  };
  const due = dueCount(props.byId, now);
  const waiting = inbox(props.progress.fields, props.lesson.id).filter((t) =>
    props.ask ? !t.feedback : !!t.feedback,
  ).length;
  function start() {
    const media = document.querySelector<HTMLMediaElement>(props.ask ? "main video" : "main audio");
    if (media?.readyState) {
      media.pause();
      if (props.ask && props.tab === "watch" && media.currentTime !== props.progress.time)
        props.patch({ time: media.currentTime });
    }
    setVisible(true);
    refresh();
  }
  return (
    <>
      <button type="button" aria-label="课程导师" className={s.trigger} onClick={start}>
        <Sparkles size={16} />
        {props.ask ? "AI 导师" : "随身导师"}
        {due > 0 ? <small>{due} 待复测</small> : waiting > 0 ? <small>{waiting} 条</small> : null}
      </button>
      {visible &&
        createPortal(
          <CoachPanel
            {...props}
            close={() => setVisible(false)}
            models={models}
            checking={checking}
            refresh={() => refresh(true)}
          />,
          document.body,
        )}
    </>
  );
}
