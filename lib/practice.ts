import { buildReport } from "./score";
import { deviceModeOf } from "./types";
import type { InterviewConfig, InterviewPlan, Session, TurnReply, TurnRequest } from "./types";

// Illustrative business problems, independent of any employer's interview process.
export const SIMULATIONS = [
  { name: "Amazon", scenario: "A delivery promise is slipping during a seasonal surge. Protect customer trust while balancing cost and speed." },
  { name: "Google", scenario: "A search change improves relevance for frequent users but hurts first-time visitors. Decide how to measure and roll it out." },
  { name: "Microsoft", scenario: "An enterprise customer needs an accessible collaboration feature before a rollout. Balance compatibility and delivery risk." },
  { name: "Netflix", scenario: "A streaming product loses viewers on slow connections. Choose between playback improvements and new discovery features." },
  { name: "Stripe", scenario: "Merchants report failed checkouts after a release. Restore payment reliability and explain the impact to customers." },
  { name: "Flipkart", scenario: "A flash sale is driving cancellations and support tickets. Coordinate a response across sellers, logistics and product teams." },
  { name: "Zomato", scenario: "Food orders arrive late in a new market. Balance restaurant capacity, delivery times and customer expectations." },
  { name: "TCS", scenario: "A client needs a legacy workflow migrated without interrupting daily operations. Manage scope changes and the handover." },
] as const;

export function companyScenario(company?: string) {
  return SIMULATIONS.find((item) => item.name.toLowerCase() === company?.trim().toLowerCase())?.scenario;
}

const cases: Record<string, string> = {
  "Software Engineer": "An update made the app faster for most users, but a small group can no longer save their work.",
  "Frontend Engineer": "Customers on older phones abandon checkout after a redesign. Desktop conversion has stayed flat.",
  "Backend Engineer": "After a billing release, some customers see two invoices for a single order. The issue only appears during peak traffic.",
  "Full Stack Engineer": "Customers see a confirmation screen, but support cannot find their orders in the dashboard.",
  "Mobile Engineer": "A release improved startup time, but users on older devices report crashes when opening a notification.",
  "DevOps / SRE": "A service still meets its monthly uptime target, but customers are reporting short outages every afternoon.",
  "QA / Test Engineer": "The automated suite passes, yet support can reproduce a checkout defect on two devices the day before release.",
  "Security Engineer": "A review finds that former contractors still appear on several access lists. Operations needs an orderly review without disrupting current staff.",
  "Data Scientist": "A churn model performs well on historical data, but the retention campaign built around it has made little difference.",
  "Data Analyst": "Sales and finance report different monthly revenue figures. Leadership needs one reliable number before tomorrow’s review.",
  "Data Engineer": "A daily pipeline now finishes on time, but some customers are missing from the most recent dashboard.",
  "Machine Learning Engineer": "A recommendation model improved offline accuracy but doubled serving latency after rollout.",
  "Product Manager": "New signups have grown while week-one retention has dropped. You have one sprint to decide what to change.",
  "Product Designer": "Users complete the onboarding flow in moderated tests but often abandon it when signing up alone.",
  "Business Analyst": "Two departments disagree on what counts as a completed order. The next reporting release depends on a single definition.",
  "Project Manager": "A supplier has slipped by three weeks. The launch date is fixed and the team cannot add headcount.",
  "Marketing Manager": "A campaign doubled lead volume while sales reports fewer qualified conversations.",
  "Sales Representative": "A key prospect likes your proposal but wants a large discount before signing this quarter.",
  "Customer Success Manager": "A large account has stopped using a core feature and is considering cancellation ahead of renewal.",
  "Finance Analyst": "Operating costs came in above forecast despite slower hiring. Leadership needs a revised forecast by Friday.",
  "HR Generalist": "New hires complete onboarding on time but managers say they still need substantial help after three months.",
  "Management Consultant": "A client is adding stores and growing revenue, yet profit per location continues to fall.",
};

// Each case has an opening decision, a fact available on request and a change of circumstances.
const caseDetails: Record<string, [opening: string, evidence: string, development: string]> = {
  "Software Engineer": [
    "How would you isolate the save failure without risking more lost work?",
    "The failed saves have normal response times. Support has two affected account IDs.",
    "Support just confirmed that retrying a save can overwrite a more recent edit.",
  ],
  "Frontend Engineer": [
    "Where would you start looking for the point at which mobile shoppers drop out?",
    "The drop is concentrated between entering an address and seeing the payment form.",
    "A large promotion starts tonight and the previous checkout is still available.",
  ],
  "Backend Engineer": [
    "How would you tell whether we issued two invoices or processed the order twice?",
    "Both invoices reference the same order. The payments team sees only one charge.",
    "A second region has reported duplicates and support wants to pause all billing.",
  ],
  "Full Stack Engineer": [
    "Walk me through how you would trace one missing order from checkout to the dashboard.",
    "The confirmation page has an order number. Support can find that number in the payment export.",
    "Sales wants to resend every missing order before the warehouse closes.",
  ],
  "Mobile Engineer": [
    "How would you reproduce a crash that only happens when a notification opens the app?",
    "The crash reports come from devices with little free memory and the app closed.",
    "An important notification campaign goes out tomorrow and a store review takes two days.",
  ],
  "DevOps / SRE": [
    "How would you investigate the gap between our uptime figures and the outages people report?",
    "The status page checks one region. Most complaints come from another time zone.",
    "A large customer needs a mitigation before this afternoon’s peak.",
  ],
  "QA / Test Engineer": [
    "How would you decide whether the checkout defect should block tomorrow’s release?",
    "Both devices use saved addresses. Neither appears in our automated device matrix.",
    "The release also contains a separate fix that support urgently needs.",
  ],
  "Security Engineer": [
    "How would you establish which contractor accounts still need access?",
    "The directory and HR records use different identifiers. Managers can confirm assignments.",
    "One of the teams has a deadline today and its manager is unavailable.",
  ],
  "Data Scientist": [
    "How would you separate a problem with the churn model from a problem with the campaign?",
    "Some high-risk customers never received the offer. The campaign team kept a control group.",
    "Marketing wants to double the offer before results from the control group arrive.",
  ],
  "Data Analyst": [
    "Where would you start reconciling the two revenue figures?",
    "Both reports matched last quarter. The gap appeared in the first week of this quarter.",
    "Finance needs a figure in thirty minutes, and one regional export is still missing.",
  ],
  "Data Engineer": [
    "How would you locate the stage where those customer records disappear?",
    "The source count looks normal. Only customers created yesterday seem to be missing.",
    "A full backfill would delay today’s customer reports by four hours.",
  ],
  "Machine Learning Engineer": [
    "How would you isolate the source of the extra recommendation latency?",
    "Median latency barely moved, but the slowest requests take four times longer.",
    "The new recommendations are already driving more purchases on desktop.",
  ],
  "Product Manager": [
    "What would you check before deciding that the product has a retention problem?",
    "Most new signups came from a partner campaign launched last month.",
    "The partner offers to double traffic next week if we commit today.",
  ],
  "Product Designer": [
    "How would you find out where people get stuck without a moderator?",
    "Most drop-offs happen at identity verification. Test participants used sample documents.",
    "Compliance says the verification step must stay in the flow.",
  ],
  "Business Analyst": [
    "How would you surface the difference between the two definitions of a completed order?",
    "Operations counts dispatched orders. Finance counts orders after the returns window.",
    "Leadership wants one headline metric in tomorrow’s report.",
  ],
  "Project Manager": [
    "How would you find which parts of the launch actually depend on the late supplier?",
    "Two workstreams share the supplier. Only one has a contractual launch date.",
    "A replacement supplier can deliver half of the order on time at a premium.",
  ],
  "Marketing Manager": [
    "Where would you look for the reason lead quality fell?",
    "The campaign added a new channel. Sales also changed its qualification criteria.",
    "The channel renewal is due today and sales has time to review only fifty leads.",
  ],
  "Sales Representative": [
    "How would you find out what is behind the discount request?",
    "The sponsor likes the proposal. Procurement joined the conversation yesterday.",
    "The buyer will sign a longer contract if the price comes down this week.",
  ],
  "Customer Success Manager": [
    "How would you open the renewal conversation with an account that stopped using a key feature?",
    "The customer recently reorganised. Your original champion moved to a different team.",
    "Their new sponsor has asked for a smaller plan before the renewal call.",
  ],
  "Finance Analyst": [
    "How would you break down the spending variance before revising the forecast?",
    "Headcount is below plan. Contractor invoices and software spend are above plan.",
    "A vendor has offered an annual discount if we commit before Friday.",
  ],
  "HR Generalist": [
    "How would you investigate why completed onboarding has not translated into independent work?",
    "The reports come from two departments that use the same training materials.",
    "The next cohort starts on Monday and managers have no extra mentoring hours.",
  ],
  "Management Consultant": [
    "How would you test whether the new stores are driving the fall in profit per location?",
    "The newest stores are smaller, with higher rent per square metre.",
    "The client has forty-eight hours to decide on three new leases.",
  ],
  Amazon: ["Where would you look for the source of late deliveries?", "Orders leave the warehouse on time but two delivery routes miss their targets.", "The carrier offers extra capacity at twice the usual price."],
  Google: ["How would you explain the difference in search performance for new and returning users?", "The decline is largest on first visits from mobile devices.", "The launch review has been moved up to tomorrow morning."],
  Microsoft: ["How would you determine which accessibility issues could block the rollout?", "The customer uses two versions of the desktop client.", "The older client cannot receive a patch before launch."],
  Netflix: ["How would you quantify the impact of playback delays on viewing?", "Abandonment peaks before the first frame on slow connections.", "A premiere this weekend will double peak traffic."],
  Stripe: ["How would you establish which checkouts failed after the release?", "Most failed transactions involve returning customers.", "A major merchant is considering disabling checkout for the day."],
  Flipkart: ["How would you find out what triggered the jump in cancellations?", "A few sellers account for most of the new support requests.", "The next sale starts in six hours and operations has limited capacity."],
  Zomato: ["Where would you look first for the cause of the delivery delays?", "Restaurant preparation time varies significantly by neighbourhood.", "Rain is forecast for the busiest evening of the week."],
  TCS: ["How would you identify the riskiest part of the workflow migration?", "One of the daily reports still depends on a manual handoff.", "The client needs an extra report before accepting the migration."],
};

function roleCase(role: string) {
  const title = role.trim().toLowerCase();
  return Object.keys(cases).find((key) => title.includes(key.toLowerCase()));
}

function caseFor(config: InterviewConfig) {
  const company = SIMULATIONS.find((item) => item.name.toLowerCase() === config.company?.trim().toLowerCase());
  if (config.companyContext && config.companyContext !== company?.scenario) return undefined;
  const key = company?.name ?? roleCase(config.role);
  return key ? caseDetails[key] : undefined;
}

export function clarificationOptions(config: InterviewConfig, code: boolean) {
  const evidence = config.selfReview && caseFor(config)?.[1];
  return [
    ...(evidence ? [{ ask: "What do we know so far?", answer: evidence }] : []),
    { ask: "Can I make assumptions?", answer: code
      ? "Yes. State your assumptions about the inputs and tell me how you would handle anything outside that range."
      : "Yes. Tell me what you’re assuming. If a detail would change your decision, walk me through both possibilities." },
    { ask: "How much detail would you like?", answer: config.seniority === "lead" || config.seniority === "senior"
      ? "Give me your recommendation first. Then explain the trade-off and how you’d get the people involved on board."
      : "One concrete example is enough. Talk me through your own reasoning as you go." },
    { ask: "Can I use a project example?", answer: config.seniority === "student"
      ? "Absolutely. A class project, internship or personal project is fine. Tell me which part you owned."
      : "Yes, a comparable project is fine. Keep any confidential details anonymous and explain how the example applies here." },
  ];
}

export function practiceScenario(config: InterviewConfig) {
  const role = roleCase(config.role);
  return config.companyContext || companyScenario(config.company) || (role && cases[role])
    || "Your team has missed an important customer commitment. You need to find the cause and present a recovery plan by Friday.";
}

export function practiceDraft(session: Session, focusSkill?: string) {
  const { config } = session;
  return {
    ...config, focusSkill: focusSkill ?? config.focusSkill ?? "", company: config.company ?? "",
    companyContext: config.companyContext ?? "", jobDescription: config.jobDescription ?? "",
    profile: config.selfReview ? undefined : session.profile, deviceMode: deviceModeOf(session),
    selfReview: Boolean(config.selfReview), trackActivity: false,
    questionCount: focusSkill ? 3 : config.questionCount,
  };
}

const exercises = [
  ["Problem solving", "What would you investigate first, and how would you narrow down the cause?", "I named a likely cause and a way to test it."],
  ["Prioritisation", "You have one week and limited help. What would you tackle first and what would you postpone?", "I explained my priorities and what I would postpone."],
  ["Communication", "A stakeholder disagrees with your approach. What would you say, and what could change your mind?", "I addressed an objection and named evidence that could change my mind."],
  ["Decision making", "Describe two viable approaches. Which one would you choose and what would you give up?", "I compared alternatives and explained a trade-off."],
  ["Ownership", "Describe a similar problem you faced. What did you personally do and what happened afterwards?", "I separated my contribution from the team's work."],
  ["Quality", "What could fail after your proposed change? How would you spot it early and respond?", "I identified a failure and a recovery step."],
  ["Collaboration", "Who would you involve, and how would you keep work moving if a dependency slipped?", "I described ownership, dependencies and a backup plan."],
  ["Measurement", "How would you show whether your approach worked a month later?", "I gave a baseline, a target and a timeframe."],
  ["Learning", "Tell me about feedback that changed how you work. What did you do differently afterwards?", "I described a change I made in response to feedback."],
  ["Conflict resolution", "Tell me about a time you and a colleague disagreed on a decision that mattered. How did it end?", "I explained both positions and how we reached a decision."],
  ["Role knowledge", "Pick a tool or method you rely on. When would you deliberately choose something else?", "I explained a limitation of my preferred method."],
  ["Customer focus", "Which person affected by this problem would you want to speak to first? What would you ask?", "I identified an affected person and a question that tests an assumption."],
  ["Estimation", "I need to give the team a delivery date today. How would you estimate the work with what we know?", "I broke down the estimate and explained its uncertainty."],
  ["Judgement", "A colleague suggests leaving a negative finding out of the update. How would you handle that conversation?", "I addressed the concern and kept the update accurate."],
  ["Resilience", "Tell me about a project that missed its goal. When did you realise it was off course?", "I named an early warning and explained how I responded."],
  ["Mentoring", "You’re handing this work to someone new. How would you help them make the next decision independently?", "I described what I would teach and how I would check understanding."],
  ["Evidence", "Two sources point to different conclusions. How would you decide which one to trust?", "I tested the sources against a relevant independent check."],
  ["Executive communication", "Imagine I’m the director and I have thirty seconds. What do you recommend I do about this situation?", "I led with a recommendation and explained the business impact."],
  ["Motivation", "What part of this job would stretch you most, and why do you want to take it on?", "I connected a development goal to a specific responsibility."],
  ["First 90 days", "If you joined us next week, what would you want to learn before choosing your first project?", "I named a learning priority and how it would inform a decision."],
] as const;

const order = {
  mixed: [0, 1, 2, 3, 4, 5, 6, 7], behavioral: [4, 2, 6, 1, 3, 0, 5, 7],
  technical: [0, 5, 3, 7, 1, 4, 6, 2], system_design: [3, 5, 7, 0, 1, 6, 2, 4],
  screening: [4, 6, 2, 1, 0, 3, 7, 5],
};

const longOrder = {
  mixed: [4, 8, 10, 0, 1, 3, 2, 5, 7, 9, 14, 6, 13, 17, 19, 11, 12, 16, 15, 18],
  behavioral: [4, 9, 8, 14, 0, 2, 6, 13, 15, 18, 11, 1, 3, 7, 19, 10, 5, 16, 12, 17],
  technical: [4, 10, 0, 5, 16, 3, 7, 12, 1, 2, 13, 6, 14, 8, 17, 9, 11, 15, 18, 19],
  system_design: [4, 10, 0, 3, 5, 7, 1, 12, 16, 6, 2, 13, 11, 14, 17, 9, 8, 15, 18, 19],
  screening: [4, 18, 8, 9, 0, 6, 2, 14, 11, 19, 1, 10, 3, 13, 15, 16, 12, 5, 7, 17],
};

export function guidedPlan(config: InterviewConfig, avoid: string[]): InterviewPlan {
  const { role, company, focusSkill } = config;
  const scenario = practiceScenario(config);
  const details = caseFor(config);
  const long = config.questionCount >= 10;
  const sequence = long ? longOrder[config.type] : order[config.type];
  const questions = sequence.map((i) => {
    const [skill, generic, criterion] = exercises[i];
    let task: string = generic;
    if (i === 0 && details) task = details[0];
    if (i === 1 && details) task = details[2] + " What takes priority now, and what can wait?";
    if (i === 4 && config.type === "screening") task = `What experience best prepared you for this ${role} role?`;
    else if (i === 4 && long) task = config.seniority === "student"
      ? "Pick a project from your studies or an internship. What was your part in it?"
      : "Walk me through a recent piece of work you’re proud of. What were you personally responsible for?";
    if (i === 10 && long) task = `What tool or method would you bring to this ${role} role, and where would it fall short?`;
    if (i === 3 && config.type === "system_design") task = "Walk me through your design. Which trade-off would be hardest to undo?";
    const competency = focusSkill || skill;
    return {
      id: `q${i + 1}`, competency, question: focusSkill ? `Thinking about ${focusSkill.toLowerCase()}, ${task[0].toLowerCase()}${task.slice(1)}` : task,
      hint: `Use a specific example of ${competency.toLowerCase()} and explain why your approach fits this situation.`,
      signals: [criterion, `I connected my example to ${competency.toLowerCase()}.`, "I explained my reasoning.", "I described an observable result or how to measure it."],
      answerFormat: "spoken" as const,
    };
  });
  if (!long) questions.sort((a, b) => Number(avoid.includes(a.question)) - Number(avoid.includes(b.question)));
  if (long && config.questionCount < questions.length) {
    const ending = questions.findIndex(q => q.id === "q20");
    if (ending >= config.questionCount) questions.splice(config.questionCount - 1, 0, ...questions.splice(ending, 1));
  }
  const welcome = {
    friendly: "Hi, I’m Maya. It’s good to meet you. Take a moment to think out loud with me.",
    neutral: "Hi, I’m Maya. Thanks for joining me.",
    tough: "I’m Maya. I’ll ask you to defend your decisions today.",
  }[config.persona];
  const context = `For the ${role} role${company ? ` at ${company}` : ""}, let’s work through a case.`;
  const full = long ? welcome + " I’d like to start with your experience before we work through a case." : config.companyContext && !details
    ? `${welcome} Here is your practice scenario. ${scenario}`
    : `${welcome} ${context} ${scenario}`;
  const greeting = full.length <= 400 ? full : `${welcome} Take a moment to read the practice scenario in your interview details.`;
  return { greeting, questions: questions.slice(0, config.questionCount) };
}

const probes = [
  ["Which alternative explanation would you rule out first?", "What evidence would make you change your diagnosis?"],
  ["What would make you bring the deferred work forward?", "Who would be most affected by that delay?"],
  ["How would you check that the stakeholder actually agreed?", "What would you say if they pushed back again?"],
  ["What would have to change for the other option to win?", "Which risk would you accept with that choice?"],
  ["How much of that result came from your own contribution?", "What changed as a result of your work?"],
  ["Where would you set the threshold for rolling back?", "Which failure would a routine test miss?"],
  ["How would you keep the other team accountable?", "Who would own the decision if the teams disagreed?"],
  ["How did you choose that baseline?", "What would you measure in the first week?"],
  ["How did you check whether the change stuck?", "What made the feedback difficult to hear?"],
  ["How did you verify the outcome together?", "Which part of the other person’s argument did you accept?"],
  ["How did you measure that limitation?", "What would be your second choice?"],
  ["What would make that sample misleading?", "How would you reach someone who stopped using the service?"],
  ["Which part of your estimate has the widest range?", "Which dependency worries you most?"],
  ["How would you put that finding in context?", "What would you do if your manager agreed with the colleague?"],
  ["How early could you have spotted that gap?", "What would you do sooner next time?"],
  ["What would tell you they were ready?", "How would you respond if they chose a different approach?"],
  ["How would you reconcile the definitions behind those numbers?", "Could both sources be right?"],
  ["Which number should I remember from your update?", "What decision do you need from me today?"],
  ["How would you track your progress?", "What have you already done to close that gap?"],
  ["Why that milestone rather than an earlier one?", "Who would you meet in your first week?"],
];

// Keep personal data and arbitrary transcript text out of synthesized replies.
const answerCues: [RegExp, string][] = [
  [/\b(?:don['’]?t know|not sure|no idea|unsure|stuck)\b/i, "Let’s start small. What’s the first thing you’d want to find out?"],
  [/\brefunds?\b/i, "How would you handle a refund that falls in a different month from the sale?"],
  [/\bdashboards?\b/i, "What did people do differently after seeing the dashboard?"],
  [/\b(?:logs?|logging|traces?)\b/i, "What would you expect to see in the logs if your explanation is right?"],
  [/\b(?:roll[ -]?back|revert)\b/i, "After a rollback, how would you check whether anyone was still affected?"],
  [/\b(?:a\/b|split test|control group|experiment)\b/i, "What result would convince you to stop the experiment early?"],
  [/\b(?:retry|retries|idempoten\w*)\b/i, "What if the original request succeeded, but the retry arrived before the response?"],
  [/\b(?:cache|caching)\b/i, "Where could stale data in the cache change the outcome?"],
  [/\b(?:sql|join|queries|query)\b/i, "How would you check that your query counts each record exactly once?"],
  [/\b(?:interviews?|surveys?|user research)\b/i, "Whose perspective might you miss with that research?"],
  [/\b(?:discount|discounting)\b/i, "How would you defend the margin if the next customer asked for the same discount?"],
  [/\b(?:escalate|escalation)\b/i, "What would you try yourself before escalating?"],
  [/\b(?:delegate|delegating|assigned)\b/i, "How would you know when to step in without taking the work back?"],
  [/\b(?:pilot|phased rollout|canary)\b/i, "Which group would you include first, and why that group?"],
  [/\b(?:automate|automation)\b/i, "What part of that process still needs human judgement?"],
  [/\b(?:cohorts?|segments?)\b/i, "What would you do if two customer groups showed opposite trends?"],
  [/\b(?:deadlines?|postpone|delay)\b/i, "What would you protect if the deadline moved forward by a week?"],
  [/\b(?:stakeholder|manager|director)s?\b/i, "What would you say if the decision maker pushed back on your recommendation?"],
];

const challenges = [
  "Your first explanation turns out to be wrong. Where do you look next?",
  "Your team just lost half its capacity. What would you cut?",
  "I’m the person who disagrees. What would you say to me right now?",
  "The cheaper option just became twice as expensive. Does your choice change?",
  "Looking back, what would you personally do differently?",
  "The first warning arrives out of hours. Who acts on it?",
  "The other team says no. What can you deliver without them?",
  "The headline number improved but customer complaints rose. What would you trust?",
  "Your new approach works for you but slows everyone else down. What changes?",
  "You still disagree and the decision is due today. How do you resolve it?",
  "Your preferred tool is unavailable. How do you proceed?",
  "Customers say one thing and do another. How would you explain the gap?",
  "Your estimate has doubled overnight. How do you break the news?",
  "The report goes out in five minutes. What do you do now?",
  "The same problem surfaces again. What would you change this time?",
  "The handover has to happen today. What do you cover first?",
  "Neither source can be checked in time. What can you responsibly say?",
  "I cannot approve the whole proposal. What is the smallest useful commitment?",
  "That responsibility is changing. What would keep you interested?",
  "Your first assignment changes on day two. What do you keep from your plan?",
];

export function guidedReply(request: TurnRequest): TurnReply {
  const { config, exchange, earlier, nextQuestion, allowFollowUp } = request;
  const answer = exchange.at(-1)?.answer ?? "";
  const topic = Math.max(0, exercises.findIndex(([, , point]) => request.signals.includes(point)));
  const asked = new Set([...earlier.map((t) => t.question), ...exchange.map((t) => t.prompt)]);
  const cue = answerCues.find(([pattern, text]) => pattern.test(answer) && !asked.has(text))?.[1];
  const metric = /\d/.test(answer);
  const fallback = topic === 4 && /\bwe\b/i.test(answer) && !/\bI\b/i.test(answer)
    ? "Which decision in that example was yours to make?" : probes[topic][metric ? 0 : 1];
  const pressure = config.difficulty === "hard" || config.difficulty === "bar_raiser";
  const first = exchange.length === 1;
  const challenge = challenges[topic];
  const expand = pressure && exchange.length === 2 && (config.persona === "tough" || config.difficulty === "bar_raiser");
  const specific = /\b(?:because|instead|so that|rather than|compared with)\b/i.test(answer) && /\d+(?:\.\d+)?\s*(?:%|percent|hours?|days?|weeks?)\b/i.test(answer);
  const probe = first ? cue ?? fallback : challenge;
  const needsProbe = config.questionCount < 10 || pressure || cue || [0, 3, 4, 7, 9, 16].includes(topic);
  const follow = allowFollowUp && needsProbe && config.difficulty !== "easy" && !asked.has(probe)
    && ((first && (pressure || !specific || config.persona === "tough")) || expand);
  const tone = config.persona;
  let acknowledgement = "";
  if (follow && first && !cue) {
    if (tone === "friendly") acknowledgement = "Take a moment to think this through.";
    if (tone === "tough") acknowledgement = "Let’s test that.";
  } else if (!follow && nextQuestion && !earlier.length) {
    acknowledgement = tone === "friendly" ? "Thanks for walking me through that." :
      tone === "tough" ? "Let’s change the constraints." : "Let’s take that a step further.";
  }
  return { action: follow ? "follow_up" : "next", acknowledgement, followUp: follow ? probe : "", nextQuestion: "", nextHint: "", nextSignals: [] };
}

export type SelfRatings = Record<string, number[]>;

export function guidedReport(session: Session, ratings: SelfRatings) {
  const questions = session.plan.questions.map(({ id, signals }) => {
    const selected = ratings[id] ?? [];
    const covered = signals.filter((_, index) => selected.includes(index));
    const missing = signals.filter((_, index) => !selected.includes(index));
    return {
      id, score: Math.round(100 * covered.length / Math.max(1, signals.length)),
      whatWorked: covered.join(" "), whatToImprove: missing.length ? `Next time, check this point again. “${missing[0]}”` : "Try a harder example next time.",
      betterAnswer: "",
    };
  });
  const report = buildReport({
    summary: "Each checked point contributes an equal share of your self-rating. A hint costs five points per question. Skipped questions count as zero.",
    strengths: [], improvements: [], competencies: [], questions, nextSteps: [],
  }, session.plan.questions, session.turns);
  return { ...report, verdict: "Self-assessment" };
}
