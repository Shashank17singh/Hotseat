import { QUESTION_COUNTS } from "./catalog";
import type { InterviewPlan, ResumeProfile, TurnReply, TurnRequest } from "./types";

export function profileClaims(profile: ResumeProfile) {
  return [
    ...profile.projects.map(p => [p.name,p.description,p.tech.join(", ")].filter(Boolean).join(" — ")),
    ...profile.experience.flatMap(job => job.highlights.map(line => [job.org,line].filter(Boolean).join(" — "))),
    ...profile.skills,
  ].filter(Boolean).slice(0,20).map(s => s.slice(0,260)).join("\n");
}

export function claimList(raw: string) {
  return [...new Set(raw.split(/\r?\n/).map(line => line.replace(/^\s*[-*•]\s*/,"").trim()).filter(Boolean))];
}

const angles = {
  impact:["Measuring outcomes","What baseline did you compare against, and how did you measure the change?",
    "Name the original figure and the period you measured.","I described the baseline and units.","I explained how I verified the result."],
  database:["Data design","Walk me through a query or data model you designed. Why did you choose it?",
    "Give an example record and a common query.","I explained the schema or query.","I considered scale or correctness."],
  model:["Model evaluation","What data did you use, and how did you check performance on unseen examples?",
    "Explain your data split and a failure case.","I explained my evaluation data.","I justified a metric or comparison."],
  delivery:["Deployment","Describe a release you made. How would you detect and recover from a bad deployment?",
    "Explain the signal that would trigger a rollback.","I named a release step.","I gave a concrete recovery check."],
  ownership:["Project ownership","Which part did you personally implement? Walk through one decision you made.",
    "Separate your contribution from the team’s work.","I identified my contribution.","I explained a decision and its outcome."],
  design:["Technical choices","What alternative did you consider, and when would it have been a better fit?",
    "Compare one practical constraint.","I named a plausible alternative.","I explained a trade-off."],
  failure:["Debugging","Describe a failure you encountered. How did you isolate and verify the fix?",
    "Start with a symptom and a repeatable test.","I traced a root cause.","I explained how I prevented a recurrence."],
} as const;

function angle(text:string): keyof typeof angles {
  if (/\d[\d,.]*\s*(?:%|x\b|ms\b|users\b|records\b|seconds\b|hours\b|requests\b)/i.test(text)) return "impact";
  if (/sql|database|schema|redis|supabase|mongodb|indexes/i.test(text)) return "database";
  if (/\b(ml|nlp|cnn|llm|rlhf|classifier|model|prediction|regression|training|accuracy|neural)\b/i.test(text)) return "model";
  if (/deploy|docker|aws|cloud|kubernetes|vercel|hosting/i.test(text)) return "delivery";
  return "ownership";
}

export function defencePlan(claims:string[]): InterviewPlan {
  const count = QUESTION_COUNTS.find(n => n >= claims.length);
  if (!count || !claims.length || claims.some(s => !s.trim() || s.length > 260)) throw Error("Check your claims.");
  return {
    greeting:"Let’s look at the claims on your résumé. Give one specific example for each answer.",
    questions:Array.from({length:count},(_,index) => {
      const claim = claims[index % claims.length];
      const round = Math.floor(index/claims.length);
      const [competency,prompt,hint,first,second] = angles[round === 0 ? angle(claim) : round === 1 ? "design" : "failure"];
      return {id:"defend-"+(index+1), competency, answerFormat:"spoken" as const, hint,
        question:"Your résumé says “"+claim+"”. "+prompt,
        signals:[first,second,"I gave a specific example.","I distinguished my work from other people's contributions."]};
    }),
  };
}

// Local follow-ups use the candidate's own answer, without a model request.
export function defenceReply(request:TurnRequest):TurnReply {
  const answer = request.exchange.at(-1)?.answer ?? "";
  const number = answer.match(/\b\d+(?:\.\d+)?\s*(?:%|ms\b|users\b|seconds\b|records\b|x\b)?/i)?.[0]?.trim();
  const probe = number ? "You mentioned "+number+". How could someone independently verify that number?"
    : /\b(we|our|team)\b/i.test(answer) && !/\bI\b/i.test(answer) ? "Which specific change could you show me as your own work?"
    : /test|verified|metric|measured/i.test(answer) ? "What did your checks miss, and how would you improve them?"
    : "What evidence would you show if an interviewer challenged that explanation?";
  const follow = request.allowFollowUp && request.exchange.length === 1;
  return {action:follow?"follow_up":"next", acknowledgement:"",followUp:follow?probe:"",nextQuestion:"",nextHint:"",nextSignals:[]};
}
