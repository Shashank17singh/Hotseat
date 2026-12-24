"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch } from "react";
import { errorMessage } from "@/components/Notice";
import { usesBrowserCaptions } from "@/lib/ai-access";
import { transcribeAudio } from "@/lib/api-client";
import { buildMetrics, heardSpeech } from "@/lib/metrics";
import { candidateRequest, currentTurn } from "@/lib/session";
import { wantsToFinish } from "@/lib/conversation";
import type { RoomAction, RoomState } from "@/lib/session";
import { startCaptions } from "@/lib/speech";
import { readPersonalKey, saveClip } from "@/lib/storage";
import type { Settings } from "@/lib/storage";
import { LIMITS } from "@/lib/types";
import type { TranscriptSegment } from "@/lib/types";
import { LEVEL_INTERVAL_MS, useRecorder } from "./useRecorder";
import type { Recording } from "./useRecorder";

type Take = Recording & { live: string; facingRatio?: number };
type Inputs = {
  state: RoomState; dispatch: Dispatch<RoomAction>; stream: MediaStream | null; settings: Settings;
  beginPresence: () => void; endPresence: () => number | undefined;
  setTyping: (value: boolean) => void;
};

export function useVoiceAnswer({ state, dispatch, stream, settings, beginPresence, endPresence, setTyping }: Inputs) {
  const { start, stop, pushLevel } = useRecorder();
  const captionsHandle = useRef<ReturnType<typeof startCaptions> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const paused = useRef(false);
  const samples = useRef({ speech: 0, quiet: 0 });
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [savingRecording, setSavingRecording] = useState(false);
  const [captions, setCaptions] = useState("");
  const [notice, setNotice] = useState("");
  const [take, setTake] = useState<Take | null>(null);
  const [retryText, setRetryText] = useState<string>();
  const [clipFailed, setClipFailed] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [quick, setQuick] = useState(false);
  const pauseSeconds = quick ? 2 : 4;
  const reviewSeconds = quick ? 1 : 3;
  const [countdown, setCountdown] = useState(0);
  const [quiet, setQuiet] = useState(0);
  const turn = currentTurn(state);
  const pending = state.session.conversation?.pending;
  const [personalProvider] = useState(() => readPersonalKey()?.provider);
  const captionsOnly = Boolean(state.session.config.selfReview || pending || usesBrowserCaptions(personalProvider));

  const release = useCallback(() => {
    controller.current?.abort();
    captionsHandle.current?.stop();
    captionsHandle.current = null;
    void stop();
  }, [stop]);
  useEffect(() => release, [release]);

  const startRecording = useCallback(() => {
    if (!stream || document.hidden) return;
    let audioFallback: boolean;
    try {
      audioFallback = start(stream, settings.recordVideo);
    } catch {
      setHandsFree(false);
      setTyping(true);
      setNotice("Recording is unavailable. You can still type your answer.");
      return;
    }
    dispatch({ type: "start_answer" });
    paused.current = false;
    samples.current = { speech: 0, quiet: 0 };
    setQuiet(0);
    setTake(null);
    setCountdown(0);
    setRetryText(undefined);
    setClipFailed(false);
    setCaptions("");
    setNotice(audioFallback ? "Video recording is unavailable. Your replay will use audio." : "");
    try { captionsHandle.current = startCaptions(setCaptions,settings.answerLanguage); } catch { captionsHandle.current = null; }
    if (settings.cameraPresence) beginPresence();
    setRecording(true);
  }, [beginPresence, dispatch, setTyping, settings, start, stream]);

  const review = useCallback(async (result: Take, automatic: boolean, signal: AbortSignal, localOnly = false) => {
    let text = result.live;
    let segments: TranscriptSegment[] | undefined;
    let problem = "";
    setTranscribing(true);
    try {
      if (localOnly) {
        problem = "Recording stopped. Review this take before continuing.";
      } else if (captionsOnly) {
        if (!text) problem = "No live captions available. Listen back and enter your answer below.";
      } else if (result.audio.size > LIMITS.audioBytes) {
        problem = "Recording too large to transcribe. Listen back and enter your answer.";
      } else {
        const transcript = await transcribeAudio(result.audio, signal, settings.answerLanguage);
        text = transcript.text.trim() || text;
        segments = transcript.segments?.filter((segment) => segment.start < result.seconds);
        if (!transcript.text.trim()) problem = "The transcription service returned no speech.";
      }
    } catch (error) {
      problem = errorMessage(error);
    }
    if (signal.aborted) return;
    const tooLong = text.length > LIMITS.answerChars;
    if (tooLong) problem = "Shorten the transcript before sending your answer.";
    setTake(result);
    setTranscribing(false);
    setRetryText(!captionsOnly && problem && !tooLong && result.audio.size <= LIMITS.audioBytes ? text : undefined);
    setNotice(problem ? problem + (result.live && !tooLong ? " Check the live captions before sending." : "") : "");
    setCountdown(automatic && !paused.current && !problem && text && !document.hidden ? reviewSeconds : 0);
    dispatch({
      type: "answer_stopped", text, segments,
      metrics: {
        ...buildMetrics({ text, seconds: result.seconds, mode: "voice", levels: result.levels, levelIntervalMs: LEVEL_INTERVAL_MS }),
        facingRatio: result.facingRatio,
      },
    });
  }, [dispatch, captionsOnly, reviewSeconds,settings.answerLanguage]);

  const stopRecording = useCallback(async (automatic = false, localOnly = false) => {
    const request = new AbortController();
    controller.current = request;
    setRecording(false);
    setTranscribing(true);
    const live = captionsHandle.current?.stop() ?? "";
    captionsHandle.current = null;
    const facingRatio = endPresence();
    const result = await stop();
    if (request.signal.aborted) return;
    if (!result || (!live && heardSpeech(result.levels) === false)) {
      setTranscribing(false);
      setNotice(result ? "We didn't hear anything, so nothing was sent. Check your mic and try again, or type your answer." : "Recording failed. Try again or type your answer.");
      return;
    }
    await review({ ...result, live, facingRatio }, automatic, request.signal, localOnly || paused.current);
  }, [endPresence, review, stop]);

  function recordLevel(level: number) {
    pushLevel(level);
    if (!recording || !handsFree) return;
    const meter = samples.current;
    if (level >= 0.06) meter.speech++;
    meter.quiet = meter.speech >= 5 && level < 0.035 ? meter.quiet + 1 : 0;
    const seconds = Math.floor(meter.quiet * LEVEL_INTERVAL_MS / 1000);
    if (quiet !== seconds) setQuiet(seconds);
    if (meter.quiet * LEVEL_INTERVAL_MS === pauseSeconds * 1000) void stopRecording(true, document.hidden);
  }

  function retryTranscription() {
    if (!take || !controller.current || transcribing) return;
    void review(take, false, controller.current.signal);
  }

  const sendRecording = useCallback(async (discard = false) => {
    setCountdown(0);
    if (state.draft.length > LIMITS.answerChars || savingRecording || transcribing) return;
    if (!state.draft.trim() && !state.draftCode.trim()) {
      dispatch({ type: "submit" });
      return;
    }
    const signingOff = pending?.questionId === "candidate" && wantsToFinish(state.draft);
    if (!discard && !signingOff && settings.recordVideo && take?.clip && turn && !candidateRequest(state)) {
      setSavingRecording(true);
      try {
        await saveClip(state.session.id, turn.id, take.clip);
      } catch {
        setClipFailed(true);
        return;
      } finally {
        setSavingRecording(false);
      }
    }
    setTake(null);
    setRetryText(undefined);
    setClipFailed(false);
    setCaptions("");
    setNotice("");
    dispatch({ type: "submit" });
  }, [dispatch, pending, savingRecording, settings.recordVideo, state, take, transcribing, turn]);

  const pause = useCallback(() => {
    paused.current = true;
    setHandsFree(false);
    setCountdown(0);
    if (recording) void stopRecording(false, true);
  }, [recording, stopRecording]);

  useEffect(() => {
    if (!handsFree) return;
    const onVisibilityChange = () => { if (document.hidden) pause(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [handsFree, pause]);

  useEffect(() => {
    if (!handsFree || countdown < 1 || state.phase !== "reviewing") return;
    const id = window.setTimeout(() => {
      if (document.hidden || paused.current) setCountdown(0);
      else if (countdown === 1) void sendRecording();
      else setCountdown(countdown - 1);
    }, 1000);
    return () => clearTimeout(id);
  }, [countdown, handsFree, sendRecording, state.phase]);

  function discardTake() {
    release();
    setTake(null);
    setCaptions("");
    setRecording(false);
    setTranscribing(false);
    setCountdown(0);
    setNotice("");
  }

  return {
    startRecording, stopRecording, recordLevel, sendRecording, discardTake, retryTranscription, setNotice, notice,
    recording, transcribing, savingRecording, captions, clipFailed, handsFree, quiet, countdown,
    quick, setQuick, pauseSeconds,
    canRetry: retryText !== undefined && retryText === state.draft && !transcribing,
    preview: take && (settings.recordVideo ? take.clip : take.audio),
    pause,
    hold: () => setCountdown(0),
    toggleHandsFree: () => { setCountdown(0); setHandsFree(!handsFree); },
  };
}
