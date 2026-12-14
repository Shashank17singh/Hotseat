import type { InterviewConfig, Turn } from "./types";
import { countWords } from "./metrics";

export const QUESTION_LIMIT = 3;

export function conversationTurn(stage: "intro" | "candidate", prompt: string, index = 0): Turn {
  return {
    id: "unscored_" + stage + "_" + index, questionId: stage, kind: "main",
    prompt, answer: "", hintUsed: false, skipped: false,
  };
}

export function introduction(config: InterviewConfig) {
  if (config.seniority === "student") return "Tell me a little about yourself. Which project or experience made you interested in this role?";
  if (config.seniority === "lead") return "Tell me about yourself and a decision that shaped how you lead a team.";
  return "Tell me a little about yourself. What drew you to this role?";
}

// Use only predefined topics in spoken callbacks. Never replay arbitrary introduction text.
const callbacks: [RegExp, string][] = [
  [/\bdashboards?\b/i, "You mentioned dashboards. Could you walk me through a specific problem you worked on?"],
  [/\b(?:reports?|reporting|analytics)\b/i, "You mentioned reporting. Walk me through an example where your analysis changed a decision."],
  [/\b(?:api|apis|backend|microservices?)\b/i, "You mentioned backend work. Walk me through a design decision you owned and what it changed for users."],
  [/\b(?:react|frontend|front end|interfaces?)\b/i, "You mentioned interface work. What did you change after seeing someone use the product?"],
  [/\b(?:pipelines?|etl)\b/i, "You mentioned pipelines. Tell me about a reliability issue and the part you played in resolving it."],
  [/\b(?:machine learning|models?|predictions?)\b/i, "You mentioned modelling. Tell me about a time you had to decide whether a result was good enough to use."],
  [/\b(?:product launches|launched|rollout)\b/i, "You mentioned a launch. Which decision were you personally responsible for before it went live?"],
  [/\b(?:sales|selling|renewals?)\b/i, "You mentioned sales. Walk me through a customer conversation that changed your approach."],
  [/\b(?:campaigns?|marketing)\b/i, "You mentioned marketing. Which campaign decision had the biggest effect, and how did you know?"],
  [/\b(?:mentoring|mentored|coaching)\b/i, "You mentioned mentoring. What did you do that helped someone take on more responsibility?"],
  [/\b(?:internship|intern)\b/i, "You mentioned an internship. Which part of the work did you take from start to finish?"],
  [/\b(?:team lead|led a team|managed a team)\b/i, "You mentioned leading a team. Tell me about a decision you made that others initially disagreed with."],
];

export function openingCallback(text: string) {
  return callbacks.find(([pattern]) => pattern.test(text))?.[1];
}

export function introTip(turn: Turn) {
  const words = countWords(turn.answer);
  if (turn.metrics?.mode === "voice" && turn.metrics.seconds > 70) {
    return "Try a shorter opening. Pick one achievement and connect it to this role in the first minute.";
  }
  if (words > 165) return "Try a shorter version with one example. Read it aloud and aim for about a minute.";
  if (words < 25) return "Add a specific example of your contribution and explain why it matters for this role.";
  if (!/\b(?:I|my)\b/i.test(turn.answer)) return "Separate your own contribution from the team’s work. Name one decision you made.";
  return "Listen for a clear link between your example and this role. Try ending with the problem you’d like to work on next.";
}

export const closingSuggestions = [
  "What would success look like in my first 90 days?",
  "Who would I work with most closely?",
  "What’s the biggest challenge facing the team?",
  "How would I get feedback on my work?",
];

export function wantsToFinish(text: string) {
  const clean = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return /^(?:no|no (?:more |further )?questions|that s all|that is all|finish (?:the )?interview|i (?:don t|do not) have any (?:more )?questions)(?: thanks| thank you)?$/.test(clean);
}

// Fictional teams for rehearsal. Never describe these details as actual employer policy.
const teams: [RegExp, string, string, string][] = [
  [/analyst|data|machine learning|scientist/i,
    "work with a stakeholder to agree on one metric and reproduce it from source data",
    "analysts, data engineers and the people making decisions from your reports",
    "Different teams can look at the same numbers and reach different conclusions. We need someone who can explain the difference before we act."],
  [/engineer|developer|devops|sre|architect/i,
    "ship a small change with a test and follow it through release",
    "engineers, a product manager and the people who support the service",
    "We need to keep the service reliable while changing it. The hardest part is knowing when to slow a release down."],
  [/design|product|research/i,
    "observe a customer using the product and test a small improvement",
    "designers, engineers, researchers and customer support",
    "We get plenty of feature requests. We need to find out which ones reflect a problem that affects many customers."],
  [/sales|marketing|customer|account/i,
    "sit in on customer conversations and identify one reason people hesitate to buy or renew",
    "account owners, customer success and the product team",
    "Customers want different things. We have to be honest about what we can deliver and still keep their trust."],
  [/hr|recruit|people|talent/i,
    "meet the managers you support and follow one new hire through onboarding",
    "hiring managers, new starters and the people operations team",
    "Managers are under pressure to hire quickly. We need consistent decisions and a good experience for each candidate."],
];

const general = [
  "learn how a project moves from a request to a decision and own one small deliverable",
  "your manager, a teammate who knows the process and the people who use your work",
  "Several groups depend on the same people. We have to make clear trade-offs and explain who will be affected.",
];

export function closingReply(config: InterviewConfig, question: string) {
  const team = teams.find(([pattern]) => pattern.test(config.role));
  const [goal, partners, challenge] = team ? team.slice(1) as string[] : general;
  if (/\b(salary|pay|package|benefits|compensation|bonus|visa|remote|office|vacation|holidays?|location|offer|hiring process|next steps)\b/i.test(question)) {
    return "Only the employer can confirm those details. In a real interview, I’d suggest asking the recruiter directly.";
  }
  if (/\b(feedback|mentor\w*|growth|learn\w*|support|training|career|promotion|development)\b/i.test(question)) {
    return "We’d pick one skill to work on together. You’d bring a recent example to a weekly check-in and we’d agree on a change to try before the next one.";
  }
  if (/\b(challenge\w*|difficult\w*|risk\w*|hardest|biggest|obstacle\w*|problem\w*|struggle\w*)\b/i.test(question)) return challenge;
  if (/\b(success\w*|goals?|expect\w*|priorit\w*|90|30|60|ninety|first|month\w*|impact|measure\w*|responsibilit\w*|performance|onboard\w*)\b/i.test(question)) {
    const milestone = config.seniority === "lead" || config.seniority === "senior"
      ? "By day ninety, I’d want you leading a decision across teams and showing us what changed."
      : "By day ninety, I’d want you to own a piece of work and explain what improved.";
    return "In your first month, I’d like you to " + goal + ". " + milestone;
  }
  if (/\b(team\w*|people|collaborat\w*|work with|partner\w*|report to|culture|working|typical|day to day)\b/i.test(question)) {
    return "You’d work most closely with " + partners + ". We bring those people together at the start of a project so they can challenge the plan early.";
  }
  return "I can speak to the work in this practice scenario. Could you narrow that down to team priorities, day-to-day collaboration, challenges or feedback?";
}
