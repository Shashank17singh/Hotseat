import { percent, type Grades } from "./grading";
import { buildReport } from "./score";
import { advanced, questionKey } from "./difficulty";
import { practiceRetries } from "./retry-questions";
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

type Case = [opening: string, evidence: string, development: string, hard?: string, bar?: string];
const caseDetails: Record<string, Case> = {
  "Software Engineer": [
    "How would you isolate the save failure without risking more lost work?",
    "The failed saves have normal response times. Support has two affected account IDs.",
    "Support just confirmed that retrying a save can overwrite a more recent edit.",
    "Two tabs can save different edits to the same record. How would you prevent silent data loss without blocking everyone else’s saves?",
    "Offline edits arrive a day late, and older clients overwrite whole records. How would you ship conflict detection without losing edits during the transition?",
  ],
  "Frontend Engineer": [
    "Where would you start looking for the point at which mobile shoppers drop out?",
    "The drop is concentrated between entering an address and seeing the payment form.",
    "A large promotion starts tonight and the previous checkout is still available.",
    "Older phones stall after address entry, but lab tests look fine. How would you distinguish a rendering delay from a network failure on real devices?",
    "Removing address validation restores checkout speed but doubles failed deliveries. What would you ship on low-end phones, and which result would stop the rollout?",
  ],
  "Backend Engineer": [
    "How would you tell whether we issued two invoices or processed the order twice?",
    "Both invoices reference the same order. The payments team sees only one charge.",
    "A second region has reported duplicates and support wants to pause all billing.",
    "A worker crashes after saving an invoice but before acknowledging the job. How would you make replay safe without losing valid invoices?",
    "Two regions can issue invoices for the same order while disconnected. Which guarantee would you relax to prevent duplicates, and how would you reconcile orders after recovery?",
  ],
  "Full Stack Engineer": [
    "Walk me through how you would trace one missing order from checkout to the dashboard.",
    "The confirmation page has an order number. Support can find that number in the payment export.",
    "Sales wants to resend every missing order before the warehouse closes.",
    "Payment succeeds but the dashboard sometimes misses the order. How would you distinguish a stale view from a missing write without charging anyone twice?",
    "The warehouse acts on order events before the dashboard catches up, and events can arrive out of order. How would you recover missing orders without shipping twice?",
  ],
  "Mobile Engineer": [
    "How would you reproduce a crash that only happens when a notification opens the app?",
    "The crash reports come from devices with little free memory and the app closed.",
    "An important notification campaign goes out tomorrow and a store review takes two days.",
    "Crash reports stop before startup completes. How would you separate memory pressure from a broken notification payload without a new release?",
    "A remote fix only loads after the crash, and old notifications remain on devices for days. How would you limit harm today and verify recovery among users who cannot reopen the app?",
  ],
  "DevOps / SRE": [
    "How would you investigate the gap between our uptime figures and the outages people report?",
    "The status page checks one region. Most complaints come from another time zone.",
    "A large customer needs a mitigation before this afternoon’s peak.",
    "One-minute probes stay green during ten-second outages. What would you measure to separate a regional fault from a shared dependency failure?",
    "Failover takes 45 seconds and the backup can carry only 60% of peak traffic. Under what conditions would you divert traffic, and which requests would you shed?",
  ],
  "QA / Test Engineer": [
    "How would you decide whether the checkout defect should block tomorrow’s release?",
    "Both devices use saved addresses. Neither appears in our automated device matrix.",
    "The release also contains a separate fix that support urgently needs.",
    "You have one hour with an affected device. How would you isolate a saved-address bug from a device-specific failure before deciding whether to ship?",
    "Delaying the release leaves a known payment error live, but shipping may lose orders on two devices. With no reliable device counts, what evidence would justify either call?",
  ],
  "Security Engineer": [
    "How would you establish which contractor accounts still need access?",
    "The directory and HR records use different identifiers. Managers can confirm assignments.",
    "One of the teams has a deadline today and its manager is unavailable.",
    "HR and directory records disagree, and removing the wrong access could interrupt operations. How would you resolve uncertain matches while keeping an audit trail?",
    "A third of the records have no reliable owner, and an audit closes tomorrow. What temporary access policy would you defend, and what would trigger an exception review?",
  ],
  "Data Scientist": [
    "How would you separate a problem with the churn model from a problem with the campaign?",
    "Some high-risk customers never received the offer. The campaign team kept a control group.",
    "Marketing wants to double the offer before results from the control group arrive.",
    "Some customers never received the retention offer. How would you separate poor targeting from an ineffective offer without introducing selection bias?",
    "High-risk customers redeem more offers but stay no longer than controls, and treatment leaks across households. How would you estimate incremental profit before renewing the campaign?",
  ],
  "Data Analyst": [
    "Where would you start reconciling the two revenue figures?",
    "Both reports matched last quarter. The gap appeared in the first week of this quarter.",
    "Finance needs a figure in thirty minutes, and one regional export is still missing.",
    "Refunds post a month after the original sales. How would you isolate timing differences from missing transactions without double-counting either?",
    "Both teams reconcile to cash, yet their revenue figures differ by 8% after a refund policy change. Which figure would you defend today, and how would you bound the possible error?",
  ],
  "Data Engineer": [
    "How would you locate the stage where those customer records disappear?",
    "The source count looks normal. Only customers created yesterday seem to be missing.",
    "A full backfill would delay today’s customer reports by four hours.",
    "Late arrivals share timestamps with rows already processed. How would you recover missing customers without duplicating records or rerunning the whole pipeline?",
    "Some source records changed after the last checkpoint, and a full replay misses the reporting deadline. How would you publish a consistent snapshot and prove the later correction is complete?",
  ],
  "Machine Learning Engineer": [
    "How would you isolate the source of the extra recommendation latency?",
    "Median latency barely moved, but the slowest requests take four times longer.",
    "The new recommendations are already driving more purchases on desktop.",
    "Median latency barely changed while the slowest requests took four times longer. How would you separate feature lookup delays from model inference under load?",
    "A faster fallback serves the hardest requests and changes the data used for retraining. How would you meet a 100 ms latency budget without hiding the loss in relevance?",
  ],
  "Product Manager": [
    "What would you check before deciding that the product has a retention problem?",
    "Most new signups came from a partner campaign launched last month.",
    "The partner offers to double traffic next week if we commit today.",
    "A new partner started sending traffic on launch day. How would you distinguish a change in signup mix from a real drop in retention before spending the sprint?",
    "Retention rose within every acquisition channel but fell overall, and the cheapest channel has the lowest lifetime value. How would you allocate the next sprint and test whether you chose correctly?",
  ],
  "Product Designer": [
    "How would you find out where people get stuck without a moderator?",
    "Most drop-offs happen at identity verification. Test participants used sample documents.",
    "Compliance says the verification step must stay in the flow.",
    "Testers use sample documents while real users abandon verification. How would you distinguish a trust issue from a usability failure without collecting private documents?",
    "Shortening verification lifts completion by 12% but doubles later support requests. What design would you release if the check must stay, and what would make you reverse course?",
  ],
  "Business Analyst": [
    "How would you surface the difference between the two definitions of a completed order?",
    "Operations counts dispatched orders. Finance counts orders after the returns window.",
    "Leadership wants one headline metric in tomorrow’s report.",
    "Operations counts dispatches and finance waits for returns. How would you reconcile an order shipped in one period and returned in the next?",
    "Bonuses depend on historical completion rates, but returns can arrive after accounts close. How would you migrate both teams to a defensible definition without distorting past performance?",
  ],
  "Project Manager": [
    "How would you find which parts of the launch actually depend on the late supplier?",
    "Two workstreams share the supplier. Only one has a contractual launch date.",
    "A replacement supplier can deliver half of the order on time at a premium.",
    "Two workstreams depend on the same late supplier. How would you identify which work to resequence without putting the contracted date at risk?",
    "Expediting half the order consumes the entire contingency and still leaves a shared dependency. What launch commitment would you make, and when would you abandon it?",
  ],
  "Marketing Manager": [
    "Where would you look for the reason lead quality fell?",
    "The campaign added a new channel. Sales also changed its qualification criteria.",
    "The channel renewal is due today and sales has time to review only fifty leads.",
    "Sales changed qualification rules when a new channel launched. How would you isolate the channel’s effect before cutting spend?",
    "Reported acquisition cost fell by 30%, but two channels claim the same buyers and renewals dipped. How would you estimate incremental return and reallocate spending this week?",
  ],
  "Sales Representative": [
    "How would you find out what is behind the discount request?",
    "The sponsor likes the proposal. Procurement joined the conversation yesterday.",
    "The buyer will sign a longer contract if the price comes down this week.",
    "Procurement asks for 20% off while the sponsor values a faster launch. How would you test whether price really blocks the deal without conceding margin?",
    "The buyer offers a three-year deal at a 20% discount with an annual exit clause. Which terms would you counter with, and where would you walk away?",
  ],
  "Customer Success Manager": [
    "How would you open the renewal conversation with an account that stopped using a key feature?",
    "The customer recently reorganised. Your original champion moved to a different team.",
    "Their new sponsor has asked for a smaller plan before the renewal call.",
    "Usage fell after a reorganisation. How would you separate a change in ownership from a genuine loss of value before offering a smaller plan?",
    "A renewal would save a large account but requires pulling support from five growing accounts. What would you offer, and what evidence would justify that allocation?",
  ],
  "Finance Analyst": [
    "How would you break down the spending variance before revising the forecast?",
    "Headcount is below plan. Contractor invoices and software spend are above plan.",
    "A vendor has offered an annual discount if we commit before Friday.",
    "Hiring slowed while contractor invoices rose. How would you separate a temporary timing difference from a permanent increase in operating costs?",
    "A vendor offers 15% off for an annual commitment, but demand could fall by a third. At what utilisation would you sign, and how would you reflect that risk in the forecast?",
  ],
  "HR Generalist": [
    "How would you investigate why completed onboarding has not translated into independent work?",
    "The reports come from two departments that use the same training materials.",
    "The next cohort starts on Monday and managers have no extra mentoring hours.",
    "Only two teams report slow onboarding despite identical training. How would you distinguish a skills gap from differences in manager expectations?",
    "Faster onboarding reduces mentoring time by 25% but first-month errors rise unevenly across teams. What would you change before the next intake, and how would you judge the impact fairly?",
  ],
  "Management Consultant": [
    "How would you test whether the new stores are driving the fall in profit per location?",
    "The newest stores are smaller, with higher rent per square metre.",
    "The client has forty-eight hours to decide on three new leases.",
    "New stores are smaller and pay higher rent per square metre. How would you isolate launch costs from a problem with the store format?",
    "New stores lift regional revenue but may divert sales from existing locations. With three leases expiring, what break-even test would you use to justify expansion?",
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
  if (config.placement) return "Complete a JavaScript exercise and a SQL query, then discuss a project, software fundamentals and teamwork. Score your answers using the final checklist.";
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

// Keep the same skill and question ID across levels so progress stays comparable.
const variants: Record<typeof exercises[number][0], [easy: string, hard: string, bar: string, probe: string]> = {
  "Problem solving": [
    "What’s one possible cause you could check today?",
    "You can run only one check before acting. How would you use it to distinguish two likely causes?",
    "The strongest evidence contradicts the customer reports, and waiting a day doubles the cost. Which action would you take now, and how would you limit the damage if you’re wrong?",
    "Which assumption would cause your approach to fail even if the first test passed?",
  ],
  "Prioritisation": [
    "Which task can wait until tomorrow, and why?",
    "You can either contain the immediate damage or fix the cause this week. Where would you put the team, and why?",
    "A temporary fix takes half the available time and delays a permanent fix by a week. At what cost of delay would you switch priorities?",
    "What would make postponing your first choice worth the risk?",
  ],
  "Communication": [
    "A colleague disagrees. How would you find out why?",
    "A customer wants a firm date before you know the cause. How would you answer without making a promise you might break?",
    "A public update has overstated progress and your sponsor opposes a correction. What exactly would you tell customers while the impact remains uncertain?",
    "Which part of that message could lead someone to take the wrong action?",
  ],
  "Decision making": [
    "Which option looks simplest, and what’s one drawback?",
    "A reversible option costs twice as much as a permanent change. What would justify paying the premium?",
    "A permanent fix helps most customers but leaves a small group worse off. What level of harm would rule it out even if the alternative cost twice as much?",
    "What would have to be true for the rejected option to outperform yours?",
  ],
  "Ownership": [
    "Which part did you handle yourself?",
    "Which option did you personally reject under pressure, and what evidence justified that call?",
    "What did you decide against strong objections, and how did you separate the effect of your choice from what would have happened anyway?",
    "What outcome would the alternative have produced, and what makes you confident?",
  ],
  "Quality": [
    "What might go wrong, and how would you spot it?",
    "The usual checks all pass while customers still report failures. What new check would you trust enough to stop the rollout?",
    "The change works on new cases but can silently corrupt earlier work. How would you detect and recover affected cases if a rollback cannot undo the damage?",
    "How would you detect a failure in the check itself?",
  ],
  "Collaboration": [
    "Who would you ask for help if you got stuck?",
    "A team you depend on has a competing deadline. How would you agree on a smaller commitment that still protects your delivery?",
    "Two teams can meet their own targets by pushing the risk onto each other. How would you change ownership so that someone can stop an unsafe launch?",
    "How would you handle a missed commitment if you had no authority over that team?",
  ],
  "Measurement": [
    "What number would you check next week to see whether things improved?",
    "The main metric improves just as the customer mix changes. How would you estimate how much of the gain came from your work?",
    "The overall result rose 10% while every major customer group declined. How would you decide whether to expand the change without a clean control group?",
    "What could make your measurement improve while customers are worse off?",
  ],
  "Learning": [
    "What feedback made you change a habit?",
    "Describe feedback you initially resisted. How did you test whether changing your approach actually improved the result?",
    "Two people you trust gave opposite advice on the same work. How did you choose whose advice to act on when a second attempt was impossible?",
    "How would you tell if you learnt the wrong lesson from that outcome?",
  ],
  "Conflict resolution": [
    "Describe a disagreement you helped resolve.",
    "Tell me about a decision you had to make while a colleague still disagreed. Why was acting better than waiting for agreement?",
    "Recall a time a more experienced person backed an option you thought would hurt customers. How did you decide whether to escalate when you could be wrong?",
    "What was the strongest evidence in favour of the other person’s position?",
  ],
  "Role knowledge": [
    "What’s one tool you use in this role, and what can’t it do?",
    "Pick a method you rely on in this role. Where does it start giving misleading results, and how would you detect that before acting?",
    "Your preferred method gives a different answer from an established alternative under peak demand. How would you decide which one to trust without a known correct result?",
    "What test would expose a failure that both methods share?",
  ],
  "Customer focus": [
    "Which affected customer would you talk to first?",
    "Only your most active customers respond to interviews. How would you test whether your proposed change helps people who left?",
    "Your biggest account wants a change that adds work for most smaller customers. How would you decide whether the retention benefit justifies the wider cost?",
    "Whose experience could overturn your conclusion, and how would you reach them?",
  ],
  "Estimation": [
    "How would you break the work down to estimate a finish date?",
    "Your largest dependency could take two days or two weeks. What delivery range would you defend to a customer today?",
    "Two dependencies can slip together, and a missed deadline costs more than cutting scope. How would you price that risk into a delivery commitment?",
    "Which assumption has the biggest effect on the upper end of your estimate?",
  ],
  "Judgement": [
    "How would you correct a mistake in a report?",
    "A sponsor asks you to exclude an uncertain finding that could delay launch. How would you represent the risk fairly in today’s decision?",
    "An unverified finding could reverse a decision that becomes binding in an hour. What would justify stopping the process against your sponsor’s advice?",
    "Who bears the cost if your judgement turns out to be wrong?",
  ],
  "Resilience": [
    "Tell me about a setback and your first response.",
    "Tell me about work you stopped after investing significant effort. What convinced you that another attempt was a poor use of time?",
    "Describe a recovery effort that improved one result at the expense of another. How did you decide when further recovery would cause more harm?",
    "What warning did you have enough information to act on earlier?",
  ],
  "Mentoring": [
    "How would you check that a new colleague understood a task?",
    "Someone you’re mentoring proposes a risky but defensible approach. Where do you draw the line between giving autonomy and stepping in?",
    "Your strongest contributor keeps rescuing colleagues but has become a bottleneck. How would you transfer decision-making without risking the next deadline?",
    "What would demonstrate independent judgement on a task you haven’t practised together?",
  ],
  "Evidence": [
    "What other source could confirm what you found?",
    "Two reports agree but use the same underlying records. What independent check could disprove their conclusion?",
    "Your independent sample disagrees with the full report, and missing records cluster among the worst outcomes. What range can you still defend?",
    "How much missing information would it take to reverse your decision?",
  ],
  "Executive communication": [
    "What’s the main thing your director needs to decide today?",
    "You have thirty seconds to ask for extra time after a missed commitment. What business impact makes a delay worth approving?",
    "Your director can fund one of two conflicting priorities and the benefit estimates overlap. Make your recommendation in thirty seconds and name the risk you want accepted.",
    "What would make your director right to reject that recommendation?",
  ],
  "Motivation": [
    "What responsibility would you like to learn next?",
    "Which demanding part of this role have you tried already, and what convinced you to keep pursuing it despite the cost?",
    "This role would trade a strength you enjoy using for a responsibility you have struggled with. What evidence suggests you would still be effective six months in?",
    "What have you given up to make progress on that particular skill?",
  ],
  "First 90 days": [
    "What would you want to learn in your first week?",
    "You inherit an overdue commitment in week one. What would you verify before deciding whether to renegotiate it or cut scope?",
    "Your first 90 days depend on a plan that the people doing the work think will fail. What evidence would justify cancelling it in your first month despite an executive commitment?",
    "What would you deliberately leave untouched until you had better evidence?",
  ],
};

const ownershipScope = {
  student: "Think of a class project, internship or personal project with a tight deadline.",
  junior: "Think of a task you owned where you had to choose between two fixes.",
  mid: "Think of a project you took from an unclear request through delivery.",
  senior: "Think of a change you led that created extra work for another team.",
  lead: "Think of a time you had to move people or budget between competing teams.",
};

const caseScope = {
  student: "You can try one approach in a small prototype.",
  junior: "You own the first fix.",
  mid: "You own delivery through rollout.",
  senior: "Other teams depend on the current behaviour.",
  lead: "Two teams disagree on how much disruption to accept.",
};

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

function guidedTask(config: InterviewConfig, i: number, details: Case | undefined, standard: string) {
  const { difficulty, seniority, type } = config;
  const [easy, hard, bar] = variants[exercises[i][0]];
  const pressure = advanced(config);
  const task = { easy, medium: standard, hard, bar_raiser: bar }[difficulty];
  if (i === 4 && (difficulty !== "medium" || seniority === "senior" || seniority === "lead")) {
    return ownershipScope[seniority] + " " + (difficulty === "medium" ? "What was your decision, and how did it work out?" : task);
  }
  if (i === 0) {
    const opening = pressure ? details?.[difficulty === "hard" ? 3 : 4] : undefined;
    const question = opening ?? (pressure && details ? details[1] + " " : "") + task;
    return type === "system_design" || (!pressure && seniority === "junior") ? question : caseScope[seniority] + " " + question;
  }
  if (i === 1 && details && pressure) return details[2] + " " + task;
  if (i === 3 && type === "system_design") {
    const design = !pressure ? task : difficulty === "hard"
      ? "Demand doubles while a dependency slows down. Where would your design fail first, and how would you contain that failure?"
      : "One region goes offline while writes continue elsewhere. How would your design handle conflicting updates on recovery without exceeding a 200 ms response budget?";
    return caseScope[seniority] + " " + design;
  }
  return task;
}

function guidedCriteria(config: InterviewConfig, competency: string, criterion: string) {
  const skill = competency.toLowerCase();
  switch (config.difficulty) {
    case "easy": return {
      hint: "Start with one example. Explain your first step in your own words.",
      signals: [criterion, "I gave a concrete example.", "I explained my first step.", "I gave a reason for that step."],
    };
    case "hard": return {
      hint: "Compare two options under the constraint. Say what you’d check to see if you chose well.",
      signals: [criterion, "I explained how the constraint affected my decision.", "I justified rejecting a realistic alternative.", "I named evidence that could prove me wrong."],
    };
    case "bar_raiser": return {
      hint: "Commit to a choice. Explain the cost of being wrong and what would make you change course.",
      signals: [criterion, "I defended a choice despite conflicting evidence or priorities.", "I estimated the downside and stated my assumptions.", "I set a specific condition for changing course."],
    };
    default: return {
      hint: `Use a specific example of ${skill} and explain why your approach fits this situation.`,
      signals: [criterion, `I connected my example to ${skill}.`, "I explained my reasoning.", "I described an observable result or how to measure it."],
    };
  }
}

export function guidedPlan(config: InterviewConfig, avoid: string[]): InterviewPlan {
  const { role, company, focusSkill } = config;
  const scenario = practiceScenario(config);
  const details = caseFor(config);
  const long = config.questionCount >= 10;
  const sequence = long ? longOrder[config.type] : order[config.type];
  const recent = avoid.map(questionKey);
  const focused = (task: string) => focusSkill ? `Thinking about ${focusSkill.toLowerCase()}, ${task[0].toLowerCase()}${task.slice(1)}` : task;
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
    let question = focused(guidedTask(config, i, details, task));
    // History runs newest first. Once both versions have been used, choose the older one.
    const lastAsked = recent.indexOf(questionKey(question));
    if (lastAsked >= 0) {
      const context = i === 0 && details ? details[1] : i === 4 ? ownershipScope[config.seniority]
        : i === 3 && config.type === "system_design" ? caseScope[config.seniority] : "";
      const retry = focused([context, practiceRetries[skill][config.difficulty]].filter(Boolean).join(" "));
      const lastRetry = recent.indexOf(questionKey(retry));
      if (lastRetry < 0 || lastRetry > lastAsked) question = retry;
    }
    const competency = focusSkill || skill;
    return {
      id: `q${i + 1}`, competency, question,
      ...guidedCriteria(config, competency, i === 0 && advanced(config)
        ? "I explained how I would test my approach against the facts of the case." : criterion),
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
const stuck = /^(?:i(?:['’]m| am)?\s+)?(?:don['’]?t know|do not know|not sure|no idea|unsure|stuck|can['’]?t answer)(?:[.?!, ]|$)/i;
const answerCues: [RegExp, string][] = [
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

const decisionProbes: Partial<Record<typeof exercises[number][0], string>> = {
  "Problem solving": "What result in the next hour would force you to abandon that approach?",
  "Decision making": "If reversing the decision cost a month of work, how much risk would you accept today?",
  Measurement: "Which customer group could you be hurting, and how much harm would stop the rollout?",
  Evidence: "What is the narrowest range you can defend if every missing observation goes against you?",
};

export function guidedReply(request: TurnRequest): TurnReply {
  const { config, exchange, earlier, nextQuestion, allowFollowUp } = request;
  if (config.placement) return { action: "next", acknowledgement: "", followUp: "", nextQuestion: "", nextHint: "", nextSignals: [] };
  const answer = exchange.at(-1)?.answer ?? "";
  const topic = Math.max(0, exercises.findIndex(([, , point]) => request.signals.includes(point)));
  const asked = new Set([...earlier.map((t) => t.question), ...exchange.map((t) => t.prompt)]);
  const needsHelp = stuck.test(answer.trim()) && answer.trim().split(/\s+/).length <= 8;
  const shared = topic === 4 && /\bwe\b/i.test(answer) && !/\bI\b/i.test(answer);
  const cue = needsHelp ? "Let’s start small. What’s the first thing you’d want to find out?"
    : shared ? "Which decision in that example was yours to make?"
    : answerCues.find(([pattern, text]) => pattern.test(answer) && !asked.has(text))?.[1];
  const metric = /\d/.test(answer);
  const fallback = probes[topic][metric ? 0 : 1];
  const pressure = advanced(config);
  const first = exchange.length === 1;
  const challenge = variants[exercises[topic][0]][3];
  const specific = /\b(?:because|instead|so that|rather than|compared with)\b/i.test(answer) && /\d+(?:\.\d+)?\s*(?:%|(?:percent|hours?|days?|weeks?)\b)/i.test(answer);
  const expand = pressure && exchange.length === 2 && (config.persona === "tough" || config.difficulty === "bar_raiser" || !specific);
  const finalProbe = config.difficulty === "bar_raiser" && exchange.length === 3 && !specific
    ? decisionProbes[exercises[topic][0]] : undefined;
  const probe = first ? cue ?? (pressure ? challenge : fallback) : finalProbe ?? challenges[topic];
  const needsProbe = config.questionCount < 10 || pressure || cue || [0, 3, 4, 7, 9, 16].includes(topic);
  const follow = allowFollowUp && needsProbe && (first || !needsHelp) && config.difficulty !== "easy" && !asked.has(probe)
    && ((first && (pressure || !specific || config.persona === "tough")) || expand || Boolean(finalProbe));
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

export function guidedReport(session: Session, ratings: SelfRatings, grades: Grades = {}) {
  const questions = session.plan.questions.map(({ id, signals }) => {
    const grade = grades[id];
    if (grade) {
      const count = grade.constant ? "Repeated output · " + grade.passed+" of "+grade.total+" cases matched by coincidence." : grade.passed + " of " + grade.total + " tests passed.";
      return {id, score:percent(grade), whatWorked:count,
        whatToImprove:grade.error || (grade.passed < grade.total ? "Check edge cases beyond the examples. Try duplicates, ties and empty inputs." : "Explain your solution and its complexity."),
        betterAnswer:""};
    }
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
    summary: session.strict ? "Your code score includes extra test cases. Other answers use your checklist. Blank answers score zero." : session.config.placement ? "Code scores use the share of tests passed. Constant output on varied answers earns zero. Other answers use your checklist. Hints cost five points. Skips score zero." : "Each checked point contributes an equal share of your self-rating. A hint costs five points per question. Skipped questions count as zero.",
    strengths: [], improvements: [], competencies: [], questions, nextSteps: [],
  }, session.plan.questions, session.turns);
  const nextSteps = report.questions.flatMap(({ id, assessed, score }, index) => {
    if ((session.config.placement || session.defence) && assessed && score < 100) {
      return [{ score, drill: session.plan.questions[index].hint }];
    }
    const exercise = exercises[Number(id.slice(1)) - 1];
    if (!assessed || score === 100 || !exercise) return [];
    const [skill] = exercise;
    return [{ score, drill: `Revisit question ${index + 1}. ${practiceRetries[skill].drill}` }];
  }).sort((a, b) => a.score - b.score).slice(0, 3).map(item => item.drill);
  return { ...report, nextSteps, verdict: "Self-assessment" };
}
