import { combine, emptyBook, hasData, forExchange, type Book } from "@deeplistener/course-kit/plan";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { emptyProgress, type Progress } from "@deeplistener/course-kit";
import {
  active,
  checkpoint,
  forks,
  merge,
  parsePrivateFile,
  transfer,
  type History,
  type PocketLesson,
} from "@deeplistener/course-kit/transfer";
export const android = Capacitor.getPlatform() === "android";
interface PocketBridge {
  list(): Promise<{ values: Record<string, string> }>;
  commit(args: { values: Record<string, string> }): Promise<void>;
  openFile(): Promise<{ text: string }>;
  saveFile(args: { name: string; text: string }): Promise<void>;
}
export const bridge = registerPlugin<PocketBridge>("Pocket");
const webDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("deeplistener-pocket", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("items");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
type Data = {
  plan?: Book;
  byId: Record<string, Progress>;
  histories: Record<string, History>;
  last?: string;
};
export type Library = { lessons: Record<string, PocketLesson>; data: Data };
export async function restore(): Promise<Library> {
  let values: Record<string, string> = {};
  if (android) values = (await bridge.list()).values;
  else {
    const db = await webDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("items", "readonly"),
          cur = tx.objectStore("items").openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (c) {
            values[String(c.key)] = c.value;
            c.continue();
          }
        };
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
  const lessons: Library["lessons"] = {};
  for (const [key, value] of Object.entries(values))
    if (key.startsWith("lesson:")) lessons[key.slice(7)] = JSON.parse(value);
  return { lessons, data: values.state ? JSON.parse(values.state) : { histories: {}, byId: {} } };
}
async function write(values: Record<string, string>) {
  if (android) {
    await bridge.commit({ values });
    return;
  }
  const db = await webDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      for (const [key, value] of Object.entries(values)) tx.objectStore("items").put(value, key);
    });
  } finally {
    db.close();
  }
}
let tail = Promise.resolve();
export function persist(data: Data, lessons: PocketLesson[] = []) {
  const payload: Record<string, string> = { state: JSON.stringify(data) };
  for (const l of lessons) payload["lesson:" + l.content.id] = JSON.stringify(l);
  const task = tail.then(() => write(payload));
  tail = task.catch(() => {});
  return task;
}

function checkpointAll(data: Data) {
  const histories = { ...data.histories };
  for (const [id, progress] of Object.entries(data.byId)) {
    const h = checkpoint(id, progress, "mobile", histories[id]);
    if (h) histories[id] = h;
  }
  return histories;
}
export async function importFile(lib: Library, text: string) {
  const file = parsePrivateFile(text);
  if (file.kind === "deeplistener.lessons") {
    const lessons = { ...lib.lessons };
    for (const row of file.lessons) lessons[row.content.id] = row;
    await persist(lib.data, file.lessons);
    return {
      library: { lessons, data: lib.data },
      message: "已保存 " + file.lessons.length + " 讲，原练习记录未改动。",
    };
  }
  const histories = checkpointAll(lib.data),
    byId = { ...lib.data.byId };
  let added = 0,
    count = 0;
  for (const remote of file.histories) {
    const id = remote.lesson,
      local = histories[id],
      result = merge(local, remote);
    if (result.history.head !== local?.head) {
      const p = byId[id] ?? emptyProgress();
      byId[id] = { ...active(result.history), time: p.time, tab: p.tab, paragraph: p.paragraph };
    }
    histories[id] = result.history;
    added += result.added;
    count += forks(result.history).length;
  }
  const previous = lib.data.plan ?? emptyBook();
  const plan = file.version === 2 ? combine(previous, file.plan) : previous;
  const changed = JSON.stringify(plan) !== JSON.stringify(previous);
  const data = { ...lib.data, histories, byId, plan };
  await persist(data);
  return {
    library: { lessons: lib.lessons, data },
    message:
      (changed ? "计划已更新。" : "") + "新增 " + added + " 个版本，保留 " + count + " 份分叉稿。",
  };
}
export async function exportFile(lib: Library, only?: string) {
  const histories = checkpointAll(lib.data);
  const selected = Object.values(histories).filter((h) => !only || h.lesson === only);
  const plan = forExchange(lib.data.plan, only);
  if (!selected.length && !(plan && hasData(plan))) throw Error("没有新的作答、复习或笔记可导出。");
  const data = { ...lib.data, histories };
  const text = JSON.stringify(transfer(selected, plan));
  await persist(data);
  return { library: { ...lib, data }, text };
}
