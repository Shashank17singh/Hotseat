import type { InterviewConfig, PlannedQuestion } from "./types";
import { practiceRetries } from "./retry-questions";

export function questionKey(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function advanced(config: InterviewConfig) {
  return config.difficulty === "hard" || config.difficulty === "bar_raiser";
}

// Check the work requested, not the length of the question. Normalise hyphens
// so spoken and written variants of a delivery guarantee behave alike.
export function exceedsLevel(config: InterviewConfig, text: string) {
  if (advanced(config)) return false;
  const task = questionKey(text);
  const guarantee = /\b(exactly once|network partitions?|cascading failures?|multi region failover|distributed consensus)\b/;
  if (guarantee.test(task) && /\b(design|handle|guarantee|ensure|prevent|recover|implement|support|achieve)\b/.test(task)) return true;
  return config.difficulty === "easy" &&
    /\b(trade offs?|tradeoffs?|(?:decide|choose|balance) between|(?:synchronous|sync) or (?:asynchronous|async)|under (?:peak|heavy) load|conflicting (?:goals|priorities))\b/.test(task);
}

// A model can still return a definition or an icebreaker. Catch obvious cases
// locally without retrying the provider or overwriting a substantive scenario.
const recall = /^(?:(?:can|could|would) you )?(?:what (?:is|are)|define|explain) (?:the (?:concept|basics) of )?([^?!]{2,85}?)[?.!]?$/i;
const warmup = /^(?:tell (?:me|us) about|walk (?:me|us) through|introduce yourself|what (?:did|were|tools|skills)|why (?:do|did) you|describe (?:a|your)|how would you approach)\b/i;
const constraint = /\b(?:if|when|despite|while|without|under|given|instead|against|unless|between|versus|trade[- ]?offs?|fail\w*|limit\w*|conflict\w*|risk\w*|compromis\w*|decid\w*|choos\w*|reject\w*|deadline\w*|prioriti\w*|cost\w*|prove|disprove|justify|validate)\b|\b\d+[% ]/i;

export function tooBasic(text: string) {
  const task = text.trim();
  const words = task.split(/\s+/).length;
  if (words <= 6 && recall.test(task)) return true;
  if (constraint.test(task) || /^(?:design|debug|diagnose|derive|estimate|implement|optimise|optimize)\b/i.test(task)) return false;
  return recall.test(task) || (warmup.test(task) && words <= 20) || words < 10;
}

export function calibrateQuestion(config: InterviewConfig, item: PlannedQuestion, index: number,
  used: ReadonlySet<string>, recent: ReadonlySet<string>) {
  if (item.answerFormat === "code") return item;
  const key = questionKey(item.question);
  if (!used.has(key) && !recent.has(key) && !exceedsLevel(config, item.question) && (!advanced(config) || !tooBasic(item.question))) return item;
  const subject = item.question.trim().match(recall)?.[1];
  const topic = subject && !/^(?:your|a time|how|why|what|the difference)\b/i.test(subject) ? subject : item.competency;
  const bar = config.difficulty === "bar_raiser";
  const past = config.type === "behavioral" || config.type === "screening" || /^(?:tell|describe|walk|introduce)\b/i.test(item.question);
  const questions = past && bar ? [
    "Recall a decision about " + topic + " where the evidence favoured one option and your colleagues favoured another. What justified your choice, and what would have reversed it?",
    "Think of a change involving " + topic + " that helped one group at another’s expense. How did you decide how much harm was acceptable?",
    "Describe a decision about " + topic + " you could not easily undo. How did you estimate the cost of being wrong with the data you had?",
  ] : past ? [
    "Recall a decision involving " + topic + " that someone challenged. What evidence justified rejecting their alternative?",
    "Think of a time you changed course on " + topic + " close to a deadline. What made the cost of switching worth it?",
    "Describe a setback involving " + topic + ". Which warning could you have acted on before the damage was done?",
  ] : bar ? [
    "Your team disagrees about " + topic + " and the two best options carry different irreversible risks. What would you choose today, and what evidence would reverse your call?",
    "A decision about " + topic + " cuts costs by 30% but doubles complaints from a small customer group. How would you decide whether to keep it with incomplete data?",
    "Two independent reviews of " + topic + " reach opposite conclusions just before launch. What would justify a delay if waiting costs ten thousand dollars a day?",
  ] : [
    "Two approaches to " + topic + " pass the usual checks but only one holds up at peak demand. What failure would you test for before committing?",
    "A change involving " + topic + " helps most customers but breaks an existing workflow. How would you decide whether to roll it back?",
    "Your team must change how it handles " + topic + " without interrupting service. Which option would you reject first, and why?",
  ];
  // A focused interview can produce many shallow prompts on one subject.
  // Rotate the decision being tested without requesting another completion.
  const start = index % questions.length;
  const candidates = advanced(config) ? [...questions.slice(start), ...questions.slice(0, start)] : [
    config.difficulty === "easy"
      ? `For ${topic}, what is one sign that a routine task finished successfully?`
      : `A routine step in ${topic} produced the wrong result. How would you trace one example and check the correction?`,
  ];
  const contextual = Object.values(practiceRetries).map(retry => `Let’s focus on ${topic}. ${retry[config.difficulty]}`);
  // A 20-question round can exhaust the history filter. Never repeat within the current round.
  const available = [...candidates, ...contextual].filter(value => !used.has(questionKey(value)));
  const question = available.find(value => !recent.has(questionKey(value))) ?? available[0];
  if (config.difficulty === "easy") return {
    ...item, question, hint: "Give one practical example and explain the reason for your first step.",
    signals: ["Applies " + topic + " to the example", "Gives a clear reason for the choice"],
  };
  if (config.difficulty === "medium") return {
    ...item, question, hint: "Trace one example through the problem. Explain how you would check the result.",
    signals: ["Identifies a practical fix for " + topic, "Explains how to verify the result"],
  };
  return {
    ...item, question,
    hint: "Make a choice, compare it with an alternative and explain how you would test your assumptions.",
    signals: ["Applies " + topic + " to the decision", "Explains the cost of a credible alternative",
      bar ? "Bounds the downside and gives a condition for changing course" : "Identifies evidence that would reveal a mistake"],
  };
}
