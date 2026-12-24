import { expect,it } from "vitest";
import { execFileSync } from "node:child_process";
import { defencePlan,defenceReply,projectPlan } from "@/lib/defence";
import { gradingCases } from "@/lib/grading-cases";
import { tasks,taskForQuestion } from "@/lib/lab";
import { customPlan,placementPlan,repeatSetup } from "@/lib/placement";
import { readiness } from "@/lib/readiness";
import { guidedReport } from "@/lib/practice";
import { scorecard } from "@/lib/score";
import { interviewSummary,summariesSchema } from "@/lib/summaries";
import { PlanSchema, TurnRequestSchema } from "@/lib/types";
import { config,session,turn } from "./fixtures";

it("verifies all bank outputs and unique practice IDs against the source exercises",{timeout:20000},()=>{
  execFileSync(process.execPath,["scripts/build-bank.mjs","--check"]);
  expect(tasks).toHaveLength(102);
  expect(new Set(tasks.map(t=>t.id)).size).toBe(tasks.length);
  for(const t of tasks){
    expect(taskForQuestion("campus-"+t.id)).toBe(t);
    expect(t.id.length).toBeLessThanOrEqual(13);
    expect(gradingCases(t).length).toBeGreaterThan(t.cases.length);
  }
});

it("validates custom mixes from one question through the maximum across rotations",()=>{
  for (let n=0;n<54;n++) {
    const plan = customPlan("Project",n,"accenture","hard",{javascript:10,sql:8,topics:[2,12]});
    expect(PlanSchema.parse(plan).questions).toHaveLength(20);
    expect(plan.questions.at(-2)?.question).toContain("Project");
  }
  expect(customPlan("",0,"general","easy",{javascript:0,sql:1,topics:[]}).questions).toHaveLength(1);
  for(const topics of [[],[1],[3,3],[18]]) {
    expect(()=>customPlan("",0,"general","medium",{javascript:0,sql:0,topics})).toThrow();
  }
  expect(()=>customPlan("",0,"general","medium",{javascript:10,sql:10,topics:[4]})).toThrow();
  expect(repeatSetup(session({plan:placementPlan("Old project",2,"infosys")}),"infosys")).toMatchObject({project:"Old project",variant:2});
});

it("uses measured outcomes instead of dates and distinguishes rating from model training",()=>{
  const [question] = defencePlan(["Ranked response pairs against RLHF rubrics"]).questions;
  expect(question.competency).toBe("Response evaluation");
  const ask=(answer:string)=>defenceReply(TurnRequestSchema.parse({config,question:question.question,exchange:[turn(1,{answer})],allowFollowUp:true})).followUp;
  expect(ask("In 2025 we labelled 1,200 responses with 95% agreement.")).toContain("95%");
  expect(ask("In 2026 I reviewed 1,200 responses.")).toContain("1,200 responses");
  expect(ask("I began in 2025.")).toContain("rubric");
  const plan = projectPlan({name:"A".repeat(80),stack:"Supabase NLP "+"B".repeat(125),feature:"C".repeat(180)});
  expect(PlanSchema.parse(plan).questions).toHaveLength(8);
  expect(plan.questions[3].question).toContain("Supabase");
  expect(plan.questions[4].competency).toBe("Model evaluation");
});

it("keeps partial scores out of averages, and separates strict, custom and regular rounds",()=>{
  const plan=placementPlan("",0);
  const s=session({plan,status:"complete",config:{...config,placement:true,selfReview:true,questionCount:15},
    turns:plan.questions.map((q,i)=>turn(i+1,{questionId:q.id,skipped:i>0,answer:"",code:i===0?"answer":undefined}))});
  const report=guidedReport(s,{},{[plan.questions[0].id]:{passed:10,total:10}});
  const full = {...s,report};
  expect(scorecard(full).find(row=>row.label==="SQL")?.score).toBe(0);
  const part={...s,id:"partial",createdAt:s.createdAt+1,turns:s.turns.slice(0,1)};
  const partial={...part,report:guidedReport(part,{},{[plan.questions[0].id]:{passed:10,total:10}})};
  expect(partial.report.overall).toBe(100);
  const strict={...full,id:"strict",strict:true,timeLimitMinutes:30};
  const custom={...full,id:"custom",practiceSetup:{variant:0,project:"private project",custom:{javascript:1,sql:1,topics:[2,3]}}};
  const synced=summariesSchema.parse([full,partial,strict,custom].map(interviewSummary));
  expect(JSON.stringify(synced)).not.toContain("private project");
  const groups = readiness([],synced);
  expect(groups).toHaveLength(3);
  expect(groups[0]).toMatchObject({partial:1,count:1,average:7,latest:7,change:undefined});
  expect(groups[0].recent[0].coverage).toEqual({total:15,assessed:15,answered:1});
});
