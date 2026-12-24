import { useEffect, useRef, useState } from "react";
import { DIFFICULTIES, INTERVIEW_TYPES, SENIORITIES, labelOf } from "@/lib/catalog";
import type { Session } from "@/lib/types";
import { clarificationOptions, practiceScenario } from "@/lib/practice";

const icons = {
  mic: "M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1 M12 18v4 M9 22h6",
  video: "M4 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M16 10l6-4v12l-6-4",
  captions: "M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2z M10 10a3 3 0 1 0 0 4 M18 10a3 3 0 1 0 0 4",
  replay: "M3 9a9 9 0 1 1 1 9 M3 4v5h5 M11 9l5 3-5 3z",
  ask: "M6 18H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7l-5 4v-4ZM7 10h10M7 14h6",
  hint: "M9 17c0-4-4-4-4-8a7 7 0 1 1 14 0c0 4-4 4-4 8z M10 21h4",
  end: "M2 14q0-6 10-6t10 6v1q0 1-1 1h-4q-1 0-1-1v-3a11 11 0 0 0-8 0v3q0 1-1 1H3q-1 0-1-1z",
  next: "M4 12h15 M13 5l7 7-7 7",
  type: "M2 5h20v14H2z M6 9h.2 M10 9h.2 M14 9h.2 M18 9h.2 M6 12h.2 M10 12h.2 M14 12h.2 M18 12h.2 M8 15h8",
  clock: "M12 2a10 10 0 1 1-.01 0 M12 6v6l4 2",
  pause: "M8 5v14 M16 5v14",
  skip: "M5 5l10 7-10 7z M19 5v14",
};

export function Icon({ name, off = false }: { name: keyof typeof icons; off?: boolean }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[name]} />{off && <path d="M2 2l20 20" />}
  </svg>;
}

export function MayaReply({ session }: { session: Session }) {
  const latest = session.clarifications?.at(-1);
  if (!latest || latest.turnId !== session.turns.at(-1)?.id) return null;
  return <section className="maya-reply" aria-label="Maya’s reply" aria-live="polite">
    <p>{latest.ask}</p>
    <strong>Maya</strong> {latest.answer}
  </section>;
}

export function AskMaya({ session, code, onAsk, onOpen, disabled }: {
  session: Session; code: boolean; onAsk: (ask: string, answer: string) => void; onOpen: () => void; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return <div className="ask-maya" onKeyDown={(e) => { if (e.key === "Escape" && open) close(); }}>
    <button type="button" className="btn" ref={trigger} aria-expanded={open} aria-controls="clarifications"
      onClick={() => { if (!open) onOpen(); setOpen(!open); }} disabled={disabled}><Icon name="ask" />Ask Maya</button>
    <div id="clarifications" hidden={!open}>
      <p>Choose a question. Clarifications don’t affect your score.</p>
      {clarificationOptions(session.config, code).map(({ ask, answer }) => (
        <button className="btn" type="button" key={ask} disabled={disabled} onClick={() => {
          close();
          onAsk(ask, answer);
        }}>{ask}</button>
      ))}
    </div>
    {!open && <MayaReply session={session} />}
  </div>;
}

export function RecordingPreview({ blob, hold }: { blob: Blob; hold: () => void }) {
  const player = useRef<HTMLMediaElement | null>(null);
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (player.current) player.current.src = url;
    if (link.current) link.current.href = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const Media = blob.type.startsWith("video") ? "video" : "audio";
  return <div className="take-review">
    <Media ref={(el) => { player.current = el; }} playsInline controls preload="metadata" aria-label="Preview your answer" onPlay={hold} />
    <a className="textlink" ref={link} download={`hotseat-answer.${blob.type.includes("mp4") ? "mp4" : "webm"}`} onClick={hold}>Download recording</a>
  </div>;
}

export function Brief({ session, active, full }: { session: Session; active: boolean; full: boolean }) {
  const { config, plan, turns, conversation } = session;
  const current = conversation?.pending?.questionId ?? "round";
  const answers = turns.filter((item) => !item.skipped && (item.answer || item.code));
  return <div className="brief">
    {full && <ol className="round-plan" aria-label="Interview agenda">
      <li aria-current={active && current === "intro" ? "step" : undefined}><span>Introduction</span><small>1 min</small></li>
      <li aria-current={active && current === "round" ? "step" : undefined}><span>Role discussion</span><small>{plan.questions.length} questions</small></li>
      <li aria-current={active && current === "candidate" ? "step" : undefined}><span>Your questions</span><small>Up to 3</small></li>
    </ol>}
    <h2>{active ? "Interview details" : "Your interview"}</h2>
    <dl>
      <div><dt>Format</dt><dd>{session.projectBrief ? "Project deep dive" : session.defence ? "Resume defence" : session.practiceSetup?.custom ? "Custom" : config.placement ? "Placement" : labelOf(INTERVIEW_TYPES, config.type)}</dd></div>
      <div><dt>Level</dt><dd>{labelOf(SENIORITIES, config.seniority)}</dd></div>
      <div><dt>Difficulty</dt><dd>{labelOf(DIFFICULTIES, config.difficulty)}</dd></div>
      {!active && !full && <div><dt>Questions</dt><dd>{plan.questions.length}</dd></div>}
      {config.focusSkill && <div><dt>Focus</dt><dd>{config.focusSkill}</dd></div>}
    </dl>
    {(config.selfReview || config.companyContext) && <details open={!active && !full}><summary>Practice scenario</summary><p>{session.defence || session.practiceSetup?.custom ? plan.greeting : practiceScenario(config)}</p></details>}
    {(answers.length > 0 || conversation?.intro || conversation?.questions.length) ? <details>
      <summary>Conversation so far</summary>
      <div className="brief__history">
        {conversation?.intro && <p><strong>Your introduction</strong> {conversation.intro.answer}</p>}
        {answers.map((item) => <div key={item.id}>
        <p><strong>Maya</strong> {item.prompt}</p>
        {session.clarifications?.filter((c) => c.turnId === item.id).map((c) => (
          <div key={c.ask}><p><strong>You</strong> {c.ask}</p><p><strong>Maya</strong> {c.answer}</p></div>
        ))}
        <p><strong>You</strong> {item.answer}</p>
        {item.code && <pre className="code">{item.code}</pre>}
      </div>)}
        {conversation?.questions.map(({ turn, reply }) => <div key={turn.id}>
          <p><strong>You</strong> {turn.answer}</p><p><strong>Maya</strong> {reply}</p>
        </div>)}
      </div>
    </details> : null}
  </div>;
}
