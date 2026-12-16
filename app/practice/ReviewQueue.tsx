"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Bookmark } from "@/components/Bookmark";
import { LabEditor } from "@/components/LabEditor";
import { nextReview, retryChange } from "@/lib/revision";
import { draftEditor, readAnswerDraft, retryKey, writeAnswerDraft } from "@/lib/answer-drafts";
import { gradeCode, percent, type Grade } from "@/lib/grading";
import { taskForQuestion } from "@/lib/lab";
import { listSessions } from "@/lib/storage";
import { addAttempt, deleteReview, getNotes, reviewItems, reviewLink, type Attempt } from "@/lib/review";
import { reviewRetry } from "@/lib/api-client";
import { errorMessage } from "@/components/Notice";
import { LIMITS, type RetryFeedback } from "@/lib/types";

type Item = ReturnType<typeof reviewItems>[number];
const filters = ["Needs practice", "Due today", "Bookmarks", "Retried", "All"] as const;
const filterKeys = ["","due","saved","retried","all"];

function rating(attempt: Attempt) {
  if (attempt.tests) return attempt.score + "/100 · " + attempt.tests.passed + " of " + attempt.tests.total + " tests passed";
  if (attempt.feedback && !attempt.checked.length) return attempt.feedback.score + "/100 AI";
  return attempt.score + "/100 self-rated" + (attempt.feedback ? " · " + attempt.feedback.score + "/100 AI" : "");
}

function Feedback({ result }: { result: RetryFeedback }) {
  return <div className="lab-example">
    <strong>AI review · {result.score}/100</strong>
    <p>{result.strength}</p>
    <p><strong>Next step</strong> {result.improvement}</p>
    <strong>Example revision</strong><pre>{result.example}</pre>
  </div>;
}

function Retry({ item, refresh }: { item: Item; refresh: () => void }) {
  const { id, q, number, session, note, result } = item;
  const lab = session.config.placement ? taskForQuestion(q.id) : undefined;
  const [editor] = useState(()=>draftEditor(retryKey(id),id.split(":")[0]));
  const [restored] = useState(() => readAnswerDraft(retryKey(id), {text:lab?.starter ?? "",ticks:[] as number[]}));
  const [draft, setDraft] = useState(restored.text);
  const [stored,setStored] = useState(true);
  const [checking, setChecking] = useState(false);
  const [grade, setGrade] = useState<Grade>();
  const [ticks, setTicks] = useState(restored.ticks);
  const router = useRouter();
  const [removing, remove] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<RetryFeedback>();
  const [pending, setPending] = useState(false);
  const signals = q.signals.length ? q.signals : ["I addressed the question.", "I used an example.", "I explained the outcome."];
  const first = session.turns.find((t) => t.questionId === q.id && t.kind === "main");
  const last = note?.attempts?.[0];
  const change = retryChange(note?.attempts ?? []);

  function edit(text: string) {
    setDraft(text);
    setStored(editor.write({text,ticks:[]}));
    setTicks([]);
    setFeedback(undefined);
    setGrade(undefined);
    setMessage("");
  }
  async function review() {
    setMessage("");
    if (lab) {
      setPending(true);
      try { setGrade(await gradeCode(lab,draft)); }
      catch { setMessage("Local tests unavailable. Check the practice files and try again."); return; }
      finally { setPending(false); }
    }
    setChecking(true);
  }

  async function assess() {
    if (pending || saving || feedback) return;
    setMessage("");
    setPending(true);
    try {
      setFeedback(await reviewRetry({ question: q.question, competency: q.competency, criteria: signals,
        answer: draft, format: q.answerFormat === "code" ? "code" : "spoken" }));
    } catch (error) { setMessage(errorMessage(error) + " You can still save a self-review."); }
    finally { setPending(false); }
  }

  async function finish() {
    if (!draft.trim() || saving || pending) return;
    if (!editor.current() || !stored) { setStored(false); return; }
    setSaving(true);
    const attempt: Attempt = { text:draft, checked:ticks, feedback, date:Date.now(),
      tests:grade && {passed:grade.passed,total:grade.total},
      score:grade ? percent(grade) : Math.round(ticks.length * 100 / signals.length) };
    try {
      await addAttempt(id, attempt);
      editor.write();
      setMessage("Retry saved · " + rating(attempt) + ". Your original score stays the same.");
      setFeedback(undefined);
      setGrade(undefined);
      setChecking(false);
      setDraft(lab?.starter ?? "");
      setTicks([]);
      refresh();
    } catch { setMessage("Could not save this attempt. Your answer is still here."); }
    finally { setSaving(false); }
  }
  return <article className="retry-card lab-panel">
    <div className="lab-heading"><span className="lab-eyebrow">Q{number} · {q.competency}</span>
      <Bookmark key={String(note?.saved)} id={id} onChange={refresh} /></div>
    <h2>{q.question}</h2>
    <p className="field__help">{session.config.company || session.config.role} · {result?.assessed ? "Original " + result.score + "/100" + (session.config.selfReview ? " self-rated" : " AI") : "Unscored"}
      {last && " · Last retry " + rating(last)}</p>
    {change && <p className="field__help">Last two {change.kind === "tests" ? "test" : change.kind} scores · {change.from} → {change.to} out of 100
      {change.delta ? " (" + (change.delta > 0 ? "+" : "") + change.delta + ")" : " (unchanged)"}</p>}
    {lab ? <LabEditor task={lab} source={draft} disabled={checking || pending} onChange={edit} /> :
      <label className="field"><span className="field__label">New answer</span>
        <textarea className={q.answerFormat === "code" ? "input input--code" : "input"} value={draft} readOnly={checking} rows={6}
          maxLength={q.answerFormat === "code" ? LIMITS.codeChars : LIMITS.answerChars} onChange={(e) => edit(e.target.value)} /></label>}
    <details className="lab-example"><summary>Show a hint</summary><p>{q.hint}</p></details>
    {checking ? <>
      {feedback ? <Feedback result={feedback} /> : <>
        <p className="field__help">Optional AI review sends this question, skill, checklist and new answer to your selected provider. It may use your API quota. The AI critique is separate from local test results.</p>
        <button className="btn" disabled={pending || saving} onClick={assess}>{pending ? "Reviewing…" : "Get AI feedback"}</button>
      </>}
      {grade ? <p role="status">Local score · {percent(grade)}/100 · {grade.passed} of {grade.total} tests passed. {grade.error}</p> : <fieldset className="retry-check"><legend>What did your new answer cover?</legend>
        {signals.map((signal, i) => <label key={i}><input type="checkbox" checked={ticks.includes(i)}
          onChange={() => {
            const next = ticks.includes(i) ? ticks.filter(n => n !== i) : [...ticks,i];
            setStored(editor.write({text:draft,ticks:next}));
            setTicks(next);
          }} />{signal}</label>)}
      </fieldset>}
      <div className="btn-row">
        <button className="btn btn--primary" disabled={saving || pending} onClick={finish}>Save retry</button>
        <button className="btn" disabled={saving || pending} onClick={() => { setFeedback(undefined); setChecking(false); setMessage(""); }}>Edit answer</button>
      </div>
    </> : <button className="btn btn--primary" disabled={pending || !draft.trim() || draft === lab?.starter} onClick={() => void review()}>{pending ? "Checking code…" : "Review new answer"}</button>}
    {!stored && <p role="alert">Your draft changed in another tab, was deleted or could not be saved. Copy your answer before reloading.</p>}
    {message && <p role="status">{message}</p>}
    {!checking && last?.feedback && <Feedback result={last.feedback} />}
    {(first || last) && <details className="lab-example" open={checking}>
      <summary>Compare previous answers</summary>
      {first && <><strong>Original answer</strong><pre>{[first.answer, first.code].filter(Boolean).join("\n") || "Skipped"}</pre></>}
      {result?.whatToImprove && <p>{result.whatToImprove}</p>}
      {note?.attempts?.map((a) => <div key={a.date}><strong>{new Date(a.date).toLocaleString()} · {rating(a)}</strong><pre>{a.text}</pre>{a.feedback && <Feedback result={a.feedback} />}</div>)}
    </details>}
    {(note?.saved || last) && !checking && <div className="btn-row">
      {removing ? <>
        <p>Remove this bookmark and all retries? The original interview stays intact. Enabled devices will sync this change.</p>
        <button className="btn btn--danger" disabled={saving} onClick={async () => {
          setSaving(true);
          try { await deleteReview(id); writeAnswerDraft(retryKey(id)); refresh(); router.replace("/practice?mode=review&filter=saved"); }
          catch { setMessage("Could not remove the review."); }
          finally { setSaving(false); }
        }}>Confirm removal</button>
        <button className="btn" disabled={saving} onClick={() => remove(false)}>Cancel</button>
      </> : <button className="textlink" onClick={() => remove(true)}>Remove saved review</button>}
    </div>}
    {session.report && <Link className="textlink" href={"/report/" + session.id + "#review-" + number}>Open original report</Link>}
  </article>;
}

export function ReviewQueue() {
  const params = useSearchParams();
  const id = params.get("item");
  const router = useRouter();
  const filterIndex = Math.max(0,filterKeys.indexOf(params.get("filter") ?? ""));
  const filter = filters[filterIndex];
  const suffix = filterIndex ? "&filter="+filterKeys[filterIndex] : "";
  const [now, setNow] = useState(0);
  const [items, setItems] = useState<Item[]>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const refresh = () => setRevision(n => n+1);
    window.addEventListener("hotseat-reviews-updated", refresh);
    return () => window.removeEventListener("hotseat-reviews-updated", refresh);
  }, []);
  useEffect(() => {
    let live = true;
    Promise.all([listSessions(), getNotes()]).then(([sessions, notes]) => {
      if (live) { setItems(reviewItems(sessions, notes)); setNow(Date.now()); }
    }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [revision]);
  function refresh() { setRevision((n) => n + 1); }
  if (error) return <p role="alert">Could not open your review list. Check browser storage.</p>;
  if (!items) return <p role="status">Loading questions…</p>;
  const selected = items.find((item) => item.id === id);
  const rows = items.filter(({ note, weak, q, session }) => {
    const match = [q.question, q.competency, session.config.role, session.config.company].join(" ").toLowerCase().includes(query.toLowerCase().trim());
    if (filter === "Due today") return match && (note?.attempts?.length ? nextReview(note.attempts) <= now : weak || note?.saved);
    return match && (filter === "All" || (filter === "Bookmarks" ? note?.saved : filter === "Retried" ? note?.attempts?.length : weak));
  });
  if (id) return <div className="review-focus">
    <Link href={"/practice?mode=review" + suffix} className="textlink">← Review list</Link>
    {selected ? <Retry key={id} item={selected} refresh={refresh} /> : <p role="status">This question is no longer saved on this device.</p>}
  </div>;
  return <section className="review-focus">
    <h2>Review questions</h2>
    <p className="section__note">Revisit skipped answers and original scores below 70. The five latest retries per question are saved here. Enable review sync in Settings to share them across your devices.</p>
    <div className="review-filters">
      <select className="input" value={filter} aria-label="Review list" onChange={(e) => {
        const key = filterKeys[e.target.selectedIndex];
        router.replace("/practice?mode=review"+(key?"&filter="+key:""),{scroll:false});
      }}>
        {filters.map((f) => <option key={f}>{f}</option>)}
      </select>
      <input type="search" className="input" aria-label="Search questions" placeholder="Search by question, skill or company" value={query} onChange={(e) => setQuery(e.target.value)} />
    </div>
    {filter === "Due today" && <p className="field__help">New bookmarks and weak answers appear here. Come back tomorrow after a score below 70. Consecutive scores of 70 or higher extend the interval to 3, 7 and then 14 days.</p>}
    {!rows.length && <p role="status">{query ? "No matches. Try another skill." : filter === "Due today" ? "You’re caught up for today." : filter === "Bookmarks" ? "Use Bookmark during an interview or in your report." : "No questions in this list yet. Try a placement round or switch lists."}</p>}
    {rows.map(({id, q, session, result, note}) => <article key={id} className="review-row">
      <div><span className="lab-eyebrow">{session.config.company || session.config.role} · {q.competency}</span>
        <h3><Link href={reviewLink(id)+suffix}>{q.question}</Link></h3>
        <p className="field__help">{result?.assessed ? "Original " + result.score + "/100" : "Unscored"}
          {note?.attempts?.length ? " · Retry " + rating(note.attempts[0]) +
            (nextReview(note.attempts) <= now ? " · Due today" : " · Next review " + new Date(nextReview(note.attempts)).toLocaleDateString()) : ""}</p></div>
      <div className="btn-row"><Bookmark key={String(note?.saved)} id={id} onChange={refresh}/><Link className="btn" href={reviewLink(id)+suffix}>Retry</Link></div>
    </article>)}
  </section>;
}
