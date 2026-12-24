import {z} from "zod";
import type {Mix,Level} from "./placement";
import type {InterviewPlan,PlannedQuestion} from "./types";
import {tracks,type Track} from "./rounds";

export const panels = {hr:"HR screening",manager:"Managerial interview",discussion:"Group discussion"} as const;
export type Panel = keyof typeof panels;
type Prompt=[string,string,string,string];
const interviews:Record<Panel,Prompt[]> = {
  hr:[
    ["Motivation","What drew you to this role? Give a specific example from your preparation.","Connect a task you enjoy to the role.","I linked the role to my experience."],
    ["Learning","Describe a skill gap you discovered and how you worked on it.","Name observable progress.","I compared my starting point and result."],
    ["Teamwork","Tell me about a time a teammate disagreed with your approach.","Explain their perspective fairly.","I showed how we reached a decision."],
    ["Availability","How would you discuss a joining date that conflicts with exams?","Explain the constraint and offer an alternative.","I gave a realistic commitment."],
    ["Career goals","What would you like to learn in your first six months?","Give one milestone.","I defined a way to measure progress."],
  ],
  manager:[
    ["Prioritisation","A production incident and a client demo compete for the same engineer. How would you allocate time?","Consider customer impact.","I explained a trade-off."],
    ["Delegation","A new teammate takes over a critical module. What would you delegate first?","Specify a boundary and a checkpoint.","I described how I would reduce risk."],
    ["Coaching","A colleague repeatedly misses code review issues. How would you give feedback?","Use one observable example.","I described a constructive follow-up."],
    ["Conflict resolution","Two senior colleagues recommend different databases. How do you decide?","Compare the same workload.","I defined a decision criterion."],
    ["Ownership","Your decision caused a delay. What do you tell stakeholders and how do you recover?","Share a revised plan.","I took responsibility and named the next action."],
  ],
  discussion:[
    ["Opening argument","The group is discussing whether new graduates should use AI coding tools at work. Give a brief opening position.","State a position, a reason and an example.","I made one clear argument."],
    ["Counterargument","Asha says, “Using AI too early weakens debugging skills.” Respond to her point before adding yours.","Acknowledge a valid concern.","I addressed Asha’s reasoning."],
    ["Evidence","Ravi argues that faster delivery always means better results. Suggest a way to test that claim.","Consider defects alongside speed.","I proposed a measurable comparison."],
    ["Consensus","Meera suggests banning these tools for the first six months. Propose a compromise the group could trial.","Make space for an opposing view.","I connected two viewpoints."],
    ["Summary","Summarise the discussion, including the strongest objection and a practical recommendation.","Avoid adding new arguments.","I represented the disagreement fairly."],
  ],
};
export function panelPlan(panel:Panel,role:string,level:Exclude<Level,"adaptive">):InterviewPlan {
  return {greeting:panel==="discussion"?"Let’s practise a group discussion with simulated comments from other candidates.":"Let’s discuss your approach as a "+role+".",
    questions:interviews[panel].map(([competency,question,hint,point],i)=>({
      id:panel+"-"+i,competency,question:question+(level==="easy"?" "+hint:level==="hard"?" What objection would you anticipate and how would you address it?":""),
      hint,answerFormat:"spoken",signals:[point,"I gave a specific example.","I explained my reasoning.","I kept my response focused."],
    }))};
}

// Preserve intent when the scenario occupying a slot changes. Prefer the same
// slot for repeated labels, then the same kind of scenario, never a new skill.
export function remap(old:PlannedQuestion[],next:PlannedQuestion[],mix:Mix) {
  const topics:number[]=[],missing:string[]=[];
  for(const slot of mix.topics){
    const label=old[slot]?.competency;
    const pool=next.map((q,i)=>q.competency===label&&i>=2&&!topics.includes(i)?i:-1).filter(i=>i>=2);
    const target=pool.includes(slot)?slot:pool.find(i=>scenario(slot)===scenario(i))??pool[0];
    if(target===undefined)missing.push(label);else topics.push(target);
  }
  return {mix:{...mix,topics:topics.sort((a,b)=>a-b)},missing};
}
export const scenario=(i:number)=>i>=6&&i<=9;
export function topicName(questions:PlannedQuestion[],i:number){
  const {competency}=questions[i];
  return questions.filter((q,index)=>index>=2&&q.competency===competency).length>1 ?
    competency+(scenario(i)?" · Company scenario":" · Core question") : competency;
}
const jobSkills:[RegExp,RegExp][]=[
  [/sql|database|postgres|mysql|dbms|schema|oracle|excel|data analyst/i,/database|sql|analytics/i],
  [/debug|defect|troubleshoot|testing|qa\b/i,/debug|testing|quality/i],
  [/rest|api\b|apis\b|http|backend|microservice/i,/api|integration|architecture/i],
  [/cloud|aws|azure|gcp|kubernetes|docker|devops|ci\/cd/i,/cloud|deployment|delivery/i],
  [/network|tcp|dns|linux|operating system/i,/network|operating system/i],
  [/support|incident|monitoring/i,/support|monitor|incident/i],
  [/virtuali[sz]|vmware/i,/virtuali/i],
  [/oop|java\b|c\+\+|design pattern/i,/object-oriented|architecture|programming/i],
  [/communication|collaborat|team/i,/team|communication/i],
  [/project|responsibility|ownership|portfolio/i,/project/i],
];
export function fromJob(text:string,questions:PlannedQuestion[]):Mix {
  const sql=/\bsql\b|postgres|mysql|oracle|sqlite|database/i.test(text)?1:0;
  const javascript=/javascript|\bjs\b|typescript|algorithms?|data structures?|\bdsa\b|coding/i.test(text)?1:0;
  const topics=questions.flatMap((q,i)=>i>=2 && jobSkills.some(([terms,label])=>terms.test(text)&&label.test(q.competency))?[i]:[]);
  return {sql,javascript,topics};
}
export const templateSchema=z.object({
  name:z.string().trim().min(1).max(50),track:z.custom<Track>(v=>typeof v==="string"&&Object.hasOwn(tracks,v)),
  level:z.enum(["easy","medium","hard","adaptive"]),variant:z.number().int().min(0).max(100000),
  project:z.string().max(80),role:z.string().trim().min(2).max(120),device:z.enum(["typed","microphone","camera"]),
  strict:z.boolean(),minutes:z.number().refine(n=>[0,15,30,45,60].includes(n)),
  panel:z.enum(["","hr","manager","discussion"]),custom:z.boolean(),
  mix:z.object({javascript:z.number().int().min(0).max(10),sql:z.number().int().min(0).max(10),
    topics:z.array(z.number().int().min(2).max(14)).max(13)}),
});
export type Template=z.infer<typeof templateSchema>;
