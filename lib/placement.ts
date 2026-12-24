import { tailor, tracks, type Track } from "./rounds";
import type { InterviewPlan, PlannedQuestion, Session } from "./types";
import { tasks, type Task } from "./lab";

function coding(task: Task): PlannedQuestion {
  const sql = task.language === "sql";
  return {
    id: "campus-" + task.id, competency: sql ? "SQL" : "Data structures and algorithms",
    question: (sql ? "Write a SQL query. " : "Write a JavaScript function. ") + task.prompt,
    answerFormat: "code", hint: task.hint,
    signals: ["My code ran successfully.", "The output matched every provided case.",
      sql ? "I checked missing data and ties." : "I checked edge cases.", sql ? "I can explain how rows are selected." : "I can explain time and space complexity."],
  };
}

export type Level = "adaptive" | "easy" | "medium" | "hard";
export function roundLevel(level: Level, history: Session[], company: string | undefined, role: string, mix?: Mix, topics?: string[], panel?: NonNullable<Session["practiceSetup"]>["panel"]) {
  if (level !== "adaptive") return level;
  const recent = history.filter(s => s.config.placement && s.practiceSetup?.panel===panel &&
    (mix ? s.practiceSetup?.custom?.javascript===mix.javascript && s.practiceSetup.custom.sql===mix.sql &&
      (topics ? JSON.stringify(s.plan.questions.filter(q=>q.answerFormat!=="code").map(q=>q.competency))===JSON.stringify(topics)
       : JSON.stringify(s.practiceSetup.custom.topics)===JSON.stringify(mix.topics)) : !s.practiceSetup?.custom) && s.config.company === company &&
    s.config.role.trim().toLowerCase() === role.trim().toLowerCase() && s.status === "complete" &&
    s.report?.questions.filter(q => q.assessed).length === (mix ? mix.javascript+mix.sql+mix.topics.length : panel ? 5 : 15) && s.plan.questions.length===s.report.questions.length)
    .sort((a,b) => b.createdAt-a.createdAt).slice(0,3);
  if (!recent.length) return "medium";
  const mean = recent.reduce((sum,s) => sum + s.report!.overall,0) / recent.length;
  return mean < 50 ? "easy" : mean >= 80 ? "hard" : "medium";
}

const probes: Record<string,string> = {
  SQL:"How would you check the result on empty data and ties?",
  Testing:"Which boundary case might a passing test suite still miss?",
  Algorithms:"How would your time and space requirements change at ten times the input size?",
  Networking:"Which measurement would rule out your first hypothesis?",
  Virtualisation:"Which guest and host measurements would distinguish resource contention?",
  Support:"What evidence would you include when escalating the issue?",
  Communication:"How would you confirm both parties agreed on the outcome?",
  "Cloud computing":"How would you control cost without sacrificing reliability?",
  "Incident response":"Which signal would tell you the incident was resolved?",
  Databases:"How would you verify correctness on a realistic dataset?",
  Integration:"How would you validate your design if the other system changed?",
  Delivery:"Which acceptance check could delay the rollout?",
  "Object-oriented design":"How would you add a new requirement without changing existing clients?",
};
const challenges = [
  "What evidence would show your contribution made a difference?",
  "Which step becomes the bottleneck if traffic grows tenfold?",
  "How would you catch a similar issue before the next release?",
  "How would heavy write traffic affect your decision?",
  "Which requirement would force you to reconsider your design?",
  "How would you test your explanation without access to production?",
  "What could go wrong if another request arrived at the same time?",
  "What would you change if your budget were cut in half?",
  "What would happen if one downstream service stopped responding?",
  "Which metric would convince you to change your decision?",
  "What evidence would have changed your mind?",
  "Which risk would make you postpone the demo?",
  "How would you teach a teammate to avoid your first mistake?",
];

export function placementPlan(project: string, variant = 0, track: Track = "general", level: Exclude<Level,"adaptive"> = "medium"): InterviewPlan {
  const topic = project.trim() ? "your project " + project.trim().slice(0, 80) : "one project from your resume";
  const prompts = [
    ["Project ownership", "Walk me through " + topic + ". What did you personally build and who used it?", "Describe one feature you owned from request to release.", "I named the user and their problem.", "I separated my own work from the team’s work."],
    ["Architecture", "Trace one request through that project, from the user interface to the database and back.", "Use a single operation as your example.", "I named each component in order.", "I explained where data was validated."],
    ["Debugging", "What was the hardest bug in that project? How did you prove your fix worked?", "Start with the symptom and end with a regression test.", "I identified the root cause.", "I described a repeatable test."],
    ["Databases", "A table keeps growing and a search becomes slow. How would you decide whether an index would help?", "Think about query plans and write costs.", "I examined the query plan.", "I explained a cost of indexing."],
    ["Object-oriented design", "How would you design a notification service that supports email today and text messages later?", "Separate a common interface from delivery details.", "I identified an interface.", "I explained how to add a new channel."],
    ["Networking", "What happens between entering a website address and seeing the first page?", "Follow the domain lookup, connection and HTTP response.", "I explained DNS and connection setup.", "I described the request and response."],
    ["Operating systems", "Compare a process with a thread. What can go wrong when two threads update the same value?", "Consider shared memory and a lost update.", "I distinguished memory ownership.", "I described coordination between threads."],
    ["Cloud computing", "Traffic jumps during an exam registration window. How would you scale the application?", "Identify a bottleneck and a useful scaling metric.", "I connected demand to a scaling rule.", "I considered the database or another limit."],
    ["Web APIs", "A client retries a registration request after a timeout. How would you prevent a duplicate registration?", "Think about a unique request identifier and a database constraint.", "I explained why retries happen.", "I described how duplicate writes are prevented."],
    ["Deployment", "After a release, response times double. How would you investigate and decide whether to roll back?", "Compare current metrics with the last healthy version.", "I used evidence from logs or metrics.", "I stated a rollback condition."],
    ["Teamwork", "Tell me about a technical disagreement with a teammate. How did you reach a decision?", "Describe the alternatives and the evidence you compared.", "I represented both viewpoints.", "I explained the outcome."],
    ["Prioritisation", "Your team is behind schedule and a demo is tomorrow. What would you finish first?", "Choose a minimum useful scope and communicate the risks.", "I explained the trade-off.", "I said how I would update the team."],
    ["Learning", "Tell me about a tool you had to learn quickly. How did you know you could use it correctly?", "Give one real task and how you checked the result.", "I described a concrete learning step.", "I explained how I verified the result."],
  ];
  const choose = (language: Task["language"]) => {
    const options = tasks.filter((task) => task.language === language);
    const slot = variant % options.length;
    const offset = tracks[track][2];
    return coding(options[slot<3 ? (slot+offset)%3 : 3+(slot-3+offset)%(options.length-3)]);
  };
  const plan: InterviewPlan = {
    greeting: "Hi, I’m Maya. We’ll start with two coding exercises, then discuss your projects and technical decisions.",
    questions: [choose("javascript"), choose("sql"), ...prompts.map(([competency, question, hint, first, second], i) => ({
      id: "campus-" + (i + 3), competency, question, hint, answerFormat: "spoken" as const,
      signals: [first, second, "I used a specific example.", "I explained my reasoning clearly."],
    }))],
  };
  tailor(plan.questions, track, variant);
  for (const [i,q] of plan.questions.entries()) {
    if (level === "easy") {
      q.question += " " + q.hint;
      q.hint = "Work through a small example, then explain how you would check your answer.";
    } else if (level === "hard" && i >= 2) {
      const companyPrompt = track!=="general" && i>=6 && i<=9;
      const challenge = companyPrompt ? probes[q.competency] ?? "Which assumption would you test first, and what would change your approach?" : challenges[i-2];
      q.question += " " + challenge;
      q.signals.push("I addressed the additional constraint with a concrete example.");
    }
  }
  return plan;
}

export type Mix = NonNullable<NonNullable<Session["practiceSetup"]>["custom"]>;

export function customPlan(project:string,variant:number,track:Track,level:Exclude<Level,"adaptive">,mix:Mix):InterviewPlan {
  const base = placementPlan(project,variant,track,level);
  const count = mix.javascript+mix.sql+mix.topics.length;
  if (!Number.isInteger(variant) || variant<0 || ![mix.javascript,mix.sql].every(n=>Number.isInteger(n) && n>=0 && n<=10)
    || count<1 || count>20 || mix.topics.some(n=>!Number.isInteger(n) || n<2 || n>=base.questions.length)
    || new Set(mix.topics).size!==mix.topics.length) throw Error("Check your question selection.");
  function choose(language:"javascript"|"sql") {
    const options = tasks.filter(t=>t.language===language);
    return Array.from({length:mix[language]},(_,i)=>{
      const task = options[(variant*mix[language]+tracks[track][2]+i)%options.length];
      const q = coding(task);
      if (level==="easy") q.question+=" "+q.hint;
      return q;
    });
  }
  return {greeting:"Let’s begin your custom round. Take each question in order and explain your reasoning.",
    questions:[...choose("javascript"),...choose("sql"),...mix.topics.map(i=>base.questions[i])]};
}

// Pre-existing reports predate practiceSetup. Recover their preset from the first
// coding exercise, and project only from the known placement question template.
export function repeatSetup(session:Session,track:Track) {
  if (session.practiceSetup) {
    const {variant,custom,panel,fullBank}=session.practiceSetup;
    // Legacy automatic rounds rotated only three pairs.
    if (!custom && !panel && !fullBank && variant>=3) return {...session.practiceSetup,variant:variant%3};
    return session.practiceSetup;
  }
  const index = tasks.filter(t=>t.language==="javascript").findIndex(t=>"campus-"+t.id===session.plan.questions[0]?.id);
  const project = session.plan.questions[2]?.question.match(/^Walk me through your project (.+?)\. What did you personally build/)?.[1] ?? "";
  return {panel:undefined,variant:index<0?0:(index-tracks[track][2]+3)%3,project,custom:undefined};
}
