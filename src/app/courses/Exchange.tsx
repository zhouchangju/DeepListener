"use client";
import { Button } from "@/components/ui/button";
import { useRef, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { maxTransferBytes, type History } from "@deeplistener/course-kit/transfer";
import Forks from "@deeplistener/course-kit/forks";
import styles from "./exchange.module.css";

export default function Exchange({ locked, id }: { locked: boolean; id?: string }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [updated, setUpdated] = useState(false);
  const [histories, setHistories] = useState<History[]>([]);
  function close() {
    if (updated) location.reload();
    else modal.current?.close();
  }
  async function run(file?: File) {
    if (busy || locked) return;
    setBusy(true);
    setMessage("");
    try {
      if (file && file.size > maxTransferBytes) throw Error("文件过大，请分课节导出。");
      const url =
        "/api/courses/exchange?action=" + (file ? "import" : "export" + (id ? "&id=" + id : ""));
      const res = await fetch(url, { method: "POST", body: file, cache: "no-store" });
      if (!res.ok) throw Error("未能交换。请确认选择了学习记录文件，课包请在手机中导入。");
      const { file: bundle, added, planChanged } = await res.json();
      if (!bundle) {
        setMessage("还没有需要传送的作答、复习或笔记。");
        return;
      }
      setHistories(bundle.histories);
      if (file) {
        if (added || planChanged) setUpdated(true);
        setMessage(
          added
            ? "已合入 " + added + " 个新版本。关闭后恢复最新记录。"
            : planChanged
              ? "目标与学习记录已更新。"
              : "已全部导入过，无重复新增。",
        );
      } else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
          new Blob([JSON.stringify(bundle)], { type: "application/json" }),
        );
        link.download = "DeepListener-" + (id || "all") + "-attempts.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        setMessage(
          (bundle.plan?.goals.length ? "已导出目标和 " : "已导出 ") +
            bundle.histories.length +
            " 讲的记录。请私下传到手机。",
        );
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "操作未完成");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button variant="outline" onClick={() => modal.current?.showModal()}>
        <ArrowLeftRight size={16} />
        手机互传
      </Button>
      <dialog
        className={`dl-dialog ${styles.modal}`}
        aria-labelledby="exchange-title"
        ref={modal}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
      >
        <h2 id="exchange-title">手机互传</h2>
        <p>
          目录页导出全部目标和记录，课节页只导出本课记录。先在手机导入课程包。学习后把记录 JSON
          传回另一端。导入不会覆盖双方各自改过的稿件。
        </p>
        {locked && <p>请先等本机进度保存成功。</p>}
        <Button loading={busy} disabled={locked} onClick={() => void run()}>
          导出{id ? "本课" : "全部"}学习记录
        </Button>
        <label>
          导入手机记录
          <input
            type="file"
            accept=".json,application/json"
            disabled={locked || busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void run(f);
            }}
          />
        </label>
        <p role="status">{busy ? "正在处理…" : message}</p>
        <Forks histories={histories} />
        <Button variant="outline" disabled={busy} onClick={close}>
          {updated ? "关闭并刷新" : "关闭"}
        </Button>
      </dialog>
    </>
  );
}
