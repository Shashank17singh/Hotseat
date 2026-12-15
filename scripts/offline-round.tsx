import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { LabEditor } from "../components/LabEditor";
import { taskForQuestion } from "../lib/lab";
import { forgetRound, readRound, writeRound, type Draft } from "../lib/offline-draft";
import { listSessions, saveSession, readSettings } from "../lib/storage";
import { placementPlan } from "../lib/placement";
import { guidedReport } from "../lib/practice";
import { tracks, type Track } from "../lib/rounds";
import type { Session } from "../lib/types";
import { sameSpace, DEVICE } from "../lib/identity";
import { prepareVoice, enableVoiceAudio, speakIndian } from "../lib/india-voice";
import { splitSentences } from "../lib/speech";

const cards = document.querySelector<HTMLElement>("#quick")!;
const heading = document.getElementById("heading")!;
function showRound(open: boolean) {
  cards.hidden = open;
  heading.textContent = open ? "Placement interview" : "Quick interview";
  window.scrollTo(0,0);
}

function Round() {
  const [track, setTrack] = useState<Track>("general");
  const [project, setProject] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [report, setReport] = useState<Session>();
  const [latest, setLatest] = useState<Session>();
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [voice, setVoice] = useState("");
  const [discard, setDiscard] = useState(false);
  const audio = useRef<AbortController | null>(null);
  const save = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    const refresh = (e: StorageEvent) => {
      if ((!e.key || e.key === DEVICE) && !sameSpace()) window.location.reload();
    };
    window.addEventListener("storage", refresh);
    Promise.all([readRound(), listSessions()]).then(([round, history]) => {
      if (round && !history.some(s => s.id === round.session.id)) setDraft(round);
      setLatest(history.find(s => s.config.placement && s.report));
    }).catch(() => setError("Storage unavailable. Enable site storage for full interviews."))
      .finally(() => setBusy(false));
    return () => window.removeEventListener("storage", refresh);
  }, []);

  function update(data: Draft) {
    setDraft(data);
    setError("");
    save.current = save.current.then(() => writeRound(data)).catch(() => setError("Could not save this draft. Keep this tab open."));
  }
  function stop() {
    audio.current?.abort();
    audio.current = null;
    setVoice("");
  }
  async function speak(text: string) {
    if (audio.current) { stop(); return; }
    enableVoiceAudio();
    const controller = new AbortController();
    audio.current = controller;
    setVoice("Preparing voice…");
    const sentences = splitSentences(text);
    const played = await prepareVoice(true).then(ok => ok && !controller.signal.aborted
      ? speakIndian(sentences, readSettings().speechRate, controller.signal, () => setVoice("Reading…")) : 0).catch(() => 0);
    if (audio.current === controller) {
      audio.current = null;
      setVoice(played === sentences.length ? "" : "Play a voice sample in Settings while online to prepare speech for offline use.");
    }
  }
  async function start(now: number) {
    setBusy(true);
    try {
      if (!draft) {
        const company = track === "general" ? undefined : tracks[track][0];
        const variant = (await listSessions()).filter(s => s.config.placement && s.config.company === company).length;
        const plan = placementPlan(project,variant,track);
        const session: Session = { id:crypto.randomUUID(), createdAt:now, updatedAt:now, status:"in_progress",
          config:{placement:true, company, type:"mixed", role:"Software Engineer", seniority:"student",
            persona:"neutral", questionCount:15, difficulty:"medium", selfReview:true},
          deviceMode:"typed", turns:[], plan };
        update({session, index:0, answers:plan.questions.map(() => ""), hints:[], ratings:{}, stage:"answer"});
      }
      setActive(true);
      showRound(true);
    } catch { setError("Could not start an interview. Check browser storage."); }
    finally { setBusy(false); }
  }
  async function finish(round: Draft, now: number) {
    stop();
    setBusy(true);
    try {
      await save.current;
      if (!sameSpace()) throw Error();
      const session: Session = {...round.session, updatedAt:now, status:"complete",
        turns:round.session.plan.questions.map((q, i) => {
          const answer = round.answers[i].trim();
          const code = q.answerFormat === "code";
          return {id:crypto.randomUUID(), questionId:q.id, kind:"main", prompt:q.question,
            skipped:!answer, hintUsed:!!round.hints[i], answer:code ? "" : answer, code:code ? answer : undefined};
        }) };
      session.report = guidedReport(session,round.ratings);
      await saveSession(session);
      await forgetRound();
      setLatest(session);
      setReport(session);
      setDraft(undefined);
      setError("");
      showRound(true);
    } catch { setError("Could not save the report. Your answers are still here. Try again."); }
    finally { setBusy(false); }
  }
  function close() {
    stop();
    setReport(undefined);
    setActive(false);
    showRound(false);
  }
  if (report?.report) return <article>
    <span className="eyebrow">Self-assessment · {report.config.company || "Software Engineer"}</span>
    <h2>Your score · {report.report.overall}/100</h2>
    <p>{report.report.summary}</p>
    <h3>Next practice</h3>
    {report.report.nextSteps.length ? <ul>{report.report.nextSteps.map((step,i) => <li key={i}>{step}</li>)}</ul> : <p>All checkpoints met. Try a different track.</p>}
    {report.report.questions.map((result,i) => <details key={result.id}>
      <summary>{i+1}. {report.plan.questions[i].competency} · {result.score}/100</summary>
      <strong>{report.plan.questions[i].question}</strong>
      <pre>{report.turns[i]?.code || report.turns[i]?.answer || "Skipped"}</pre>
      <p>{result.whatToImprove}</p>
    </details>)}
    <p>Saved in this browser. Open History after reconnecting for the full report.</p>
    <button onClick={close}>Back to practice</button>
  </article>;
  if (!draft || !active) return <section className="full-round">
    <h2>Full offline interview</h2>
    <p>15 questions · Coding, SQL, project discussion and self-review. Answers stay on this device. Synced profiles queue a score summary for reconnection.</p>
    {!draft && <>
      <label>Practice track<select value={track} onChange={e => setTrack(e.target.value as Track)}>
        {Object.entries(tracks).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Project (optional)<input type="text" value={project} maxLength={80} onChange={e => setProject(e.target.value)} /></label>
    </>}
    <div className="btn-row"><button className="primary" disabled={busy} onClick={event => void start(Math.round(performance.timeOrigin + event.timeStamp))}>
      {draft ? "Resume offline interview" : "Start offline interview"}</button>
      {draft && !discard && <button onClick={() => setDiscard(true)}>Discard draft</button>}
      {discard && <><button onClick={async () => {
        try { await save.current; await forgetRound(); setDraft(undefined); setDiscard(false); }
        catch { setError("Unable to discard this draft."); }
      }}>Confirm discard</button><button onClick={() => setDiscard(false)}>Keep draft</button></>}
      {latest && <button onClick={() => { setReport(latest); showRound(true); }}>Latest placement report</button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </section>;

  const {session, index, answers, hints, ratings, stage} = draft;
  const questions = session.plan.questions;
  const q = questions[index];
  const task = taskForQuestion(q.id);
  const answer = answers[index];
  const reviewing = stage === "review";
  function edit(text: string) {
    const changed = answers.slice();
    changed[index] = text;
    update({...draft!, answers:changed, ratings:{...ratings,[q.id]:[]}});
  }
  function move(next: number) {
    stop();
    const end = next === questions.length;
    update({...draft!, index:end ? 0 : next, stage:end ? "review" : "answer"});
    window.scrollTo(0,0);
  }
  return <article>
    {!reviewing && <>
    <div className="eyebrow">{session.config.company || "General software"} · {q.competency}</div>
    <progress aria-label="Interview progress" max={questions.length} value={index+1}/>
    <h2>Question {index+1} of {questions.length}</h2>
    <p className="prompt">{q.question}</p>
    <div className="btn-row">
      <button onClick={() => void speak(q.question)}>{voice === "Reading…" || voice === "Preparing voice…" ? "Stop reading" : "Read aloud"}</button>
      <button onClick={close}>Pause and save</button>
    </div>
    {voice && <p role="status">{voice}</p>}
    </>}
    {reviewing ? <>
      <h2>Check your answers</h2>
      {questions.map((item,i) => answers[i].trim() ? <fieldset key={item.id}>
        <legend>{i+1}. {item.competency}</legend>
        <p>{item.question}</p><pre>{answers[i]}</pre>
        {item.signals.map((signal,n) => <label key={n} className="tick">
          <input type="checkbox" checked={(ratings[item.id] ?? []).includes(n)} onChange={e => {
            const current = ratings[item.id] ?? [];
            update({...draft,ratings:{...ratings,[item.id]:e.target.checked ? [...current,n] : current.filter(v => v !== n)}});
          }}/>{signal}</label>)}
      </fieldset> : null)}
      <p>{answers.filter(a => !a.trim()).length} skipped. Unchecked criteria receive no points.</p>
      <div className="btn-row"><button onClick={() => move(0)}>Edit answers</button>
        <button className="primary" disabled={busy} onClick={event => void finish(draft, Math.round(performance.timeOrigin + event.timeStamp))}>Save offline report</button></div>
    </> : <>
      {task ? <LabEditor key={task.id} task={task} source={answer} onChange={edit}/> :
        <label>Your answer<textarea rows={7} maxLength={6000} value={answer} onChange={e => edit(e.target.value)} /></label>}
      {hints[index] ? <p>{q.hint}</p> : <button onClick={() => {
        const used = hints.slice(); used[index] = true; update({...draft,hints:used});
      }}>Show hint (−5 points)</button>}
      <nav><button disabled={!index} onClick={() => move(index-1)}>Back</button>
        <button className="primary" onClick={() => move(index+1)}>
          {index === questions.length-1 ? "Review answers" : answer.trim() ? "Next answer" : "Skip"}</button></nav>
    </>}
    {error && <p role="alert">{error}</p>}
  </article>;
}

createRoot(document.getElementById("round")!).render(<Round />);
