import test from "node:test";
import assert from "node:assert/strict";

import { createAudioRecordingController } from "./useAudioRecorder";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function fakeStream() {
  let stopCount = 0;
  const stream = {
    getTracks: () => [{ stop: () => { stopCount += 1; } }],
  } as unknown as MediaStream;
  return { stream, get stopCount() { return stopCount; } };
}

class FakeMediaRecorder {
  state: RecordingState = "inactive";
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onstop: (() => void) | null = null;

  start() {
    this.state = "recording";
  }

  stop() {
    if (this.state !== "recording") return;
    this.state = "inactive";
    this.onstop?.();
  }

  emitData(blob: Blob) {
    this.ondataavailable?.({ data: blob } as BlobEvent);
  }

  emitError(error: unknown) {
    this.state = "inactive";
    this.onerror?.({ error } as Event & { error: unknown });
  }
}

function createHarness(
  permissionRequests: Deferred<MediaStream>[],
  getUserMediaOverride?: () => Promise<MediaStream>,
) {
  const recorders: FakeMediaRecorder[] = [];
  const recordingChanges: boolean[] = [];
  const errors: unknown[] = [];
  const timeouts = new Set<ReturnType<typeof setTimeout>>();
  let permissionIndex = 0;

  const controller = createAudioRecordingController({
    getUserMedia: getUserMediaOverride
      ?? (() => permissionRequests[permissionIndex++].promise),
    createMediaRecorder: () => {
      const recorder = new FakeMediaRecorder();
      recorders.push(recorder);
      return recorder as unknown as MediaRecorder;
    },
    setTimeout: (callback, delay) => {
      const timeout = setTimeout(callback, delay);
      timeouts.add(timeout);
      return timeout;
    },
    clearTimeout: (timeout) => {
      clearTimeout(timeout);
      timeouts.delete(timeout);
    },
    onRecordingChange: (recording) => recordingChanges.push(recording),
    onError: (error) => errors.push(error),
  });

  return { controller, recorders, recordingChanges, errors, timeouts };
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}

test("a stopped attempt closes a late permission stream without starting MediaRecorder", async () => {
  const permission = deferred<MediaStream>();
  const lateStream = fakeStream();
  const harness = createHarness([permission]);

  const recording = harness.controller.startRecording(5000);
  const rejected = assert.rejects(recording, { name: "AbortError" });
  harness.controller.stopRecording();
  permission.resolve(lateStream.stream);

  await rejected;
  await flushMicrotasks();
  assert.equal(lateStream.stopCount, 1);
  assert.equal(harness.recorders.length, 0);
  assert.deepEqual(harness.errors, []);
  assert.deepEqual(harness.recordingChanges, [false]);
});

test("disposing invalidates a late permission request without publishing state", async () => {
  const permission = deferred<MediaStream>();
  const lateStream = fakeStream();
  const harness = createHarness([permission]);

  const recording = harness.controller.startRecording(5000);
  const rejected = assert.rejects(recording, { name: "AbortError" });
  harness.controller.dispose();
  permission.resolve(lateStream.stream);

  await rejected;
  await flushMicrotasks();
  assert.equal(lateStream.stopCount, 1);
  assert.equal(harness.recorders.length, 0);
  assert.deepEqual(harness.recordingChanges, []);
});

test("restarting invalidates the old attempt and only the latest recording can complete", async () => {
  const firstPermission = deferred<MediaStream>();
  const secondPermission = deferred<MediaStream>();
  const firstStream = fakeStream();
  const secondStream = fakeStream();
  const harness = createHarness([firstPermission, secondPermission]);

  const firstRecording = harness.controller.startRecording(5000);
  const firstRejected = assert.rejects(firstRecording, { name: "AbortError" });
  const secondRecording = harness.controller.startRecording(5000);

  firstPermission.resolve(firstStream.stream);
  secondPermission.resolve(secondStream.stream);
  await firstRejected;
  await flushMicrotasks();

  assert.equal(firstStream.stopCount, 1);
  assert.equal(harness.recorders.length, 1);
  assert.deepEqual(harness.recordingChanges, [false, true]);

  const latestRecorder = harness.recorders[0];
  latestRecorder.emitData(new Blob(["latest"]));
  latestRecorder.stop();
  const result = await secondRecording;

  assert.equal(await result.text(), "latest");
  assert.equal(secondStream.stopCount, 1);
  assert.deepEqual(harness.recordingChanges, [false, true, false]);
  assert.deepEqual(harness.errors, []);
});

test("restarting an active recorder stops its stream before the replacement starts", async () => {
  const firstPermission = deferred<MediaStream>();
  const secondPermission = deferred<MediaStream>();
  const firstStream = fakeStream();
  const secondStream = fakeStream();
  const harness = createHarness([firstPermission, secondPermission]);

  const firstRecording = harness.controller.startRecording(5000);
  firstPermission.resolve(firstStream.stream);
  await flushMicrotasks();
  assert.equal(harness.recorders[0].state, "recording");

  const firstRejected = assert.rejects(firstRecording, { name: "AbortError" });
  const secondRecording = harness.controller.startRecording(5000);
  await firstRejected;

  assert.equal(harness.recorders[0].state, "inactive");
  assert.equal(firstStream.stopCount, 1);

  secondPermission.resolve(secondStream.stream);
  await flushMicrotasks();
  assert.equal(harness.recorders[1].state, "recording");
  harness.recorders[1].stop();
  await secondRecording;
});

test("a stale rejection does not report an error or change the latest recording state", async () => {
  const firstPermission = deferred<MediaStream>();
  const secondPermission = deferred<MediaStream>();
  const secondStream = fakeStream();
  const harness = createHarness([firstPermission, secondPermission]);

  const firstRecording = harness.controller.startRecording(5000);
  const firstRejected = assert.rejects(firstRecording, { name: "AbortError" });
  const secondRecording = harness.controller.startRecording(5000);
  secondPermission.resolve(secondStream.stream);
  await flushMicrotasks();

  firstPermission.reject(new Error("late permission failure"));
  await firstRejected;
  await flushMicrotasks();
  assert.deepEqual(harness.errors, []);
  assert.deepEqual(harness.recordingChanges, [false, true]);

  harness.recorders[0].stop();
  await secondRecording;
});

test("an active permission failure preserves the visible error and rejection behavior", async () => {
  const permission = deferred<MediaStream>();
  const harness = createHarness([permission]);
  const failure = new Error("permission denied");

  const recording = harness.controller.startRecording(5000);
  permission.reject(failure);

  await assert.rejects(recording, failure);
  assert.deepEqual(harness.errors, [failure]);
  assert.deepEqual(harness.recordingChanges, [false]);
  assert.equal(harness.recorders.length, 0);
});

test("an active MediaRecorder error rejects and releases recording resources", async () => {
  const permission = deferred<MediaStream>();
  const activeStream = fakeStream();
  const harness = createHarness([permission]);
  const failure = new DOMException("recorder failed", "UnknownError");

  const recording = harness.controller.startRecording(5000);
  permission.resolve(activeStream.stream);
  await flushMicrotasks();

  assert.equal(harness.timeouts.size, 1);
  harness.recorders[0].emitError(failure);

  await assert.rejects(recording, failure);
  assert.deepEqual(harness.errors, [failure]);
  assert.deepEqual(harness.recordingChanges, [true, false]);
  assert.equal(harness.timeouts.size, 0);
  assert.equal(activeStream.stopCount, 1);
});

test("a stale MediaRecorder error cannot reject or change the latest attempt", async () => {
  const firstPermission = deferred<MediaStream>();
  const secondPermission = deferred<MediaStream>();
  const firstStream = fakeStream();
  const secondStream = fakeStream();
  const harness = createHarness([firstPermission, secondPermission]);

  const firstRecording = harness.controller.startRecording(5000);
  firstPermission.resolve(firstStream.stream);
  await flushMicrotasks();

  const firstRejected = assert.rejects(firstRecording, { name: "AbortError" });
  const secondRecording = harness.controller.startRecording(5000);
  secondPermission.resolve(secondStream.stream);
  await firstRejected;
  await flushMicrotasks();

  harness.recorders[0].emitError(new Error("stale recorder failure"));
  assert.deepEqual(harness.errors, []);
  assert.deepEqual(harness.recordingChanges, [true, false, true]);
  assert.equal(harness.timeouts.size, 1);

  harness.recorders[1].stop();
  await secondRecording;
  assert.equal(secondStream.stopCount, 1);
});

test("a synchronous getUserMedia throw reports and fully settles the attempt", async () => {
  const failure = new Error("media devices unavailable");
  const harness = createHarness([], () => {
    throw failure;
  });

  await assert.rejects(harness.controller.startRecording(5000), failure);

  assert.deepEqual(harness.errors, [failure]);
  assert.deepEqual(harness.recordingChanges, [false]);
  assert.equal(harness.recorders.length, 0);
  assert.equal(harness.timeouts.size, 0);

  harness.controller.stopRecording();
  assert.deepEqual(harness.recordingChanges, [false]);
});
