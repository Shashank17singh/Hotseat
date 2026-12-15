import { expect,it } from "vitest";
import { claimList,defencePlan,defenceReply } from "@/lib/defence";
import { gradingCases } from "@/lib/grading-cases";
import { tasks } from "@/lib/lab";
import { preparationTasks } from "@/lib/readiness";
import { initialState,reduce } from "@/lib/session";
import { PlanSchema,TurnRequestSchema } from "@/lib/types";
import { config,session,turn } from "./fixtures";

it("builds a bounded interview from distinct résumé claims and chooses an angle for each",()=>{
  const claims = claimList("• Cut latency by 40%\n- Cut latency by 40%\n* Built a SQL report\nTrained a classifier\nDeployed to AWS");
  const plan = PlanSchema.parse(defencePlan(claims));
  expect(plan.questions.map(q=>q.competency)).toEqual(["Measuring outcomes","Data design","Model evaluation","Deployment","Technical choices"]);
  expect(()=>defencePlan([])).toThrow();
  expect(()=>defencePlan(["x".repeat(261)])).toThrow();
  expect(()=>defencePlan(Array(21).fill("test"))).toThrow();
  for (let i=1;i<=20;i++) {
    const items = Array.from({length:i},(_,j)=>"Claim "+j);
    const p = PlanSchema.parse(defencePlan(items));
    expect(items.every((claim,j)=>p.questions[j].question.includes(claim))).toBe(true);
  }
});

it("asks for ownership or measurement evidence once per claim",()=>{
  const ask = (answer:string)=>TurnRequestSchema.parse({config,question:"What did you do?",exchange:[turn(1,{answer})],allowFollowUp:true});
  const shared = ask("We worked together.");
  expect(defenceReply(shared).followUp).toContain("your own work");
  expect(defenceReply(ask("I measured 42.5% more")).followUp).toContain("42.5%");
  expect(defenceReply({...shared,allowFollowUp:false}).action).toBe("next");
  expect(defenceReply({...shared,exchange:[...shared.exchange,turn(2)]}).action).toBe("next");
});

it("blocks hints and clarifications in strict sessions even if a shortcut dispatches them",()=>{
  const first = reduce(initialState(session({strict:true})),{type:"begin"});
  const state = reduce(first,{type:"spoken"});
  expect(reduce(state,{type:"show_hint"})).toBe(state);
  expect(reduce(state,{type:"clarify",ask:"Hints?",answer:"Try an index."})).toBe(state);
});

it("adds fresh grading cases to all six exercises without changing the examples",()=>{
  for (const task of tasks) {
    const samples = task.cases.slice();
    const cases = gradingCases(task);
    expect(cases.length).toBeGreaterThan(samples.length);
    expect(cases.slice(0,samples.length)).toEqual(samples);
    expect(task.cases).toEqual(samples);
    expect(new Set(cases.map(t=>JSON.stringify(t.input))).size).toBe(cases.length);
  }
});

it("includes weak skills, spaced practice and a final comparison in each plan",()=>{
  expect(preparationTasks([],14)).toEqual([]);
  for (const n of [7,14,30]) {
    const tasks = preparationTasks([{label:"SQL"},{label:"Debugging"}],n);
    expect(tasks).toHaveLength(n);
    expect(tasks[0]).toContain("SQL");
    expect(tasks.join(" ")).toContain("Debugging");
    expect(tasks.at(-1)).toMatch(/Repeat/);
  }
});
