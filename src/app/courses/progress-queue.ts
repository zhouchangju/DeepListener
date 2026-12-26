import type { Progress } from "@deeplistener/course-kit";

export type SaveStatus = "saved" | "saving" | "offline" | "conflict";
export type Snapshots = Record<string, Progress>;

// One writer per lesson. A later edit keeps its values but takes the version
// returned for the preceding save. Conflicting tabs never overwrite each other.
export function createProgressQueue(byId: Snapshots, notify: (status: SaveStatus) => void) {
  const dirty = new Set<string>();
  const pending = new Map<string, Promise<void>>();
  const failures = new Map<string, SaveStatus>();
  function status() {
    notify(
      [...failures.values()].includes("conflict")
        ? "conflict"
        : failures.size
          ? "offline"
          : dirty.size || pending.size
            ? "saving"
            : "saved",
    );
  }
  async function send(id: string) {
    while (dirty.delete(id)) {
      const snapshot = byId[id];
      try {
        const body = JSON.stringify({ id, progress: snapshot });
        const res = await fetch("/api/courses/progress", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive: new TextEncoder().encode(body).length < 60_000,
        });
        if (!res.ok) {
          failures.set(id, res.status === 409 ? "conflict" : "offline");
          dirty.add(id);
          return;
        }
        const saved: Progress = await res.json();
        byId[id] = { ...byId[id], updated: saved.updated };
        failures.delete(id);
      } catch {
        dirty.add(id);
        failures.set(id, "offline");
        return;
      }
    }
  }
  function flush() {
    for (const id of dirty) {
      if (pending.has(id) || failures.get(id) === "conflict") continue;
      pending.set(
        id,
        send(id).finally(() => {
          pending.delete(id);
          status();
          if (dirty.has(id) && !failures.has(id)) flush();
        }),
      );
    }
    status();
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  function change(id: string, patch: Partial<Progress>) {
    byId[id] = { ...byId[id], ...patch };
    dirty.add(id);
    status();
    clearTimeout(timer);
    timer = setTimeout(flush, 280);
    return byId[id];
  }
  function stop() {
    clearTimeout(timer);
    flush();
  }
  return { change, flush, stop, byId, unsaved: () => !!(pending.size || dirty.size) };
}
