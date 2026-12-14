"use client";

import { useCallback, useEffect, useRef } from "react";

export const LEVEL_INTERVAL_MS = 100;

export type Recording = {
  audio: Blob;
  clip: Blob | null;
  seconds: number;
  levels: number[];
};

function pickType(candidates: string[]) {
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function record(stream: MediaStream, options: MediaRecorderOptions) {
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, options);
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const stopped = new Promise<Blob | null>((resolve) => {
    recorder.onerror = () => resolve(null);
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
  });
  recorder.start(1000);
  function finish() {
    if (recorder.state !== "inactive") recorder.stop();
    return stopped;
  }
  return { finish };
}

// Two recorders run together: small audio for transcription, and a fuller clip that never leaves the device.
export function useRecorder() {
  const active = useRef<{
    audio: ReturnType<typeof record>;
    clip: ReturnType<typeof record> | null;
    startedAt: number;
    levels: number[];
  } | null>(null);

  const start = useCallback((stream: MediaStream, keepVideo: boolean) => {
    if (active.current || typeof MediaRecorder === "undefined") throw new Error("Cannot start recording");
    const tracks = stream.getAudioTracks().filter((track) => track.readyState === "live" && track.enabled);
    if (!tracks.length) throw new Error("No active microphone");
    const audioStream = new MediaStream(tracks);
    const audio = record(audioStream, {
      mimeType: pickType(["audio/webm;codecs=opus", "audio/mp4", "audio/webm"]),
      audioBitsPerSecond: 24_000,
    });
    const hasVideo = keepVideo && stream.getVideoTracks().some((t) => t.enabled);
    let clip = null;
    if (hasVideo) {
      try {
        clip = record(stream, {
          mimeType: pickType(["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/mp4"]),
          videoBitsPerSecond: 500_000,
          audioBitsPerSecond: 32_000,
        });
      } catch {
        // Some browsers can record audio but cannot start a second video encoder.
      }
    }
    active.current = { audio, clip, startedAt: performance.now(), levels: [] };
    return hasVideo && !clip;
  }, []);

  const pushLevel = useCallback((level: number) => {
    active.current?.levels.push(level);
  }, []);

  const stop = useCallback(async (): Promise<Recording | null> => {
    const session = active.current;
    if (!session) return null;
    active.current = null;
    const seconds = (performance.now() - session.startedAt) / 1000;
    const [audio, clip] = await Promise.all([session.audio.finish(), session.clip?.finish() ?? null]);
    if (!audio?.size) return null;
    return {
      audio,
      clip: clip?.size ? clip : audio,
      seconds,
      levels: session.levels,
    };
  }, []);

  useEffect(() => () => { void stop(); }, [stop]);
  return { start, stop, pushLevel };
}
