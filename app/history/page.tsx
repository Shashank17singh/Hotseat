"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { HeatCurve } from "@/components/HeatCurve";
import { TopBar } from "@/components/TopBar";
import { DIFFICULTIES, difficultyOf, labelOf, INTERVIEW_TYPES } from "@/lib/catalog";
import { heatStep } from "@/lib/score";
import { deleteSession, listSessions, SessionConflict } from "@/lib/storage";
import type { Session } from "@/lib/types";
import { currentCode, lastSyncIssue, syncedProgress } from "@/lib/sync";
import type { Summary } from "@/lib/summaries";
import { Readiness } from "./Readiness";
import { Preparation } from "./Preparation";
import { SkillProgress } from "./SkillProgress";

const shortDate = (time: number) => new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export default function HistoryPage() {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [synced, setSynced] = useState<Summary[] | null>(null);
  const [issue, setIssue] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    listSessions().then(setSessions, () => setFailed(true));
    let active = true;
    if (currentCode()) syncedProgress().then((rows) => {
      if (active) {
        setSynced(rows);
        setIssue(lastSyncIssue() ?? "");
      }
    }, (error) => { if (active) setIssue(error.message); });
    return () => { active = false; };
  }, []);

  async function remove(session: Session) {
    try { await deleteSession(session); }
    catch (err) { setIssue(err instanceof SessionConflict ? "This interview changed in another tab. Reload History before deleting it." : "Could not delete this interview. Check sync and browser storage, then retry."); return; }
    setSynced((rows) => rows?.filter((s) => s.id !== session.id) ?? null);
    setIssue("");
    setConfirming(null);
    setSessions((list) => list?.filter((s) => s.id !== session.id) ?? null);
  }

  const localIds = new Set(sessions?.map((s) => s.id));
  const extras = (synced ?? []).filter((s) => !localIds.has(s.id));
  const scored = [
    ...(sessions ?? []).flatMap((s) => s.report && s.report.questions.every(q=>q.assessed) && !s.config.selfReview
      ? [{ createdAt: s.createdAt, config: s.config, score: s.report.overall }] : []),
    ...extras.flatMap((s) => s.kind === "interview" && (!s.coverage||s.coverage.assessed===s.coverage.total) && !s.config.selfReview
      ? [{ createdAt: s.date, config: s.config, score: s.overall }] : []),
  ].sort((a, b) => a.createdAt - b.createdAt);

  return (
    <>
      <TopBar />
      <main id="main" className="page">
        <div className="page__head">
          <div>
            <h1>History</h1>
            <p className="field__help"><Link href="/practice?mode=review">Retry weak answers</Link> · <Link href="/practice?mode=review&filter=due">Due today</Link> · <Link href="/practice?mode=review&filter=saved">Bookmarks</Link></p>
            <p className="page__sub">{synced ? "Progress sync is on. Full reports stay on the original device." : "Full reports are kept in this browser."}</p>
          </div>
        </div>

        {failed && <div className="notice" role="alert">Your history could not be opened. Private browsing can block local storage.</div>}
        {!failed && sessions === null && <div className="skeleton" role="status" aria-label="Loading history" />}
        {issue && <p role="alert" className="notice">{issue} <Link href="/settings">Check settings</Link></p>}
        {sessions && <Preparation sessions={sessions}/>}
        {sessions?.length === 0 && !extras.length && (
          <div className="empty">
            <h2>No interviews yet</h2>
            <p>Finish one and its score and report will appear here.</p>
            <Link className="btn btn--primary" href="/setup">Start your first interview</Link>
          </div>
        )}

        {sessions && <Readiness sessions={sessions} synced={synced ?? []} />}

        {scored.length >= 2 && (
          <section className="section" aria-labelledby="trend-head">
            <h2 id="trend-head">AI scores over time</h2>
            <p className="section__note">The table below holds the same scores. Compare interviews at the same difficulty for a fair read.</p>
            <HeatCurve
              caption={`Overall scores over time: ${scored.map((s) => `${shortDate(s.createdAt)} ${s.score}`).join(", ")}`}
              points={scored.map((s) => ({ label: shortDate(s.createdAt), score: s.score, detail: `${s.config.role}, ${labelOf(DIFFICULTIES, s.config.difficulty)}` }))}
            />
          </section>
        )}

        {!!extras.length && sessions && (
          <section className="section" aria-labelledby="synced-head">
            <h2 id="synced-head">Synced progress</h2>
            <p className="section__note">Interview summaries from other devices and progress across your courses.</p>
            <ul className="list">
              {extras.map((item) => <li key={item.id}>
                {shortDate(item.date)} · {item.kind === "course" ?
                  <><strong>{item.title}</strong> · {item.ready} of {item.total} skills ready</> :
                  <><strong>{item.config.role}</strong> · {labelOf(DIFFICULTIES, item.config.difficulty)} · {item.overall}/100{item.config.selfReview && " · Self-rated"}
                    <p className="field__help">{item.skills.map((skill) => skill.label + " " + skill.score + "/100").join(" · ")}</p></>}
              </li>)}
            </ul>
          </section>
        )}
        {sessions && <SkillProgress sessions={sessions} />}

        {sessions && sessions.length > 0 && (
          <table className="rows">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Role</th>
                <th scope="col" className="hide-narrow">Type</th>
                <th scope="col">Difficulty</th>
                <th scope="col">Score</th>
                <th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((session) => {
                const href = session.status === "in_progress" ? `/interview?id=${session.id}` : `/report/${session.id}`;
                const difficulty = difficultyOf(session.config.difficulty);
                return (
                  <tr key={session.id}>
                    <td>{shortDate(session.createdAt)}</td>
                    <td><Link href={href}>{session.config.role}</Link>
                      {session.config.company && <p className="field__help">{session.config.company}</p>}
                      {session.strict && <p className="field__help">Strict · {session.timeLimitMinutes} min</p>}
                      {session.report && session.report.questions.some(q=>!q.assessed) && <p className="field__help">Partial · {session.report.questions.filter(q=>q.assessed).length} of {session.plan.questions.length} scored</p>}
                      {session.config.selfReview && <p className="field__help">Self-rated</p>}
                    </td>
                    <td className="hide-narrow">{session.projectBrief ? "Project deep dive" : session.defence ? "Resume defence" : session.practiceSetup?.custom ? "Custom" : session.config.placement ? "Placement" : labelOf(INTERVIEW_TYPES, session.config.type)}</td>
                    <td><span className="scorecell"><span className={`heat-key heat-${difficulty.heat}`} />{difficulty.label}</span></td>
                    <td>
                      {session.report ? (
                        <span className="scorecell"><span className={`heat-key heat-${heatStep(session.report.overall)}`} /><span className="figure">{session.report.overall}</span></span>
                      ) : session.status === "in_progress" ? "In progress" : "Report pending"}
                    </td>
                    <td>
                      {confirming === session.id ? (
                        <span className="btn-row">
                          <button type="button" className="btn btn--danger" onClick={() => void remove(session)}>Delete</button>
                          <button type="button" className="btn" onClick={() => setConfirming(null)}>Keep</button>
                        </span>
                      ) : (
                        <button type="button" className="textlink" onClick={() => setConfirming(session.id)}>Delete</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </main>
    </>
  );
}
