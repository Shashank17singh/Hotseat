"use client";

import { Bookmark } from "@/components/Bookmark";
import { reviewId, reviewLink } from "@/lib/review";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HeatCurve } from "@/components/HeatCurve";
import { SkillPractice } from "@/components/SkillPractice";
import { Notice } from "@/components/Notice";
import { createReport } from "@/lib/api-client";
import { DIFFICULTIES, INTERVIEW_TYPES, labelOf } from "@/lib/catalog";
import { paceNote, summarizeDelivery } from "@/lib/metrics";
import { CAMERA_CUE_LABELS } from "@/lib/presence";
import { heatStep, scorecard } from "@/lib/score";
import { checklistKey, writeAnswerDraft } from "@/lib/answer-drafts";
import { SessionConflict, feedCourse, loadClip, loadSession, saveSession, writeSetupDraft } from "@/lib/storage";
import { taskForQuestion } from "@/lib/lab";
import { placementGrades } from "@/lib/grading";
import { guidedReport, practiceDraft } from "@/lib/practice";
import { introTip } from "@/lib/conversation";
import { countWords } from "@/lib/metrics";
import type { SelfRatings } from "@/lib/practice";
import {panels} from "@/lib/studio";
import { reportHtml } from "@/lib/report-export";
import { SelfReview } from "./SelfReview";
import type { FeedbackMoment, Report, Session, Turn } from "@/lib/types";

type Status = "loading" | "missing" | "empty" | "generating" | "error" | "ready" | "self";

function timestamp(seconds: number) {
  const tenths = Math.floor(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const whole = String(Math.floor(tenths / 10) % 60).padStart(2, "0");
  return `${minutes}:${whole}${tenths % 10 ? `.${tenths % 10}` : ""}`;
}

function Clip({ sessionId, turnId, moments }: { sessionId: string; turnId: string; moments: FeedbackMoment[] }) {
  const [clip, setClip] = useState<{ url: string; isVideo: boolean; extension: string } | null>(null);
  const player = useRef<HTMLMediaElement | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const attachPlayer = (element: HTMLMediaElement | null) => { player.current = element; };

  useEffect(() => {
    let url = "";
    let live = true;
    loadClip(sessionId, turnId).then((blob) => {
      if (!blob || !live) return;
      url = URL.createObjectURL(blob);
      setClip({ url, isVideo: blob.type.startsWith("video"), extension: blob.type.includes("mp4") ? "mp4" : "webm" });
    }, () => undefined);
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [sessionId, turnId]);

  function seek() {
    const media = player.current;
    const start = pendingSeek.current;
    if (!media || start === null || !media.readyState) return;
    media.currentTime = Math.min(start, media.duration || start);
    pendingSeek.current = null;
  }

  function replay(start: number) {
    if (!player.current) return;
    pendingSeek.current = start;
    seek();
    void player.current.play().catch(() => undefined);
  }

  return (
    <>
      {clip && (clip.isVideo
        ? <video ref={attachPlayer} controls playsInline preload="metadata" src={clip.url} aria-label="Your recorded answer" onLoadedMetadata={seek} />
        : <audio ref={attachPlayer} controls preload="metadata" src={clip.url} aria-label="Your recorded answer" onLoadedMetadata={seek} />)}
      {clip && <div className="btn-row"><a className="textlink" href={clip.url} download={`hotseat-${turnId}.${clip.extension}`}>Download recording</a></div>}
      {moments.length > 0 && (
        <div>
          <p className="review__label">Feedback by timestamp</p>
          <ul className="list">
            {moments.map((moment) => (
              <li key={moment.start}>
                {clip
                  ? <button type="button" className="btn" onClick={() => replay(moment.start)}>Replay at {timestamp(moment.start)}</button>
                  : <span className="figure">{timestamp(moment.start)}</span>}
                {" "}{moment.note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function TurnBlock({ turn, sessionId, moments }: { turn: Turn; sessionId: string; moments: FeedbackMoment[] }) {
  return (
    <div>
      {turn.kind === "follow_up" && <p className="review__label">Follow-up: {turn.prompt}</p>}
      <p className="review__label">Your answer</p>
      <p>{turn.skipped ? "Skipped." : turn.answer || "Code only."}</p>
      {turn.code && <pre className="code"><code>{turn.code}</code></pre>}
      <div style={{ marginTop: "var(--space-xs)" }}><Clip sessionId={sessionId} turnId={turn.id} moments={moments} /></div>
    </div>
  );
}

function ConversationReview({ session }: { session: Session }) {
  const conversation = session.conversation;
  if (!conversation || (!conversation.intro && !conversation.questions.length)) return null;
  const { intro, questions } = conversation;
  return <section className="section" aria-labelledby="conversation-review">
    <h2 id="conversation-review">Introduction and closing questions</h2>
    <p className="section__note">These exchanges are unscored. Maya’s replies describe a fictional workplace.</p>
    {intro && <div className="practice-context">
      <h3>Your introduction</h3>
      <p>{intro.answer}</p>
      <p className="field__help">{countWords(intro.answer)} words{intro.metrics?.mode === "voice" ? ` · ${intro.metrics.seconds}s recorded` : ""}</p>
      <p>{introTip(intro)}</p>
      <Clip sessionId={session.id} turnId={intro.id} moments={[]} />
    </div>}
    {questions.map(({ turn, reply }) => <div className="practice-context" key={turn.id}>
      <p><strong>You</strong> {turn.answer}</p>
      <p><strong>Maya</strong> {reply}</p>
      <Clip sessionId={session.id} turnId={turn.id} moments={[]} />
    </div>)}
  </section>;
}

export function ReportView({ id }: { id: string }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<unknown>();
  const [saveStatus, setSaveStatus] = useState<"saved" | "pending" | "failed" | "conflict">("saved");

  const persist = useCallback(async (finished: Session) => {
    setSaveStatus("pending");
    try {
      await saveSession(finished);
      writeAnswerDraft(checklistKey(finished.id));
      setSaveStatus("saved");
    } catch (err) {
      setSaveStatus(err instanceof SessionConflict ? "conflict" : "failed");
    }
  }, []);

  const generate = useCallback(async (current: Session, ratings?: SelfRatings) => {
    setStatus("generating");
    setError(undefined);
    try {
      const report = current.config.selfReview
        ? guidedReport(current, ratings ?? {}, await placementGrades(current))
        : await createReport({ config: current.config, questions: current.plan.questions, turns: current.turns });
      const scored: Session = { ...current, report, status: "complete", updatedAt: Date.now() };
      const finished: Session = { ...scored, reopened: await feedCourse(scored) };
      await persist(finished);
      setSession(finished);
      setStatus("ready");
    } catch (problem) {
      setError(problem);
      setStatus(current.config.selfReview ? "self" : "error");
    }
  }, [persist]);

  useEffect(() => {
    let live = true;
    loadSession(id).then((found) => {
      if (!live) return;
      if (!found) return setStatus("missing");
      setSession(found);
      if (found.report) return setStatus("ready");
      if (found.status === "in_progress") return router.replace(`/interview?id=${id}`);
      if (found.turns.length === 0) return setStatus("empty");
      if (found.config.selfReview) return setStatus("self");
      void generate(found);
    }, () => { if (live) setStatus("missing"); });
    return () => { live = false; };
  }, [id, generate, router]);

  if (status === "missing") {
    return (
      <div className="empty">
        <h2>This report was not found</h2>
        <p>Reports are stored in the browser that ran the interview.</p>
        <Link className="btn btn--primary" href="/history">See your history</Link>
      </div>
    );
  }
  if (status === "empty") {
    return (
      <div className="empty">
        <h2>{session?.conversation?.intro ? "Introduction practice" : "No answers to review"}</h2>
        <p>This interview ended before any scored question was answered.</p>
        {session && <ConversationReview session={session} />}
        <Link className="btn btn--primary" href="/setup">Start a new interview</Link>
      </div>
    );
  }
  if (status === "error") return <Notice error={error} onRetry={() => session && void generate(session)} />;
  if (status === "self" && session) return (
    <>
      {error !== undefined && <p role="alert" className="notice">Could not finish your review. Check browser storage and local test files, then try again.</p>}
      <SelfReview session={session} onFinish={(ratings) => void generate(session, ratings)} />
    </>
  );
  if (status === "loading" || status === "generating" || !session?.report) {
    return (
      <div role="status">
        <p className="page__sub" style={{ marginBottom: "var(--space-md)" }}>{status === "generating" ? "Reading your answers and writing your report. This takes up to a minute." : "Loading"}</p>
        <div className="skeleton" />
      </div>
    );
  }

  return (
    <>
      {saveStatus === "conflict" ? <p className="notice" role="alert">This interview changed or was deleted in another tab. Download this report to keep a copy.</p> : saveStatus !== "saved" && <div className="notice" role="alert">
        <p>Your report is open in this tab. Download a copy or free some browser storage before leaving.</p>
        <button type="button" className="btn" disabled={saveStatus === "pending"} onClick={() => void persist(session)}>Retry saving report</button>
      </div>}
      <FullReport session={session} report={session.report} onPracticeAgain={() => {
        if (session.defence || session.config.placement) {
          router.push("/practice?mode="+(session.defence?"defence":"placement")+"&repeat="+encodeURIComponent(session.id));
          return;
        }
        writeSetupDraft(practiceDraft(session));
        router.push("/setup");
      }} />
    </>
  );
}

function FullReport({ session, report, onPracticeAgain }: { session: Session; report: Report; onPracticeAgain: () => void }) {
  const { config, plan, turns, practiceActivity } = session;
  const hasRequirements = Boolean(plan.jobRequirements?.length);
  const scorecardRows = scorecard(session, hasRequirements);
  const weakest = scorecard(session).filter((item) => item.score !== undefined && item.score < 100)
    .sort((a, b) => (a.score ?? 100) - (b.score ?? 100))[0];
  const reached = report.questions.filter((q) => q.assessed);
  const points = reached.map((review) => {
    const index = plan.questions.findIndex((q) => q.id === review.id);
    return { label: `Q${index + 1}`, score: review.score, detail: plan.questions[index]?.competency };
  });
  const measured = turns.flatMap((t) => (t.metrics ? [t.metrics] : []));
  const delivery = summarizeDelivery(measured);
  const facing = measured.flatMap((m) => (m.facingRatio === undefined ? [] : [m.facingRatio]));
  const facingAverage = facing.length ? Math.round((facing.reduce((a, b) => a + b, 0) / facing.length) * 100) : null;

  // Collapsed questions would otherwise be left out of a printed report.
  useEffect(() => {
    const closed = new Set<HTMLDetailsElement>();
    const expand = () => document.querySelectorAll<HTMLDetailsElement>("details.review:not([open])").forEach((item) => {
      closed.add(item);
      item.open = true;
    });
    const restore = () => { closed.forEach((item) => { item.open = false; }); closed.clear(); };
    window.addEventListener("beforeprint", expand);
    window.addEventListener("afterprint", restore);
    return () => {
      window.removeEventListener("beforeprint", expand);
      window.removeEventListener("afterprint", restore);
    };
  }, []);

  const [pdf,setPdf]=useState<"idle"|"busy"|"error">("idle");
  async function download(format: "html" | "json" | "pdf") {
    if(format==="pdf"){
      setPdf("busy");
      try {
        const {reportPdf}=await import("@/lib/report-pdf");
        save(await reportPdf(session),format);
        setPdf("idle");
      }catch{setPdf("error");}
      return;
    }
    const file = format === "html"
      ? new Blob([reportHtml(session)], { type: "text/html;charset=utf-8" })
      : new Blob([JSON.stringify(session, null, 2)], { type: "application/json" });
    save(file,format);
  }
  function save(file:Blob,format:string){
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `hotseat-${config.role.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}-${new Date(session.createdAt).toISOString().slice(0, 10)}.${format}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <div className="page__head">
        <div>
          <h1>{config.role}</h1>
          {config.company && <p className="page__sub">{config.company} simulation</p>}
          <p className="page__sub">
            {session.practiceSetup?.panel?panels[session.practiceSetup.panel]:session.projectBrief ? "Project deep dive" : session.defence ? "Resume defence" : session.practiceSetup?.custom ? "Custom" : config.placement ? "Placement" : labelOf(INTERVIEW_TYPES, config.type)}{session.strict && " · Strict"}, {labelOf(DIFFICULTIES, config.difficulty)}, {new Date(session.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn" disabled={pdf==="busy"} onClick={()=>void download("pdf")}>{pdf==="busy"?"Preparing PDF…":"Download PDF"}</button>
          {pdf==="error"&&<p role="alert">PDF export failed. Use Print or save PDF.</p>}
          <button type="button" className="btn" onClick={() => window.print()}>Print or save PDF</button>
          <button type="button" className="btn" onClick={() => download("html")}>Download report</button>
          <button type="button" className="btn" onClick={() => download("json")}>Download data</button>
          <button type="button" className="btn btn--primary" onClick={onPracticeAgain}>Practise again</button>
        </div>
      </div>

      <section className="section">
        <div className="score">
          <span className="figure" data-testid="overall">{report.overall}</span>
          <span className="score__verdict">{report.verdict}</span>
        </div>
        <p style={{ marginTop: "var(--space-sm)" }}>{report.summary}</p>
        {weakest && <div className="practice-context">
          <p>Lowest assessed skill · <strong>{weakest.label}</strong> · {weakest.score}/100</p>
          <div className="btn-row"><SkillPractice session={session} skill={weakest.label} /></div>
        </div>}
        <p className="field__help export-note">The PDF and HTML reports include feedback that may quote you. The JSON data file includes full answers and any saved resume profile. Neither includes recordings.</p>
        {reached.length < plan.questions.length && <p className="field__help" style={{ marginTop: "var(--space-xs)" }}>Scored on the {reached.length} of {plan.questions.length} questions you reached. Partial round · Excluded from readiness averages.</p>}
      </section>

      <ConversationReview session={session} />
      <section className="section" aria-labelledby="curve-head">
        <h2 id="curve-head">Score by question</h2>
        <p className="section__note">Each point is one question out of 100. Follow-ups count toward their question.</p>
        <HeatCurve points={points} caption={`Scores by question: ${points.map((p) => `${p.label} ${p.score}`).join(", ")}`} />
      </section>

      {(report.strengths.length > 0 || report.improvements.length > 0) && (
        <section className="section split">
          {report.strengths.length > 0 && (
            <div>
              <h2>What worked</h2>
              <ul className="list">{report.strengths.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          )}
          {report.improvements.length > 0 && (
            <div>
              <h2>What to fix</h2>
              <ul className="list">{report.improvements.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          )}
        </section>
      )}

      {scorecardRows.length > 0 && (
        <section className="section" aria-labelledby="scorecard-head">
          <h2 id="scorecard-head">{hasRequirements ? "Job scorecard" : "Role scorecard"}</h2>
          <p className="section__note">{hasRequirements ? "Selected requirements from your posting, scored from the answers that tested them." : "Each skill score reflects your assessed answers for that skill."}</p>
          <table className="rows">
            <thead><tr><th scope="col">{hasRequirements ? "Requirement" : "Skill"}</th><th scope="col">Score</th><th scope="col">Questions</th></tr></thead>
            <tbody>
              {scorecardRows.map((item) => (
                <tr key={item.key}>
                  <th scope="row">{item.label}</th>
                  <td>{item.score === undefined ? "Not assessed" : <span className="figure">{item.score}</span>}</td>
                  <td>
                    {item.questions.length === 0 ? "Not asked" : item.questions.map((question, index) => (
                      <span key={question.id}>
                        {index > 0 && ", "}
                        <a href={`#review-${question.number}`} aria-label={`Review question ${question.number}`} onClick={() => {
                          const review = document.getElementById(`review-${question.number}`);
                          if (review instanceof HTMLDetailsElement) review.open = true;
                        }}>Q{question.number}</a>
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {delivery && (
        <section className="section" aria-labelledby="delivery-head">
          <h2 id="delivery-head">How you sounded</h2>
          <p className="section__note">Measured from your recordings, not judged by AI, and not part of your score.</p>
          <dl className="stats">
            <div><dt>Pace</dt><dd><span className="figure">{delivery.wordsPerMinute}</span> <small>words a minute. {paceNote(delivery.wordsPerMinute)}</small></dd></div>
            <div><dt>Filler words</dt><dd><span className="figure">{delivery.fillersPerMinute}</span> <small>a minute</small></dd></div>
            <div><dt>Longest pause</dt><dd><span className="figure">{delivery.longestPauseSec}</span> <small>seconds</small></dd></div>
            {facingAverage !== null && <div><dt>Facing the camera</dt><dd><span className="figure">{facingAverage}%</span> <small>of samples, an estimate from head position</small></dd></div>}
          </dl>
        </section>
      )}

      {practiceActivity && (
        <section className="section" aria-labelledby="activity-head">
          <h2 id="activity-head">Practice activity</h2>
          <p className="section__note">Use these cues to review your session. They can reflect normal movement or camera conditions and carry no score penalty.</p>
          <dl className="stats">
            <div><dt>Tab switches</dt><dd className="figure" data-testid="tab-switches">{practiceActivity.tabHidden ?? 0}</dd></div>
            {practiceActivity.cameraChecked && (["headTurned", "faceMissing", "multipleFaces"] as const).map((cue) => (
              <div key={cue}><dt>{CAMERA_CUE_LABELS[cue]}</dt><dd className="figure">{practiceActivity[cue] ?? 0}</dd></div>
            ))}
          </dl>
          {!practiceActivity.cameraChecked && <p className="field__help">No camera samples were captured.</p>}
        </section>
      )}

      <section className="section" aria-labelledby="questions-head">
        <h2 id="questions-head" style={{ marginBottom: "var(--space-md)" }}>Question by question</h2>
        <p className="section__note noprint"><Link href="/practice?mode=review">Retry weak answers</Link> · <Link href="/practice?mode=review&filter=saved">See bookmarks</Link></p>
        {plan.questions.map((question, index) => {
          const review = report.questions.find((q) => q.id === question.id);
          const exchange = turns.filter((t) => t.questionId === question.id);
          return (
            <details id={`review-${index + 1}`} className="review" key={question.id} open={index === 0}>
              <summary>
                <span>{index + 1}. {question.question}</span>
                {review?.assessed ? (
                  <span className="scorecell"><span className={`heat-key heat-${heatStep(review.score)}`} /><span className="figure">{review.score}</span></span>
                ) : <span className="field__help">Not reached</span>}
              </summary>
              <div className="review__body">
                <div className="btn-row noprint">
                  <Bookmark id={reviewId(session.id, question.id)} />
                  {review?.assessed && <Link className="btn" href={reviewLink(reviewId(session.id, question.id))}>Retry this question</Link>}
                </div>
                {question.jobRequirement && <div><p className="review__label">Job requirement</p><p>{question.jobRequirement}</p></div>}
                {question.signals.length > 0 && <div><p className="review__label">What a strong answer covers</p><ul className="list">{question.signals.map((signal, i) => <li key={i}>{signal}</li>)}</ul></div>}
                {exchange.map((turn) => <TurnBlock key={turn.id} turn={turn} sessionId={session.id} moments={review?.moments?.filter((moment) => moment.turnId === turn.id) ?? []} />)}
                {review?.whatWorked && <div><p className="review__label">{session.config.placement && taskForQuestion(question.id) ? "Local tests" : "What worked"}</p><p>{review.whatWorked}</p></div>}
                {review?.whatToImprove && <div><p className="review__label">What to improve</p><p>{review.whatToImprove}</p></div>}
                {review?.betterAnswer && <div><p className="review__label">A stronger answer</p><p>{review.betterAnswer}</p></div>}
              </div>
            </details>
          );
        })}
      </section>

      {session.courseId && (
        <section className="section" aria-labelledby="course-head">
          <h2 id="course-head">Back to your course</h2>
          {session.reopened?.length ? (
            <>
              <p className="section__note">These answers were weak, so the skills behind them are due for review again.</p>
              <ul className="list" data-testid="reopened">{session.reopened.map((name) => <li key={name}>{name}</li>)}</ul>
            </>
          ) : <p className="section__note">No skill needs reviewing after this interview.</p>}
          <div className="btn-row" style={{ marginTop: "var(--space-md)" }}>
            <Link className="btn" href={`/learn/${session.courseId}`}>Open your course</Link>
          </div>
        </section>
      )}

      {report.nextSteps.length > 0 && (
        <section className="section">
          <h2>This week</h2>
          <ul className="list">{report.nextSteps.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
      )}
    </>
  );
}
