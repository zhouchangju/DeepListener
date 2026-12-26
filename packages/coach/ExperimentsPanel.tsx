"use client";

import { useId, useState } from "react";
import type { CoachInput, ToolProps } from "./index";
import {
  direction,
  explainInput,
  holdout,
  labs,
  observe,
  selectLab,
  training,
  type Lab,
  type Observation,
  type Prediction,
} from "./experiments";
import styles from "./experiments.module.css";

type Props = ToolProps & { compose: (input: CoachInput) => void; topic?: string };

function Plot({ point }: { point: Observation }) {
  if (point.lab === "fit") {
    const width = 256 / point.means.length;
    const y = (v: number) => 112 - 10 * v;
    return (
      <svg
        viewBox="0 0 300 140"
        role="img"
        aria-label={`分箱回归。圆点为训练点，空心菱形为留出点。各箱预测均值依次为 ${point.means.join("、")}。`}
      >
        {[0, 5, 10].map((tick) => (
          <g key={tick}>
            <text x="22" y={y(tick) + 4} textAnchor="end">
              {tick}
            </text>
            <path d={`M30 ${y(tick)}h256`} className={styles.grid} />
          </g>
        ))}
        <text x="5" y="64">
          y
        </text>
        <text x="158" y="132" textAnchor="middle">
          x
        </text>
        {point.means.map((mean, i) => (
          <g key={i}>
            <path d={`M${30 + i * width} 12v100`} className={styles.grid} strokeDasharray="3 3" />
            <path d={`M${30 + i * width} ${y(mean)}h${width}`} className={styles.line} />
          </g>
        ))}
        {training.map((v, i) => (
          <circle key={i} cx={34 + i * 16} cy={y(v)} r="3.1" className={styles.dot} />
        ))}
        {holdout.map((v, i) => (
          <path
            key={i}
            d={`M${42 + i * 16} ${y(v) - 3.5}l3.5 3.5-3.5 3.5-3.5-3.5z`}
            className={styles.diamond}
          />
        ))}
      </svg>
    );
  }
  if (point.lab === "fitts") {
    return (
      <svg
        viewBox="0 0 300 86"
        role="img"
        aria-label={`起点距目标中心 200 像素，目标宽 ${point.value} 像素`}
      >
        <rect
          x={228 - point.value / 2}
          y="20"
          width={point.value}
          height="40"
          rx="4"
          className={styles.area}
        />
        <path d="M28 40H228m-6-5 6 5-6 5" className={styles.line} />
        <circle cx="28" cy="40" r="4" className={styles.dot} />
        <path d="M228 16v48" className={styles.guide} strokeDasharray="3 3" />
        <text x="28" y="78" textAnchor="middle">
          起点
        </text>
        <text x="116" y="30" textAnchor="middle">
          D = 200
        </text>
        <text x="228" y="78" textAnchor="middle">
          W = {point.value}
        </text>
      </svg>
    );
  }
  const split = 24 + (point.value / 1200) * 252;
  return (
    <svg
      viewBox="0 0 300 78"
      role="img"
      aria-label={`点击后 ${point.value} 毫秒首次反馈，重复点击 ${point.score} 次，1,200 毫秒上传完成`}
    >
      <rect x="24" y="31" width="252" height="13" rx="3" className={styles.area} />
      <rect x="24" y="31" width={split - 24} height="13" rx="3" className={styles.wait} />
      <path d={`M${split} 24v25`} className={styles.line} />
      {[400, 800].map((time) => (
        <g key={time} transform={`translate(${24 + (time / 1200) * 252}, 37.5)`}>
          <circle r="4" className={point.retries.includes(time) ? styles.retry : styles.pending} />
          <text y="28" textAnchor="middle">
            {time}
          </text>
        </g>
      ))}
      <text x={Math.min(250, Math.max(50, split))} y="16" textAnchor="middle">
        反馈 {point.value} ms
      </text>
      <text x="12" y="65">
        点击
      </text>
      <text x="288" y="65" textAnchor="end">
        1,200 ms
      </text>
    </svg>
  );
}

function Reading({ point, label }: { point: Observation; label: string }) {
  const config = labs[point.lab];
  return (
    <figure className={styles.frame}>
      <figcaption>
        <span>
          {label} · {config.format(point.value)}
        </span>
        <strong>
          {config.metric} {point.display}
        </strong>
      </figcaption>
      <Plot point={point} />
      <div className={styles.detail}>{point.detail}</div>
    </figure>
  );
}

function Trial({ lab, lessonId, compose }: { lab: Lab; lessonId: string; compose: Props["compose"] }) {
  const id = useId();
  const config = labs[lab];
  const [value, setValue] = useState<number>(config.initial);
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const before = observe(lab, config.base);
  const after = prediction && observe(lab, value);
  return (
    <>
      <div>
        <h3>{config.title}</h3>
        <p>{config.setup}</p>
      </div>
      <div>
        <label className={styles.control} htmlFor={id}>
          {config.control}
          <strong>{config.format(value)}</strong>
        </label>
        <input
          id={id}
          type="range"
          min={config.min}
          max={config.max}
          step={config.step}
          value={value}
          aria-valuetext={config.format(value)}
          onChange={(event) => {
            setPrediction(null);
            setValue(event.currentTarget.valueAsNumber);
          }}
        />
        <div className={styles.ends}>
          <span>{config.format(config.min)}</span>
          <span>{config.format(config.max)}</span>
        </div>
      </div>
      <fieldset className={styles.predict}>
        <legend>
          与基准（{config.format(config.base)}）相比，{config.metric}会怎样？
        </legend>
        <div className={styles.choices}>
          {(["减少", "不变", "增加"] as const).map((choice) => (
            <button
              type="button"
              key={choice}
              aria-pressed={prediction === choice}
              disabled={!!prediction && prediction !== choice}
              onClick={() => setPrediction(choice)}
            >
              {choice}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <div className={styles.legend}>
          <span>本地教学示意</span>
          {lab === "fit" && <span>● 训练点　◇ 留出点　━ 预测值</span>}
          {lab === "feedback" && <span>● 再次点击　○ 无需再点</span>}
          {lab === "fitts" && <span>图中距离与宽度均以 px 为单位</span>}
        </div>
        <div className={styles.charts}>
          <Reading point={before} label="基准" />
          {after && <Reading point={after} label="本次" />}
        </div>
      </div>
      <div role="status" className={styles.result}>
        {after ? (
          <>
            <strong>
              预测{prediction}，实际{direction(before, after)}
            </strong>
            <p>
              {config.metric}从 {before.display} 变为 {after.display}。{after.detail}。
            </p>
            <p>{after.explain}</p>
          </>
        ) : (
          "选一个预测，立即对照两组结果。"
        )}
      </div>
      {after && prediction && (
        <div className={styles.actions}>
          <button type="button" onClick={() => setPrediction(null)}>
            再预测一次
          </button>
          <button
            type="button"
            className="dl-button" data-variant="default"
            onClick={() => compose(explainInput(lessonId, after, prediction))}
          >
            带上结果，请导师解释
          </button>
        </div>
      )}
    </>
  );
}

function LabPicker({ initial, lesson, compose }: Pick<Props, "lesson" | "compose"> & { initial: Lab }) {
  const [lab, choose] = useState(initial);
  return (
    <div className={styles.lab}>
      <div className={styles.choices} role="group" aria-label="选择实验">
        {(Object.keys(labs) as Lab[]).map((key) => (
          <button type="button" key={key} aria-pressed={key === lab} onClick={() => choose(key)}>
            {labs[key].name}
          </button>
        ))}
      </div>
      <Trial key={lab} lab={lab} lessonId={lesson.id} compose={compose} />
    </div>
  );
}

export default function Experiments({ lesson, topic, compose }: Props) {
  const initial = selectLab(lesson, topic);
  return <LabPicker key={lesson.id + initial} initial={initial} lesson={lesson} compose={compose} />;
}
