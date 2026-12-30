import { useState, useCallback, useEffect } from "react";
import { toast } from "sonner";

export interface AudioRecorderMessages {
  /** Toast shown when the user denied microphone permission. */
  micDenied?: string;
}

interface RecordingAttempt {
  generation: number;
  chunks: Blob[];
  recorder: MediaRecorder | null;
  stream: MediaStream | null;
  timeout: ReturnType<typeof setTimeout> | null;
  settled: boolean;
  resolve: (blob: Blob) => void;
  reject: (error: unknown) => void;
}

interface AudioRecordingControllerDependencies {
  getUserMedia: () => Promise<MediaStream>;
  createMediaRecorder: (stream: MediaStream) => MediaRecorder;
  setTimeout: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (timeout: ReturnType<typeof setTimeout>) => void;
  onRecordingChange: (isRecording: boolean) => void;
  onError: (error: unknown) => void;
}

export interface AudioRecordingController {
  startRecording: (duration: number) => Promise<Blob>;
  stopRecording: () => void;
  dispose: () => void;
}

function recordingCancelledError() {
  return new DOMException("Recording attempt cancelled", "AbortError");
}

/**
 * Owns one active microphone attempt at a time. Keeping the generation check
 * here (rather than only in the React consumer) lets us reject a stale
 * getUserMedia result before it can start a MediaRecorder.
 */
export function createAudioRecordingController(
  dependencies: AudioRecordingControllerDependencies,
): AudioRecordingController {
  let generation = 0;
  let activeAttempt: RecordingAttempt | null = null;

  const clearAttemptTimeout = (attempt: RecordingAttempt) => {
    if (attempt.timeout) {
      dependencies.clearTimeout(attempt.timeout);
      attempt.timeout = null;
    }
  };

  const stopStream = (stream: MediaStream | null) => {
    stream?.getTracks().forEach((track) => track.stop());
  };

  const isCurrent = (attempt: RecordingAttempt) => (
    activeAttempt === attempt
    && generation === attempt.generation
    && !attempt.settled
  );

  const settleAttempt = (
    attempt: RecordingAttempt,
    outcome: { blob: Blob } | { error: unknown },
  ) => {
    if (attempt.settled) return;

    const wasCurrent = isCurrent(attempt);
    attempt.settled = true;
    clearAttemptTimeout(attempt);
    stopStream(attempt.stream);

    if (wasCurrent) {
      activeAttempt = null;
      dependencies.onRecordingChange(false);
    }

    if ("blob" in outcome) {
      attempt.resolve(outcome.blob);
    } else {
      attempt.reject(outcome.error);
    }
  };

  const cancelRecording = (notifyRecordingChange: boolean) => {
    generation += 1;
    const attempt = activeAttempt;
    activeAttempt = null;
    if (!attempt || attempt.settled) return;

    attempt.settled = true;
    clearAttemptTimeout(attempt);
    if (attempt.recorder?.state === "recording") {
      attempt.recorder.stop();
    }
    stopStream(attempt.stream);
    if (notifyRecordingChange) {
      dependencies.onRecordingChange(false);
    }
    attempt.reject(recordingCancelledError());
  };

  const stopRecording = () => cancelRecording(true);
  const dispose = () => cancelRecording(false);

  const startRecording = (duration: number): Promise<Blob> => {
    stopRecording();
    const attemptGeneration = ++generation;

    return new Promise<Blob>((resolve, reject) => {
      const attempt: RecordingAttempt = {
        generation: attemptGeneration,
        chunks: [],
        recorder: null,
        stream: null,
        timeout: null,
        settled: false,
        resolve,
        reject,
      };
      activeAttempt = attempt;

      let permissionRequest: Promise<MediaStream>;
      try {
        permissionRequest = dependencies.getUserMedia();
      } catch (error) {
        dependencies.onError(error);
        settleAttempt(attempt, { error });
        return;
      }

      void permissionRequest
        .then((stream) => {
          if (!isCurrent(attempt)) {
            stopStream(stream);
            return;
          }

          attempt.stream = stream;
          const recorder = dependencies.createMediaRecorder(stream);
          attempt.recorder = recorder;

          recorder.ondataavailable = (event) => {
            if (isCurrent(attempt)) {
              attempt.chunks.push(event.data);
            }
          };
          recorder.onstop = () => {
            if (!isCurrent(attempt)) return;
            settleAttempt(attempt, {
              blob: new Blob(attempt.chunks, { type: "audio/webm" }),
            });
          };
          recorder.onerror = (event) => {
            if (!isCurrent(attempt)) return;
            const error = (event as Event & { error?: unknown }).error ?? event;
            dependencies.onError(error);
            settleAttempt(attempt, { error });
          };

          recorder.start();
          dependencies.onRecordingChange(true);
          attempt.timeout = dependencies.setTimeout(() => {
            if (isCurrent(attempt) && recorder.state === "recording") {
              recorder.stop();
            }
          }, Math.max(2000, duration));
        })
        .catch((error) => {
          if (!isCurrent(attempt)) return;
          dependencies.onError(error);
          settleAttempt(attempt, { error });
        });
    });
  };

  return { startRecording, stopRecording, dispose };
}

export function useAudioRecorder(messages?: AudioRecorderMessages) {
  const [isRecording, setIsRecording] = useState(false);
  const [controller] = useState(() => (
    createAudioRecordingController({
      getUserMedia: () => navigator.mediaDevices.getUserMedia({ audio: true }),
      createMediaRecorder: (stream) => new MediaRecorder(stream),
      setTimeout: (callback, delay) => setTimeout(callback, delay),
      clearTimeout: (timeout) => clearTimeout(timeout),
      onRecordingChange: setIsRecording,
      onError: () => {},
    })
  ));

  const startRecording = useCallback(
    async (duration: number) => {
      try {
        return await controller.startRecording(duration);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          console.error(error);
          toast.error(messages?.micDenied ?? "Microphone access denied.");
        }
        throw error;
      }
    },
    [controller, messages],
  );
  const stopRecording = useCallback(
    () => controller.stopRecording(),
    [controller],
  );

  // Self-protection: if a consumer unmounts while recording is active (e.g.
  // navigates away mid-shadowing), tear down the MediaRecorder, the pending
  // timeout, and — via recorder.onstop — the microphone stream. Without this,
  // the browser mic indicator stays lit for at least `max(2000, duration)` ms
  // after the component is gone, because onstop only fires when the timeout
  // eventually calls recorder.stop().
  useEffect(() => {
    return () => {
      controller.dispose();
    };
  }, [controller]);

  return { startRecording, stopRecording, isRecording };
}
