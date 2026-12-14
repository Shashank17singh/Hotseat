"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { cameraCue, PresenceTally, SustainedActivity } from "@/lib/presence";
import type { PracticeActivity } from "@/lib/types";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.0/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const SAMPLE_MS = 500;

// Runs in the browser only. Frames are read from the video element and are never uploaded.
export function usePresence(
  enabled: boolean,
  video: React.RefObject<HTMLVideoElement | null>,
  observeActivity: boolean,
  onActivity: (cue: keyof PracticeActivity) => void,
) {
  const landmarker = useRef<FaceLandmarker | null>(null);
  const tally = useRef(new PresenceTally());
  const sampling = useRef(false);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    (async () => {
      try {
        const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const vision = await FilesetResolver.forVisionTasks(WASM_URL);
        const instance = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL },
          runningMode: "VIDEO",
          numFaces: 2,
        });
        if (disposed) instance.close();
        else {
          landmarker.current = instance;
          setStatus("ready");
        }
      } catch {
        if (!disposed) setStatus("unavailable");
      }
    })();
    return () => {
      disposed = true;
      landmarker.current?.close();
      landmarker.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const activity = new SustainedActivity();
    let cameraChecked = false;
    let lastTime = -1;
    const reset = () => activity.add(undefined, performance.now());
    const timer = window.setInterval(() => {
      const element = video.current;
      if ((!observeActivity && !sampling.current) || !landmarker.current || !element
        || document.hidden || element.hidden || element.readyState < 2) {
        reset();
        return;
      }
      if (element.currentTime === lastTime) return;
      lastTime = element.currentTime;
      try {
        const now = performance.now();
        const { faceLandmarks } = landmarker.current.detectForVideo(element, now);
        if (sampling.current) tally.current.add(faceLandmarks[0]);
        if (!observeActivity) return;
        if (!cameraChecked) {
          cameraChecked = true;
          onActivity("cameraChecked");
        }
        const cue = activity.add(cameraCue(faceLandmarks), now);
        if (cue) onActivity(cue);
      } catch {
        setStatus("unavailable");
        window.clearInterval(timer);
      }
    }, SAMPLE_MS);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [enabled, observeActivity, onActivity, video]);

  const begin = useCallback(() => {
    tally.current.reset();
    sampling.current = true;
  }, []);

  const end = useCallback(() => {
    sampling.current = false;
    return tally.current.ratio();
  }, []);

  return { begin, end, status };
}
