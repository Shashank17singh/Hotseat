"use client";

import { useEffect, useRef, useState } from "react";
import { prepareVoice, watchVoice } from "@/lib/india-voice";
import { speak } from "@/lib/speech";
import { readSettings } from "@/lib/storage";

export function VoiceSample({ settings = false }: { settings?: boolean }) {
  const sample = useRef<ReturnType<typeof speak> | null>(null);
  const [status, setStatus] = useState<"idle" | "playing" | "failed">("idle");
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const unsubscribe = watchVoice(setProgress);
    return () => {
      unsubscribe();
      sample.current?.cancel();
      sample.current = null;
    };
  }, []);

  function toggle() {
    if (sample.current) {
      sample.current.cancel();
      sample.current = null;
      setStatus("idle");
      return;
    }
    const { voiceURI, speechRate } = readSettings();
    void prepareVoice(true);
    const playback = speak(settings ? "Tell me about a project you are proud of." : "This is how your interviewer will sound.",
      { voiceURI, rate: speechRate });
    sample.current = playback;
    setStatus("playing");
    void playback.finished.then((played) => {
      if (sample.current !== playback) return;
      sample.current = null;
      setStatus(played ? "idle" : "failed");
    });
  }

  return <>
    <button type="button" className="btn" onClick={toggle}>
      {status === "playing" ? "Stop playback" : settings ? "Play a sample" : "Test speaker"}
    </button>
    {status === "playing" && progress >= 0 && progress < 100 &&
      <span className="field__help" role="status">Preparing English (India) · {progress}%</span>}
    {status === "failed" ? <span className="field__help" role="alert">Playback failed. Check your speaker and try again.</span>
      : progress < 0 && <span className="field__help" role="status">Built-in voice unavailable. Using browser speech if available.</span>}
  </>;
}
