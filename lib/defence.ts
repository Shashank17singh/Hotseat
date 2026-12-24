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
  evaluation:["Response evaluation","How did you use the rubric to rank two plausible responses? Explain a difficult judgement without sharing private examples.",
    "Use a fictional pair of answers and explain one criterion.","I named a specific evaluation criterion.","I explained a borderline judgement and how I checked it."],
  api:["API design","Trace a request you implemented from input validation to the response. How did you handle an error?",
    "Pick one endpoint, its inputs and two possible outcomes.","I explained the request and response.","I described a concrete error path."],
  interface:["Frontend design","Which user interaction did you build, and how did you handle loading or failure?",
    "Trace a user action through state changes to the rendered result.","I described a user action and the resulting state change.","I accounted for an unhappy path."],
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
  if (/\brlhf\b|preference ranking|annotat|rubric|ranked .*responses|evaluat(?:ing|ed) (?:ai|model) (?:responses|outputs)/i.test(text)) return "evaluation";
  if (/\d[\d,.]*\s*(?:%|x\b|ms\b|users\b|records\b|seconds\b|hours\b|requests\b)/i.test(text)) return "impact";
  if (/sql|database|schema|redis|supabase|mongodb|indexes/i.test(text)) return "database";
  if (/\b(ml|nlp|cnn|llm|rlhf|classifier|model|prediction|regression|training|accuracy|neural)\b/i.test(text)) return "model";
  if (/deploy|docker|aws|cloud|kubernetes|vercel|hosting/i.test(text)) return "delivery";
  if (/\b(apis?|endpoints?|backend|rest|graphql)\b/i.test(text)) return "api";
  if (/\b(react|angular|vue|frontend|ui|dashboard)\b/i.test(text)) return "interface";
  return "ownership";
}

export function defencePlan(claims:string[]): InterviewPlan {
  const count = QUESTION_COUNTS.find(n => n >= claims.length);
  if (!count || !claims.length || claims.some(s => !s.trim() || s.length > 260)) throw Error("Check your claims.");
  return {
    greeting:"Let’s look at the claims on your resume. Give one specific example for each answer.",
    questions:Array.from({length:count},(_,index) => {
      const claim = claims[index % claims.length];
      const round = Math.floor(index/claims.length);
      const [competency,prompt,hint,first,second] = angles[round === 0 ? angle(claim) : round === 1 ? "design" : "failure"];
      return {id:"defend-"+(index+1), competency, answerFormat:"spoken" as const, hint,
        question:"Your resume says “"+claim+"” "+prompt,
        signals:[first,second,"I gave a specific example.","I distinguished my work from other people's contributions."]};
    }),
  };
}

// Local follow-ups use the candidate's own answer, without a model request.
export function defenceReply(request:TurnRequest):TurnReply {
  const answer = request.exchange.at(-1)?.answer ?? "";
  // Prefer quantified outcomes to dates, version numbers and sample sizes.
  const number = answer.match(/\b\d[\d,]*(?:\.\d+)?\s*(?:%|percent\b|प्रतिशत|फीसदी|x\b|ms\b|seconds?\b|hours?\b|minutes?\b)/i)?.[0]?.trim()
    ?? answer.match(/\b\d[\d,]*(?:\.\d+)?\s+(?:users|records|requests|responses|examples|orders|rows)\b/i)?.[0]?.trim();
  const probe = number ? "You mentioned "+number+". How could someone independently verify that number?"
    : /\b(we|our|team)\b/i.test(answer) && !/\bI\b/i.test(answer) ? "Which specific change could you show me as your own work?"
    : /हमने|हमारी|हमारा|हमारी टीम|\bhumne\b/i.test(answer) && !/मैंने|\bmaine\b/i.test(answer) ? "Which part of that work did you personally complete?"
    : /rubric|ranking|annotat/i.test(request.question) ? "If another reviewer disagreed, which part of the rubric would settle the decision?"
    : /index|query|database|table/i.test(answer) ? "What evidence would show this query still works as the data grows?"
    : /deploy|release|rollback/i.test(answer) ? "Which specific signal would make you roll back this release?"
    : /cache|caching/i.test(answer) ? "How would you prevent users from seeing stale data after a change?"
    : /api|endpoint|request/i.test(answer) ? "What happens if the client retries the same request after a timeout?"
    : /test|verified|metric|measured/i.test(answer) ? "What did your checks miss, and how would you improve them?"
    : "What evidence would you show if an interviewer challenged that explanation?";
  const follow = request.allowFollowUp && request.exchange.length === 1;
  return {action:follow?"follow_up":"next", acknowledgement:"",followUp:follow?probe:"",nextQuestion:"",nextHint:"",nextSignals:[]};
}

export function projectPlan({name,stack,feature}:NonNullable<import("./types").Session["projectBrief"]>):InterviewPlan {
  const database = stack.match(/\b(?:Supabase|PostgreSQL|Postgres|MySQL|SQLite|MongoDB|Firestore|Redis)\b/i)?.[0];
  const ml = /\b(ML|classifier|prediction|sklearn|tensorflow|pytorch|NLP|neural|scikit-learn)\b/i.test(stack+" "+feature);
  const questions = [
    ["Project ownership","Who uses "+name+"? Which part of “"+feature+"” did you personally deliver?",
      "Contrast your work with a teammate’s or a library’s contribution.","I identified the user and their need.","I named a specific contribution."],
    ["Architecture","Trace “"+feature+"” from the user action to the result. Where does each part of "+stack+" fit?",
      "Describe the interfaces between components in order.","I traced one complete flow.","I explained why each component is needed."],
    ["Technical choices","For "+name+", which alternative to one component of "+stack+" did you consider? When would it be a better choice?",
      "Compare a constraint that mattered at the time.","I justified a choice with a constraint.","I named a credible alternative."],
    ["Data design",database ? "How did you model the data for “"+feature+"” in "+database+"? Give an example query and a way to check its performance." :
      "Which state does “"+feature+"” need to keep? Explain what happens if the app restarts.",
      "Choose one record and describe its lifecycle.","I gave a concrete example of stored state.","I explained how it stays consistent."],
    [ml?"Model evaluation":"API design",ml ? "How did you test “"+feature+"” on unseen examples? Where could data leakage inflate your results?" :
      "Describe an API or function behind “"+feature+"”. What should a caller receive on bad input or a repeated request?",
      "Give one working case and one failure case.","I explained the evaluation or interface contract.","I demonstrated a failure mode."],
    ["Debugging","Describe a real defect in "+name+". What did you observe and how did you narrow it down?",
      "Walk through one failed hypothesis and a regression test.","I traced a symptom to its cause.","I explained how I verified the fix."],
    ["Scalability","Which part of “"+feature+"” would slow down first at ten times the usage? How would you test that prediction?",
      "Name a measurable limit before proposing a change.","I identified a plausible bottleneck.","I proposed a way to measure it."],
    ["Deployment","How would you release an update to "+name+" and decide when to roll it back?",
      "Tie a user-visible problem to a release check.","I described a release step.","I explained how to recover."],
  ];
  return {greeting:"Let’s discuss "+name+". Use specific examples and distinguish what you built from what you would do next.",
    questions:questions.map(([competency,question,hint,a,b],i)=>({id:"project-"+(i+1),competency,question,hint,
      answerFormat:"spoken",signals:[a,b,"I used an example from my project.","I explained my reasoning."]}))};
}
