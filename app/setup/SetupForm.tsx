"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { DIFFICULTIES, INTERVIEW_TYPES, PERSONAS, QUESTION_COUNTS, ROLE_GROUPS, SENIORITIES, estimatedMinutes } from "@/lib/catalog";
import type { Difficulty, InterviewType, Persona, Seniority } from "@/lib/catalog";
import { createPlan } from "@/lib/api-client";
import { focusSkills } from "@/lib/learn";
import { syncedProgress } from "@/lib/sync";
import type { Summary } from "@/lib/summaries";
import { suggestedFocus } from "@/lib/progress";
import { listSessions, loadCourse, pastInterviewContext, readPersonalKey, readSettings, readSetupDraft, saveSession, writeSetupDraft } from "@/lib/storage";
import { AI_PROVIDERS, isAIProvider, keyProblem, usesBrowserCaptions } from "@/lib/ai-access";
import type { AIProvider } from "@/lib/ai-access";
import { companyScenario, guidedPlan, SIMULATIONS } from "@/lib/practice";
import { deviceModeOf, LIMITS } from "@/lib/types";
import type { DeviceMode, InterviewConfig, ResumeProfile, Session } from "@/lib/types";
import { Notice } from "@/components/Notice";
import { ResumeInput } from "@/components/ResumeInput";
import { DeviceCheck, SpeakerTest } from "./DeviceCheck";

type Form = {
  role: string;
  seniority: Seniority;
  type: InterviewType;
  difficulty: Difficulty;
  persona: Persona;
  questionCount: number;
  company: string;
  companyContext: string;
  focusSkill: string;
  selfReview: boolean;
  jobDescription: string;
  trackActivity: boolean;
  deviceMode: DeviceMode;
};

const DEFAULTS: Form = {
  role: "",
  seniority: "junior",
  type: "mixed",
  difficulty: "medium",
  persona: "neutral",
  questionCount: 15,
  company: "",
  companyContext: "",
  focusSkill: "",
  selfReview: false,
  jobDescription: "",
  trackActivity: false,
  deviceMode: "camera",
};

const ALL_ROLES: string[] = ROLE_GROUPS.flatMap((group) => [...group.roles]);

export function SetupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState<Form>(DEFAULTS);
  const [profile, setProfile] = useState<ResumeProfile | undefined>();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<unknown>();
  const [roleError, setRoleError] = useState(false);
  const [skillError, setSkillError] = useState(false);
  const reviewChosen = useRef(false);
  const [access, setAccess] = useState<"unknown" | "local" | "keyless" | "text" | "cloud" | AIProvider>("unknown");
  const [focus, setFocus] = useState<{ courseId: string; skills: { id: string; name: string }[] } | undefined>();
  const restored = useRef(false);
  const courseId = params.get("course");
  const [synced, setSynced] = useState<Summary[]>([]);
  const [practiceHistory, setPracticeHistory] = useState<Session[]>([]);
  const selfReview = !courseId && form.selfReview;
  const typed = !selfReview && (access === "local" || access === "text");
  const [guidedDevice, setGuidedDevice] = useState<DeviceMode>("typed");
  const device = selfReview ? guidedDevice : form.deviceMode;
  const preset = SIMULATIONS.find((item) => item.name.toLowerCase() === form.company.trim().toLowerCase());

  useEffect(() => {
    const personal = readPersonalKey();
    if (personal) {
      // The provider is available only after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAccess(keyProblem(personal) ? "keyless" : personal.provider);
      return;
    }
    let live = true;
    fetch("/api/health").then((response) => response.json()).then((info) => {
      if (!live) return;
      setAccess(info.local ? "local" : !info.serverKey ? "keyless" : info.transcription === false ? "text" : "cloud");
      if (info.serverKey === false && !reviewChosen.current && !courseId) {
        setForm((current) => ({ ...current, selfReview: true }));
      }
    }).catch(() => undefined);
    return () => { live = false; };
  }, [courseId]);

  useEffect(() => {
    const draft = readSetupDraft<Form & { profile?: ResumeProfile; audioOnly?: boolean }>();
    const role = params.get("role");
    const difficulty = params.get("difficulty") as Difficulty | null;
    const { profile: savedProfile, ...fields } = draft;
    // Restoring a sessionStorage draft has to wait for the client, so it cannot be initial state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm((current) => ({
      ...current,
      ...fields,
      ...(params.get("review") === "ai" ? { selfReview: false } : {}),
      ...(courseId ? { questionCount: 3 } : {}),
      deviceMode: deviceModeOf(fields),
      ...(courseId || (role && role !== fields.role) ? { focusSkill: "" } : {}),
      ...(role ? { role } : {}),
      ...(difficulty && DIFFICULTIES.some((d) => d.id === difficulty) ? { difficulty } : {}),
    }));
    setProfile(savedProfile);
    restored.current = true;

    if (!courseId) return;
    let live = true;
    loadCourse(courseId).then((course) => {
      if (!live || !course) return;
      const { role: courseRole, seniority, jobDescription, profile: courseProfile } = course.request;
      setForm((current) => ({ ...current, seniority, role: courseRole ?? current.role, jobDescription: jobDescription ?? current.jobDescription }));
      setProfile(courseProfile);
      setFocus({ courseId, skills: focusSkills(course, Date.now()) });
    }, () => undefined);
    return () => { live = false; };
  }, [params, courseId]);

  useEffect(() => {
    if (restored.current) writeSetupDraft({ ...form, profile });
  }, [form, profile]);

  useEffect(() => {
    if (courseId || readSettings().suggestFocusSkills !== true) return;
    let active = true;
    syncedProgress().then((rows) => { if (active) setSynced(rows); }, () => undefined);
    listSessions().then((sessions) => {
      if (active) setPracticeHistory(sessions);
    }, () => undefined);
    return () => { active = false; };
  }, [courseId]);

  const recommendation = !courseId && !form.focusSkill.trim()
    ? suggestedFocus(practiceHistory, { ...form, selfReview }, synced)
    : undefined;

  const update = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const selectDevice = (value: DeviceMode) => selfReview ? setGuidedDevice(value) : update("deviceMode", value);

  async function start() {
    if (starting) return;
    if (form.role.trim().length < 2 || form.role.trim().length > LIMITS.roleChars) {
      setRoleError(true);
      document.getElementById("role")?.focus();
      return;
    }
    setRoleError(false);
    if (!courseId && form.focusSkill.trim().length === 1) {
      setSkillError(true);
      document.getElementById("focus-skill")?.focus();
      return;
    }
    reviewChosen.current = true;
    setStarting(true);
    setStartError(undefined);
    const config: InterviewConfig = {
      role: form.role.trim(),
      seniority: form.seniority,
      type: form.type,
      difficulty: form.difficulty,
      persona: form.persona,
      questionCount: form.questionCount,
      company: form.company.trim() || undefined,
      companyContext: form.company.trim() ? form.companyContext.trim() || companyScenario(form.company) : undefined,
      focusSkill: !courseId && form.focusSkill.trim().length >= 2 ? form.focusSkill.trim() : undefined,
      jobDescription: selfReview ? undefined : form.jobDescription.trim() || undefined,
      selfReview: selfReview || undefined,
    };
    try {
      const history = await pastInterviewContext(config.role, selfReview);
      const plan = selfReview ? guidedPlan(config, history.avoid) : await createPlan(config, profile, history, focus?.skills);
      const now = Date.now();
      const session: Session = {
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        config,
        profile: selfReview ? undefined : profile,
        plan,
        turns: [],
        status: "in_progress",
        courseId: focus?.courseId,
        deviceMode: typed ? "typed" : device,
        ...(form.trackActivity ? { practiceActivity: {} } : {}),
      };
      await saveSession(session);
      router.push(`/interview?id=${session.id}`);
    } catch (error) {
      setStartError(error);
      setStarting(false);
    }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); void start(); }} noValidate>
      {!courseId && (
        <section className="section" aria-labelledby="review-head">
          <h2 id="review-head">Choose your feedback</h2>
          <fieldset className="choices choices--row" disabled={starting}>
            <legend>Review method</legend>
            <div className="choice">
              <input type="radio" name="review" id="review-ai" checked={!selfReview} onChange={() => { reviewChosen.current = true; update("selfReview", false); setStartError(undefined); }} />
              <label htmlFor="review-ai"><span className="choice__title">AI interview</span><span className="choice__detail">Adaptive questions, feedback and scoring.</span></label>
            </div>
            <div className="choice">
              <input type="radio" name="review" id="review-self" checked={selfReview} onChange={() => { reviewChosen.current = true; update("selfReview", true); setStartError(undefined); }} />
              <label htmlFor="review-self"><span className="choice__title">Guided practice</span><span className="choice__detail">Rehearse aloud or type. Rate your own answers without an API key.</span></label>
            </div>
          </fieldset>
          {selfReview && <p className="field__help">Built-in exercises and a checklist run in your browser. Self-ratings have their own history.{" "}
            {access === "keyless" && <Link href="/settings#key-head">Add a personal API key for AI feedback</Link>}
          </p>}
          {!selfReview && access === "local" && <p className="field__help">The interview uses a model running on the Hotseat server. Answers are typed.</p>}
        </section>
      )}
      {!selfReview && <p className={access === "keyless" ? "notice notice--info" : "section__note"}>
        {access === "keyless" ? "AI access is unavailable. Add a personal key or choose guided practice." :
          isAIProvider(access) ? `Using your ${AI_PROVIDERS[access].name} key.` : "You can use your own Groq, Gemini, OpenAI or Claude key."}{" "}
        <Link href="/settings#key-head">{isAIProvider(access) ? "Change provider" : "Set up a personal key"}</Link>
      </p>}
      {focus && (
        <div className="notice notice--info" data-testid="focus">
          <span>This interview tests your course, shakiest skills first: {focus.skills.map((skill) => skill.name).join(", ")}. Weak answers go back to the course for review.</span>
        </div>
      )}

      {!selfReview && <section className="section" aria-labelledby="resume-head">
        <h2 id="resume-head">Your resume</h2>
        <p className="section__note">Optional. With it, the interviewer asks about your actual projects. PDF, DOCX or TXT, up to 4 MB.</p>

        <ResumeInput profile={profile} onChange={setProfile} />
      </section>}

      <section className="section" aria-labelledby="role-head">
        <h2 id="role-head">The role</h2>
        <p className="section__note">Choose a preset or enter your own job title.</p>
        <div className="grid-2">
          <div className="field">
            <label className="field__label" htmlFor="role-preset">Choose a preset role</label>
            <select
              id="role-preset" className="input"
              value={ALL_ROLES.includes(form.role) ? form.role : ""}
              onChange={(event) => {
                update("role", event.target.value);
                setRoleError(false);
                if (!event.target.value) document.getElementById("role")?.focus();
              }}
            >
              <option value="">Enter a custom role</option>
              {ROLE_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.roles.map((role) => <option key={role} value={role}>{role}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="role">Role you are applying for</label>
            <input
              id="role" className="input" autoComplete="off" required maxLength={LIMITS.roleChars}
              aria-invalid={roleError} aria-describedby={roleError ? "role-error" : undefined}
              value={form.role} onChange={(event) => { update("role", event.target.value); setRoleError(false); }} placeholder="Backend Engineer"
            />
            {roleError && <p id="role-error" className="field__help" style={{ color: "var(--color-error)" }}>{form.role.trim().length > LIMITS.roleChars ? `Use ${LIMITS.roleChars} characters or fewer.` : "Enter the role so the questions fit it."}</p>}
          </div>
        </div>
        <div className="grid-2" style={{ marginTop: "var(--space-md)" }}>
          <div className="field">
            <label className="field__label" htmlFor="seniority">Level</label>
            <select id="seniority" className="input" value={form.seniority} onChange={(event) => update("seniority", event.target.value as Seniority)}>
              {SENIORITIES.map((level) => <option key={level.id} value={level.id}>{level.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="simulation">Company simulation</label>
            <select id="simulation" className="input" value={preset?.name ?? ""} onChange={(event) => setForm((f) => ({ ...f, company: event.target.value, companyContext: companyScenario(event.target.value) ?? "" }))}>
              <option value="">General or custom company</option>
              {SIMULATIONS.map(({ name }) => <option key={name}>{name}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="company">Company (optional)</label>
          <input id="company" className="input" maxLength={120} autoComplete="organization" value={form.company} onChange={(event) => setForm((f) => ({ ...f, company: event.target.value, companyContext: companyScenario(event.target.value) ?? "" }))} />
        </div>
        {form.company.trim() && <div className="field">
          <label className="field__label" htmlFor="scenario">Practice scenario</label>
          <textarea id="scenario" className="input" maxLength={500} value={form.companyContext} onChange={(event) => update("companyContext", event.target.value)} placeholder={preset?.scenario || "Describe a product, customer problem or business decision."} />
          <p className="field__help">Illustrative scenarios only. Employers have no role in creating or scoring these interviews.</p>
        </div>}
        {!courseId && <div className="field">
          <label className="field__label" htmlFor="focus-skill">Focus skill (optional)</label>
          <input id="focus-skill" className="input" maxLength={60} aria-invalid={skillError} aria-describedby="focus-help" value={form.focusSkill} onChange={(event) => { update("focusSkill", event.target.value); setSkillError(false); }} placeholder="For example, stakeholder communication" />
          <p className="field__help" id="focus-help">{skillError ? "Use at least two characters or leave this blank." : "Leave blank for a full interview. Add a skill to practise it across every question."}</p>
          {recommendation && (
            <div className="notice notice--info">
              <p><strong>Suggested practice: {recommendation.label}</strong></p>
              <p>Average score {Math.round(recommendation.average)}/100 across {recommendation.count} recent comparable interviews.</p>
              <button type="button" className="btn" onClick={() => {
                setForm((current) => ({ ...current, focusSkill: recommendation.label, questionCount: 3 }));
                setSkillError(false);
                document.getElementById("focus-skill")?.focus();
              }}>Use for a 3-question drill</button>
            </div>
          )}
        </div>}
        {!selfReview && <div className="field">
          <label className="field__label" htmlFor="jd">Job description (optional)</label>
          <textarea id="jd" className="input" maxLength={LIMITS.jobDescriptionChars} value={form.jobDescription} onChange={(event) => update("jobDescription", event.target.value)} placeholder="Paste the posting to target its requirements." />
        </div>}
      </section>

      <section className="section" aria-labelledby="format-head">
        <h2 id="format-head">The format</h2>
        <p className="section__note">{selfReview ? "Easy skips follow-ups. Higher levels ask you to explain your decisions and respond to new constraints." : "Difficulty sets the questions, how hard the follow-ups press and the time target."}</p>
        <fieldset className="choices choices--row">
          <legend>Difficulty</legend>
          {DIFFICULTIES.map((level) => (
            <div className="choice" key={level.id}>
              <input type="radio" name="difficulty" id={`difficulty-${level.id}`} checked={form.difficulty === level.id} onChange={() => update("difficulty", level.id)} />
              <label htmlFor={`difficulty-${level.id}`}>
                <span className={`heat-key heat-${level.heat}`} />
                <span className="choice__title">{level.label}</span>
                <span className="choice__detail">{selfReview && level.id === "easy" ? "Warm-up questions without follow-ups" : level.detail}</span>
              </label>
            </div>
          ))}
        </fieldset>
        <fieldset className="choices choices--three" style={{ marginTop: "var(--space-lg)" }}>
          <legend>Interview type</legend>
          {INTERVIEW_TYPES.map((type) => (
            <div className="choice" key={type.id}>
              <input type="radio" name="type" id={`type-${type.id}`} checked={form.type === type.id} onChange={() => update("type", type.id)} />
              <label htmlFor={`type-${type.id}`}>
                <span className="choice__title">{type.label}</span>
                <span className="choice__detail">{type.detail}</span>
              </label>
            </div>
          ))}
        </fieldset>
        <div className="grid-2" style={{ marginTop: "var(--space-lg)" }}>
          <fieldset className="choices choices--tight">
            <legend>Interviewer</legend>
            {PERSONAS.map((persona) => (
              <div className="choice" key={persona.id}>
                <input type="radio" name="persona" id={`persona-${persona.id}`} checked={form.persona === persona.id} onChange={() => update("persona", persona.id)} />
                <label htmlFor={`persona-${persona.id}`}><span className="choice__title">{persona.label}</span></label>
              </div>
            ))}
          </fieldset>
          <fieldset className="choices choices--tight choices--count">
            <legend>Questions</legend>
            {QUESTION_COUNTS.map((count) => (
              <div className="choice" key={count}>
                <input type="radio" name="count" id={`count-${count}`} checked={form.questionCount === count} onChange={() => update("questionCount", count)} />
                <label htmlFor={`count-${count}`}><span className="choice__title">{count}</span></label>
              </div>
            ))}
          </fieldset>
        </div>
        <p className="field__help">Rounds of 10 or more include an introduction and closing Q&amp;A by default. You can change this in the lobby. Follow-ups don’t count toward the total.</p>
      </section>

      <section className="section" aria-labelledby="device-head">
        <h2 id="device-head">How you’ll answer</h2>
        <p className="field__help">The first speaker test or spoken interview downloads Maya’s English (India) voice automatically (about 52 MB). You can turn off spoken questions in <Link href="/settings#room-head">Settings</Link>.</p>
        {typed ? <><p className="section__note">Type your answers. Spoken questions and replay work without camera or microphone access.</p><SpeakerTest /></> : <>
        <p className="section__note">{selfReview || (isAIProvider(access) && usesBrowserCaptions(access)) ? "Voice rehearsal uses your browser’s caption service, which may process audio online. If captions are unavailable, listen back and type your answer." : "You can type in any mode. Spoken questions and replay work in all three."}</p>
        <fieldset className="choices choices--row" disabled={starting} style={{ marginBottom: "var(--space-md)" }}>
          <legend>Interview devices</legend>
          <div className="choice">
            <input type="radio" name="device-mode" id="device-camera" checked={device === "camera"} onChange={() => selectDevice("camera")} />
            <label htmlFor="device-camera"><span className="choice__title">Microphone and camera</span><span className="choice__detail">Video stays in this browser.</span></label>
          </div>
          <div className="choice">
            <input type="radio" name="device-mode" id="device-mic" checked={device === "microphone"} onChange={() => selectDevice("microphone")} />
            <label htmlFor="device-mic"><span className="choice__title">Microphone only</span><span className="choice__detail">Camera stays off throughout the interview.</span></label>
          </div>
          <div className="choice">
            <input type="radio" name="device-mode" id="device-typed" checked={device === "typed"} onChange={() => selectDevice("typed")} />
            <label htmlFor="device-typed"><span className="choice__title">Typed answers only</span><span className="choice__detail">No microphone or camera access.</span></label>
          </div>
        </fieldset>
        {device === "typed" ? <SpeakerTest /> : <DeviceCheck key={device} audioOnly={device === "microphone"} />}
        </>}
        <div className="field" style={{ marginTop: "var(--space-md)" }}>
          <label className="field__label">
            <input
              type="checkbox" checked={form.trackActivity} disabled={starting} aria-describedby="practice-activity-help"
              onChange={(event) => update("trackActivity", event.target.checked)}
            />{" "}Track practice activity
          </label>
          <p className="field__help" id="practice-activity-help">
            {!typed && device === "camera" ? "Logs tab switches and, with your camera on, sustained changes in head position or faces in view." : "Logs tab switches only."}{" "}
            Cues stay in this browser and carry no score penalty.
          </p>
        </div>
      </section>

      {startError !== undefined && <Notice error={startError} onRetry={() => void start()} />}

      <div className="summary-bar">
        <p>{form.role.trim() || "No role yet"} · {form.questionCount} main questions · About {estimatedMinutes(form.questionCount, form.difficulty, form.questionCount >= 10)} min</p>
        <button type="submit" className="btn btn--primary btn--large" aria-busy={starting} disabled={starting}>
          {starting ? "Preparing questions" : "Start interview"}
        </button>
      </div>
    </form>
  );
}
