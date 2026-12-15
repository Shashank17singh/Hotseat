"use client";

import { Bookmark } from "@/components/Bookmark";
import { reviewId } from "@/lib/review";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useVoiceAnswer } from "@/hooks/useVoiceAnswer";
import { AskMaya, Brief, Icon, MayaReply, RecordingPreview } from "./RoomElements";
import { Interviewer } from "./Interviewer";
import { mediaMessage, useLevel, useMedia } from "@/hooks/useMedia";
import { usePresence } from "@/hooks/usePresence";
import { errorMessage } from "@/components/Notice";
import { nextTurn } from "@/lib/api-client";
import { difficultyOf, estimatedMinutes } from "@/lib/catalog";
import { closingSuggestions, QUESTION_LIMIT } from "@/lib/conversation";
import { defenceReply } from "@/lib/defence";
import { RoundTimer } from "@/components/RoundOptions";
import { LabEditor } from "@/components/LabEditor";
import { taskForQuestion } from "@/lib/lab";
import { guidedReply } from "@/lib/practice";
import { buildMetrics } from "@/lib/metrics";
import { CAMERA_CUE_LABELS } from "@/lib/presence";
import { buildTurnRequest, currentQuestion, currentTurn, initialState, reduce } from "@/lib/session";
import type { Phase } from "@/lib/session";
import { clearPrimed, enableVoiceAudio, prepareVoice, primeGreeting, skipVoiceDownload, watchVoice } from "@/lib/india-voice";
import { speak, splitSentences } from "@/lib/speech";
import { readSettings, SessionConflict, sessionWriter, writeSettings } from "@/lib/storage";
import { deviceModeOf, LIMITS } from "@/lib/types";
import type { PracticeActivity, Session } from "@/lib/types";

const STATE_LABEL: Record<Phase, string> = {
  ready: "Ready when you are",
  asking: "Interviewer speaking",
  answering: "Your turn",
  reviewing: "Check your answer",
  thinking: "Interviewer thinking",
  finished: "Interview finished",
};

function clock(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

export function Room({ session }: { session: Session }) {
  const router = useRouter();
  const [state, dispatch] = useReducer(reduce, session, initialState);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  const [settings] = useState(readSettings);
  const deviceMode = deviceModeOf(session);
  const audioOnly = deviceMode === "microphone";
  const typedOnly = deviceMode === "typed";
  const media = useMedia(audioOnly);
  const video = useRef<HTMLVideoElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const replayHandle = useRef<ReturnType<typeof speak> | null>(null);
  const closing = useRef<ReturnType<typeof speak> | null>(null);
  const autoTurn = useRef<string | undefined>(undefined);
  const [persist] = useState(() => sessionWriter(session));
  const [conflict, setConflict] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [saveAttempt, setSaveAttempt] = useState(0);
  const [typingRequested, setTyping] = useState(() => Boolean(state.draft));
  const typing = typedOnly || typingRequested;
  const [restoredTurn] = useState(() => state.draft || state.draftCode ? session.answerDraft?.turnId : undefined);
  const [seconds, setSeconds] = useState(0);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [full, setFull] = useState(() => Boolean(session.conversation) || (!session.turns.length && !session.config.placement && !session.defence && session.config.questionCount >= 10));
  const [showSubtitles, setShowSubtitles] = useState(settings.showSubtitles);
  const [subtitle, setSubtitle] = useState({ spoken: "", sentence: "" });
  const [replaying, setReplaying] = useState(false);
  const [clarifying, setClarifying] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const preparingVoice = settings.speakQuestions && voiceProgress >= 0 && voiceProgress < 100;
  useEffect(() => {
    if (!settings.speakQuestions) return;
    const unsubscribe = watchVoice(setVoiceProgress);
    let live = true;
    void prepareVoice(true).then((ready) => {
      if (ready && live && !session.turns.length && !session.conversation && stateRef.current.phase === "ready") {
        primeGreeting(splitSentences(session.plan.greeting)[0] ?? "", settings.speechRate);
      }
    });
    return () => { live = false; unsubscribe(); clearPrimed(); };
  }, [settings.speakQuestions, settings.speechRate, session]);

  useEffect(() => {
    if (!settings.speakQuestions || voiceProgress !== 100) return;
    const index = state.phase === "ready" ? state.questionIndex : state.questionIndex + 1;
    if (state.phase !== "ready" && state.phase !== "answering") return;
    const prompt = session.plan.questions[index]?.question;
    if (prompt) primeGreeting(splitSentences(prompt)[0], settings.speechRate);
  }, [state.phase, state.questionIndex, session, voiceProgress, settings]);

  const [speechFailure, setSpeechFailure] = useState<string>();
  const [activityMessage, setActivityMessage] = useState("");

  const { phase, error, spoken } = state;
  const trackActivity = Boolean(state.session.practiceActivity);
  const activityActive = trackActivity && phase !== "ready" && phase !== "finished";
  const onActivity = useCallback((cue: keyof PracticeActivity) => {
    dispatch({ type: "practice_activity", cue });
    if (cue !== "cameraChecked") {
      setActivityMessage(cue === "tabHidden" ? "Interview tab left" : CAMERA_CUE_LABELS[cue]);
    }
  }, []);
  const hasCamera = media.cameraOn && Boolean(media.stream?.getVideoTracks().length);
  const { begin: beginPresence, end: endPresence, status: presenceStatus } =
    usePresence(deviceMode === "camera" && (settings.cameraPresence || trackActivity), video, activityActive, onActivity);
  const question = currentQuestion(state);
  const turn = currentTurn(state);
  const conversation = state.session.conversation;
  const extra = conversation?.pending;
  const introducing = extra?.questionId === "intro";
  const candidate = extra?.questionId === "candidate";
  const wrapped = candidate && conversation!.questions.length >= QUESTION_LIMIT;
  const targetSec = introducing ? 60 : difficultyOf(state.session.config.difficulty).targetSec;
  const sendLabel = introducing ? "Send introduction" : candidate ? "Ask question" : "Send answer";
  const answerLabel = introducing ? "Your introduction" : candidate ? "Your question" : "Your answer";
  const minutes = estimatedMinutes(session.plan.questions.length, session.config.difficulty, full);
  const { start: startMedia, stop: stopMedia, stream } = media;
  const voice = useVoiceAnswer({ state, dispatch, stream, settings, beginPresence, endPresence, setTyping });
  const { recording, transcribing, savingRecording, startRecording, stopRecording, setNotice, notice, captions, handsFree } = voice;
  useEffect(() => {
    if (!typedOnly) void startMedia();
  }, [startMedia, typedOnly]);

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);

  useLevel(stream, (level) => {
    meter.current?.style.setProperty("--level", String(level));
    voice.recordLevel(level);
  });

  useEffect(() => {
    let live = true;
    if (state.session === session && phase !== "finished") return;
    persist(state.session).then(async () => {
      if (!live) return;
      if (phase === "finished" && settings.speakQuestions && spoken) {
        closing.current = speak(spoken, { voiceURI: settings.voiceURI, rate: settings.speechRate });
        await closing.current.finished;
        closing.current = null;
        if (!live) return;
      }
      setSaveFailed(false);
      if (phase === "finished") router.replace(`/report/${encodeURIComponent(state.session.id)}`);
    }, (err) => { if (live) { if (err instanceof SessionConflict) setConflict(true); else setSaveFailed(true); } });
    return () => { live = false; closing.current?.cancel(); };
  }, [state.session, phase, router, saveAttempt, settings, spoken, persist, session]);

  useEffect(() => {
    if (!activityActive) return;
    const tabVisibility = () => { if (document.hidden) onActivity("tabHidden"); };
    document.addEventListener("visibilitychange", tabVisibility);
    return () => document.removeEventListener("visibilitychange", tabVisibility);
  }, [activityActive, onActivity]);

  useEffect(() => {
    if (phase !== "asking") return;
    if (!settings.speakQuestions) {
      dispatch({ type: "spoken" });
      return;
    }
    let live = true;
    const speech = speak(spoken, {
      voiceURI: settings.voiceURI,
      rate: settings.speechRate,
      onSentence: (sentence) => {
        if (live) setSubtitle({ spoken, sentence });
      },
    });
    speech.finished.then((played) => {
      if (!live) return;
      autoTurn.current = played && !document.hidden ? currentTurn(stateRef.current)?.id : undefined;
      setSpeechFailure(played ? undefined : spoken);
      dispatch({ type: "spoken" });
    });
    return () => {
      live = false;
      speech.cancel();
    };
  }, [phase, spoken, settings]);

  useEffect(() => {
    if (phase !== "answering" && phase !== "reviewing") return;
    return () => replayHandle.current?.cancel();
  }, [phase]);

  function playInterviewer(text: string, clarification = false) {
    if (!turn || replaying) return;
    setClarifying(clarification);
    setReplaying(true);
    const playback = speak(text, { voiceURI: settings.voiceURI, rate: settings.speechRate });
    replayHandle.current = playback;
    void playback.finished.then((played) => {
      if (replayHandle.current !== playback) return;
      replayHandle.current = null;
      setReplaying(false);
      setClarifying(false);
      setSpeechFailure(played ? undefined : spoken);
    });
  }

  useEffect(() => {
    if (phase !== "thinking" || error) return;
    let live = true;
    const request = buildTurnRequest(stateRef.current);
    const reply = request.config.selfReview ? Promise.resolve(session.defence ? defenceReply(request) : guidedReply(request)) : nextTurn(request);
    reply.then(
      (reply) => live && dispatch({ type: "reply", reply }),
      (problem) => live && dispatch({ type: "fail", message: errorMessage(problem) }),
    );
    return () => {
      live = false;
    };
  }, [phase, error, session.defence]);

  useEffect(() => {
    if (phase === "finished") stopMedia();
  }, [phase, stopMedia]);

  useEffect(() => {
    if (phase !== "answering") return;
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => {
      window.clearInterval(timer);
      setSeconds(0);
    };
  }, [phase]);

  const canRecord = media.status === "ready" && media.micOn;
  const lab = session.config.placement && !extra ? taskForQuestion(question?.id) : undefined;
  const isCode = !extra && question?.answerFormat === "code";

  useEffect(() => {
    if (phase !== "answering" || !turn || autoTurn.current !== turn.id) return;
    if (!handsFree || typing || recording || transcribing || isCode || replaying || !canRecord || confirmEnd || wrapped) {
      autoTurn.current = undefined;
      return;
    }
    const delay = window.setTimeout(() => {
      if (autoTurn.current !== turn.id) return;
      autoTurn.current = undefined;
      if (!document.hidden) startRecording();
    }, 700);
    return () => window.clearTimeout(delay);
  }, [phase, turn, handsFree, typing, recording, transcribing, isCode, replaying, canRecord, confirmEnd, wrapped, startRecording]);

  const sendTyped = useCallback(() => {
    setNotice("");
    dispatch({ type: "submit", metrics: buildMetrics({ text: state.draft, seconds, mode: "typed" }) });
    if (state.draft.trim() || state.draftCode.trim()) setTyping(false);
  }, [state.draft, state.draftCode, seconds, setNotice]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || phase !== "answering" || typing || transcribing || replaying || !canRecord || wrapped || confirmEnd) return;
      const target = event.target as HTMLElement;
      if (target.closest("button, a, input, textarea, select, summary")) return;
      event.preventDefault();
      if (event.repeat) return;
      if (recording) void stopRecording();
      else startRecording();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, typing, transcribing, replaying, canRecord, recording, wrapped, confirmEnd, startRecording, stopRecording]);

  const inLobby = phase === "ready";
  const isResume = state.session.turns.length > 0 || Boolean(conversation);
  const active = phase !== "ready" && phase !== "finished";
  const speaking = (phase === "asking" && settings.speakQuestions) || replaying;
  const answerTime = phase === "answering" && !transcribing && !candidate;
  const hasTools = phase === "answering" && !recording && !transcribing && !wrapped;
  const afterGreeting = turn?.prompt && spoken.endsWith(turn.prompt) && state.session.clarifications?.at(-1)?.turnId !== turn.id
    ? spoken.slice(0, -turn.prompt.length).trim() : "";
  const heading = inLobby ? (isResume ? "Welcome back." : "Ready to begin?") :
    phase === "finished" ? (spoken || "Interview complete.") :
    phase === "asking" && showSubtitles ? (subtitle.spoken === spoken ? subtitle.sentence : splitSentences(spoken)[0]) :
    turn?.prompt ?? spoken;
  const mediaProblem = mediaMessage(media.status, audioOnly);
  const captioning = showSubtitles && (phase === "asking" || (phase === "answering" && !recording && !transcribing));
  const pastTarget = phase === "answering" && seconds > targetSec;
  function skip() {
    setNotice("");
    setTyping(false);
    dispatch({ type: "skip" });
  }

  return (
    <div className="room">
      <header className="room__bar">
        <div className="room__meta">
          <span className="wordmark">Hotseat</span>
          <div className="room__role">{session.config.role}
            {session.config.company && <span>{session.config.company} simulation</span>}
          </div>
        </div>
        <div className="room__progress">
          {state.session.deadline && phase !== "finished" && <RoundTimer until={state.session.deadline} onExpire={() => dispatch({type:"timeout"})} />}
          <span>{inLobby && !isResume && session.config.placement ? (session.timeLimitMinutes ? session.timeLimitMinutes + (session.strict ? " min · Strict" : " min") : "Untimed") + " · " + session.config.difficulty :
            inLobby && !isResume ? `About ${minutes} min` : introducing ? "Introduction" : candidate ? "Your questions" :
            `Question ${state.questionIndex + 1} of ${state.session.plan.questions.length}`}</span>
          <ol className="steps" aria-hidden="true">
            {state.session.plan.questions.map((q, i) => (
              <li key={q.id} data-state={introducing || (inLobby && !isResume) ? "next" : candidate || i < state.questionIndex ? "done" : i === state.questionIndex ? "now" : "next"} />
            ))}
          </ol>
        </div>
        {phase === "finished" ? null : confirmEnd ? (
          <div className="btn-row room__confirm">
            <span>{state.session.deadline ? "Submit your draft and finish? Blank answers will score zero." : recording || phase === "reviewing" || state.draft || state.draftCode || transcribing ? "Discard this unsent answer and end?" : "End and get your report?"}</span>
            <button type="button" className="btn btn--danger" disabled={savingRecording} onClick={() => { voice.discardTake(); dispatch({ type: "end" }); }}>End interview</button>
            <button type="button" className="btn" onClick={() => setConfirmEnd(false)}>Keep going</button>
          </div>
        ) : (
          <button type="button" className="btn btn--danger" disabled={savingRecording} onClick={() => {
            if (candidate && !recording && !transcribing && !state.draft && phase !== "reviewing") { skip(); return; }
            voice.pause(); setConfirmEnd(true);
          }}><Icon name="end" />{candidate ? "Finish interview" : "End early"}</button>
        )}
      </header>

      <main id="main" className="room__body">
        <div className="room__stage">
          <section className="host" aria-label="Interviewer" data-compact={typing && active || phase === "reviewing" || isCode && active}>
            <div className="host__bar">
              <div className="host__identity">
                <strong>Maya</strong>
                <span>{session.config.selfReview ? "Practice interviewer" : "AI interviewer"}</span>
              </div>
              <p className="room__state" role="status" data-testid="room-state" data-recording={recording}>
                {recording ? "Recording your answer" : transcribing ? "Transcribing" : clarifying ? "Maya speaking" : replaying ? "Replaying question" : wrapped && phase === "answering" ? "Interview complete" : STATE_LABEL[phase]}
              </p>
            </div>
            <div className="host__content">
              <Interviewer mode={speaking ? "speaking" : recording ? "listening" : phase === "thinking" ? "thinking" : "ready"} />
              {turn?.kind === "follow_up" && active && <p className="host__follow">Follow-up question</p>}
              <div data-testid={captioning ? "subtitle" : undefined} aria-live="polite">
                {captioning && phase === "answering" && afterGreeting && <p className="host__intro">{afterGreeting}</p>}
                <h1 className="room__question" data-testid="question">{heading}</h1>
              </div>
              {inLobby && <p className="host__intro">{isResume ? "We’ll continue where you left off." :
                `I’m Maya. We’ll discuss your experience and work through ${session.plan.questions.length} questions for the ${session.config.role} role.`}</p>}
              {inLobby && settings.speakQuestions && <div className="field__help" role="status">
                {preparingVoice ? <div className="btn-row">
                  <span>Preparing English (India) · {voiceProgress}%</span>
                  <button className="btn" type="button" onClick={skipVoiceDownload}>Skip download</button>
                </div> : voiceProgress === 100 ? "English (India) voice ready" :
                  <div className="btn-row"><span>Built-in voice unavailable. Hotseat will try browser speech.</span>
                    <button type="button" className="btn" onClick={() => void prepareVoice(true)}>Retry voice</button>
                  </div>}
              </div>}
              {inLobby && !isResume && !session.config.placement && !session.defence && <label className="host__mode">
                <input type="checkbox" checked={full} onChange={(event) => setFull(event.target.checked)} />
                <span><strong>Full interview</strong>
                  <small>Start with a one-minute introduction and finish with your questions. Both are unscored.</small>
                </span>
              </label>}
              {candidate && active && !wrapped && <p className="host__intro">Ask about the work, team or expectations. Replies describe a fictional workplace. Say “No more questions” to finish.</p>}
              {recording && <p className="host__intro">{handsFree ? (voice.quiet >= voice.pauseSeconds / 2 ? "Keep speaking to continue, or pause to finish." : `Listening. Pause for ${voice.pauseSeconds} seconds to finish.`) : "Press Space or Stop answer when you finish."}</p>}
              {recording && <MayaReply session={state.session} />}
              {inLobby && !typedOnly && settings.speakQuestions && (
                <label className="host__mode">
                  <input type="checkbox" checked={handsFree} onChange={voice.toggleHandsFree} disabled={!canRecord} />
                  <span><strong>Hands-free conversation</strong>
                    <small>Record after each spoken question and send automatically after review. Say “Repeat the question” or “Give me more context” to ask Maya.</small>
                  </span>
                </label>
              )}
              {inLobby && handsFree && <fieldset className="host__pace">
                <legend>Conversation pace</legend>
                <label><input type="radio" name="pace" checked={!voice.quick} onChange={() => voice.setQuick(false)} />
                  <span>Relaxed<small>4s pause · 3s review</small></span></label>
                <label><input type="radio" name="pace" checked={voice.quick} onChange={() => voice.setQuick(true)} />
                  <span>Quick replies<small>2s pause · 1s review</small></span></label>
              </fieldset>}
              {hasTools && speechFailure === spoken && <p className="field__help" role="status">Voice playback failed. <button type="button" className="textlink" disabled={replaying}
                onClick={() => { enableVoiceAudio(); void prepareVoice(true); playInterviewer(turn?.prompt || spoken); }}>Restore audio and replay</button></p>}
            </div>
            {hasTools && turn && !extra && (
              <div className="host__tools">
                {!session.strict && <AskMaya key={turn.id} session={state.session} code={isCode} disabled={replaying} onOpen={() => { autoTurn.current = undefined; }} onAsk={(ask, answer) => {
                  dispatch({ type: "clarify", ask, answer });
                  if (settings.speakQuestions) playInterviewer(answer, true);
                }} />}
                <button type="button" className="btn" onClick={() => playInterviewer(turn.prompt)} disabled={replaying}><Icon name="replay" />Replay question</button>
                {question && turn.kind === "main" && <Bookmark key={question.id} id={reviewId(session.id, question.id)} />}
                {full ? <details className="room__helpers" key={turn.id + "-tools"}>
                  <summary>Practice tools</summary>
                  {!session.strict && !state.hintShown && <button type="button" className="btn" onClick={() => dispatch({ type: "show_hint" })}>Show hint (costs 5 points)</button>}
                  <button type="button" className="btn" onClick={skip}>Skip</button>
                </details> : <>
                  {!session.strict && !state.hintShown && <button type="button" className="btn" title="Costs 5 points" aria-label="Show hint (costs 5 points)" onClick={() => dispatch({ type: "show_hint" })}><Icon name="hint" />Hint <span>−5</span></button>}
                  <button type="button" className="btn" onClick={skip}><Icon name="skip" />Skip</button>
                </>}
              </div>
            )}
            {hasTools && extra && <div className="host__tools">
              <button type="button" className="btn" onClick={() => playInterviewer(extra.prompt)} disabled={replaying}><Icon name="replay" />Replay</button>
              {introducing && <button type="button" className="btn" onClick={skip}>Skip introduction</button>}
              {candidate && !state.draft && <details className="room__helpers" key={extra.id}>
                <summary onClick={() => { autoTurn.current = undefined; }}>Question ideas</summary>
                {closingSuggestions.filter((item) => !conversation?.questions.some(({ turn }) => turn.answer === item)).map((item) =>
                  <button key={item} type="button" className="btn" onClick={() => {
                    setTyping(true);
                    dispatch({ type: "edit_draft", text: item });
                  }}>{item}</button>)}
              </details>}
            </div>}
            {answerTime && <div className="host__time" data-past={pastTarget}>
              <span className="timer"><Icon name="clock" />{clock(seconds)} / {clock(targetSec)}{pastTarget ? ", wrap up" : ""}</span>
              <div><span style={{ transform: `scaleX(${Math.min(1, seconds / targetSec)})` }} /></div>
            </div>}
          </section>

          {state.hintShown && <p className="hint">{question.hint}</p>}

          {error && (
            <div className="notice" role="alert">
              <span>{error}</span>
              {phase === "thinking" && (
                <span className="btn-row">
                  <button type="button" className="btn" onClick={() => dispatch({ type: "retry" })}>Try again</button>
                  <button type="button" className="btn" onClick={() => dispatch({ type: "reply", reply: { acknowledgement: "", action: "next", followUp: "", nextQuestion: "", nextHint: "", nextSignals: [] } })}>Next question</button>
                </span>
              )}
            </div>
          )}
          {conflict && <div className="notice" role="alert">
            This interview changed or was deleted in another tab. Edits here are no longer saved. Copy your answer before reloading.
            <button type="button" className="btn" onClick={() => window.location.reload()}>Reload interview</button>
          </div>}
          {saveFailed && !conflict && <div className="notice" role="alert">
            <p>Changes could not be saved. Keep this tab open and free some browser storage.</p>
            <button type="button" className="btn" onClick={() => { setSaveFailed(false); setSaveAttempt((n) => n + 1); }}>Retry saving interview</button>
          </div>}
          {notice && <div className="notice" role="alert">{notice}</div>}

          {phase === "reviewing" && voice.preview && (
            <RecordingPreview blob={voice.preview} hold={voice.hold} />
          )}
          {phase === "reviewing" && voice.canRetry && <div className="btn-row">
            <button className="btn" type="button" onClick={voice.retryTranscription}>Retry transcription</button>
            <span className="field__help">Or type your answer below.</span>
          </div>}
          {voice.clipFailed && phase === "reviewing" && <div className="notice" role="alert">
            The recording could not be saved. Download a copy, free some browser storage, or send just your transcript.
          </div>}
          {lab && (phase === "answering" || phase === "reviewing") && (
            <LabEditor key={lab.id} exam={session.strict} inRoom task={lab} source={state.draftCode}
              disabled={savingRecording || transcribing} onChange={(code) => dispatch({ type: "edit_code", code })} />
          )}
          {isCode && !lab && (phase === "answering" || phase === "reviewing") && (
            <div className="field">
              <label className="field__label" htmlFor="code">Your code</label>
              <textarea id="code" className="input input--code" spellCheck={false} disabled={savingRecording || transcribing} maxLength={LIMITS.codeChars} value={state.draftCode} onChange={(event) => dispatch({ type: "edit_code", code: event.target.value })} />
            </div>
          )}

          {phase === "answering" && restoredTurn && turn?.id === restoredTurn && state.session.answerDraft && (
            <p role="status" className="field__help">Draft restored</p>
          )}

          {!wrapped && ((phase === "answering" && typing) || phase === "reviewing") && (
            <div className="field">
              <label className="field__label" htmlFor="answer">{phase === "reviewing" ? answerLabel + ", as transcribed. Fix anything it misheard." : answerLabel}</label>
              <textarea id="answer" className="input" maxLength={LIMITS.answerChars} disabled={savingRecording || transcribing} onFocus={voice.hold} value={state.draft} onChange={(event) => dispatch({ type: "edit_draft", text: event.target.value })} />
              {state.draft.length > LIMITS.answerChars && <p role="alert">Remove {state.draft.length - LIMITS.answerChars} characters to continue.</p>}
            </div>
          )}
        </div>

          <aside className="room__side" aria-label="Interview details and device status">
            {!typedOnly && (
              <>
                <div className="selfview" data-audio={audioOnly}>
                  <video ref={video} autoPlay muted playsInline aria-label="Your camera" hidden={!hasCamera} />
                  {!hasCamera && <div className="selfview__off">{audioOnly ? "Audio only" : "Camera off"}</div>}
                  <span className="selfview__label"><Icon name="mic" off={!media.micOn} />You</span>
                </div>
                <div className="meter" ref={meter} aria-hidden="true"><div className="meter__fill" /></div>
                {mediaProblem && <div className="notice notice--info" role="status">{mediaProblem}</div>}
              </>
            )}
            {trackActivity && (
              <div className="field__help" role="status" data-testid="practice-activity">
                <p>{activityActive ? "Practice activity on" : "Practice activity starts with your interview"}</p>
                {activityActive && deviceMode !== "camera" && <p>Tab switches only</p>}
                {activityActive && deviceMode === "camera" && (
                  <p>{!hasCamera ? "Camera cues paused" : { ready: "Camera cues active", loading: "Loading camera cues", unavailable: "Camera cues unavailable" }[presenceStatus]}</p>
                )}
                {activityMessage && <p>{activityMessage}</p>}
              </div>
            )}
            {(recording || captions) && (
              <div className="room__captions" aria-live="off">
                {captions || "Live captions appear here if your browser supports them. You can review or type your answer when you stop."}
              </div>
            )}
            <Brief session={state.session} active={!inLobby} full={full} />
          </aside>
      </main>

      <footer className="room__dock">
        <div className="btn-row">
          {!typedOnly && (
            <>
              <button type="button" className={`btn${media.micOn ? " btn--on" : ""}`} aria-pressed={media.micOn} disabled={media.status !== "ready" || recording} onClick={media.toggleMic}>
                <Icon name="mic" off={!media.micOn} /><span>{media.micOn ? "Mic on" : "Mic off"}</span>
              </button>
              <button type="button" className={`btn${media.cameraOn ? " btn--on" : ""}`} aria-pressed={media.cameraOn} disabled={media.status !== "ready" || !stream?.getVideoTracks().length || recording} onClick={media.toggleCamera}>
                <Icon name="video" off={!media.cameraOn} /><span>{media.cameraOn ? "Camera on" : "Camera off"}</span>
              </button>
            </>
          )}
          <button
            type="button"
            className={`btn${showSubtitles ? " btn--on" : ""}`}
            aria-pressed={showSubtitles}
            onClick={() => {
              setShowSubtitles(!showSubtitles);
              writeSettings({ ...readSettings(), showSubtitles: !showSubtitles });
            }}
          >
            <Icon name="captions" off={!showSubtitles} /><span>{showSubtitles ? "Subtitles on" : "Subtitles off"}</span>
          </button>
          {handsFree && active && <button type="button" className="btn" onClick={voice.toggleHandsFree}><Icon name="pause" />Manual mode</button>}
        </div>

        <div className="btn-row room__actions">
          {phase === "finished" && settings.speakQuestions && spoken && <button type="button" className="btn" onClick={() => closing.current?.cancel()}>Continue to review</button>}
          {phase === "ready" && <button type="button" className="btn btn--primary btn--large" disabled={preparingVoice} onClick={() => {
            if (settings.speakQuestions) enableVoiceAudio();
            dispatch({ type: "begin", full });
          }}>{isResume ? "Resume interview" : "Begin interview"}<Icon name="next" /></button>}
          {wrapped && phase === "answering" && <button type="button" className="btn btn--primary btn--large" onClick={skip}>Continue to review<Icon name="next" /></button>}

          {phase === "asking" && <button type="button" className="btn" onClick={() => dispatch({ type: "spoken" })}>Skip to answer</button>}

          {hasTools && (typing ? (
            <button type="button" className="btn btn--primary btn--large" onClick={sendTyped}>{sendLabel}<Icon name="next" /></button>
          ) : (
            <>
              <button type="button" className="btn" onClick={() => setTyping(true)}><Icon name="type" />Type instead</button>
              {isCode && <button type="button" className="btn" onClick={sendTyped}>Send code only</button>}
              <button type="button" className="btn btn--primary btn--large" disabled={!canRecord || replaying} onClick={startRecording}><Icon name="mic" />Start answer</button>
            </>
          ))}

          {recording && <button type="button" className="btn btn--primary btn--large" onClick={() => void stopRecording()}>Stop answer</button>}
          {transcribing && <button type="button" className="btn" aria-busy="true" disabled>Transcribing</button>}

          {phase === "reviewing" && !transcribing && (
            <>
              {voice.countdown > 0 && <button type="button" className="btn" onClick={voice.hold}>Review first ({voice.countdown}s)</button>}
              {voice.clipFailed
                ? <button type="button" className="btn" disabled={savingRecording} onClick={() => void voice.sendRecording(true)}>Send without replay</button>
                : <button type="button" className="btn" onClick={startRecording} disabled={!canRecord || savingRecording}>Record again</button>}
              <button type="button" className="btn btn--primary btn--large" onClick={() => void voice.sendRecording()} aria-busy={savingRecording} disabled={savingRecording || state.draft.length > LIMITS.answerChars}>
                {voice.clipFailed ? "Retry saving recording" : sendLabel}
              </button>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
