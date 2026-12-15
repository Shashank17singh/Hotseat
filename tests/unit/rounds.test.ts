import { expect, it } from "vitest";
import { session, config } from "./fixtures";
import { placementPlan, roundLevel } from "@/lib/placement";
import { initialState, reduce } from "@/lib/session";
import { guidedReport } from "@/lib/practice";
import { interviewSummary } from "@/lib/summaries";
import { PlanSchema } from "@/lib/types";
import { tracks, type Track } from "@/lib/rounds";

const setup = () => session({
  timeLimitMinutes:15,config:{...config,company:"HCLTech",questionCount:15,placement:true,selfReview:true},
  deviceMode:"typed",plan:placementPlan("",0,"hcltech"),
});

it("timed rounds preserve a code draft across reloads, skip blank answers and end only once", () => {
  const first = reduce(initialState(setup()),{type:"begin"});
  const typed = reduce(reduce(first,{type:"spoken"}),{type:"edit_code",code:"function solve(){return []}"});
  const resume = reduce(initialState(typed.session),{type:"begin"});
  expect(resume.session.deadline).toBe(first.session.deadline);
  const done = reduce(resume,{type:"timeout"});
  expect(done.session.turns).toHaveLength(15);
  expect(done.session.turns[0].code).toContain("return []");
  expect(done.session.turns.filter(t=>t.skipped)).toHaveLength(14);
  expect(reduce(done,{type:"timeout"})).toBe(done);
  expect(done.session.status).toBe("awaiting_report");
  expect(done.session.answerDraft).toBeUndefined();
});

it("uses actual local tests over checklist points, includes skipped skills, and excludes unreached skills", () => {
  const first = reduce(initialState(setup()),{type:"begin"});
  const typed = reduce(reduce(first,{type:"spoken"}),{type:"edit_code",code:"function solve(){}"});
  const s = reduce(typed,{type:"timeout"}).session;
  const id = s.turns[0].questionId;
  const report = guidedReport(s,{[id]:[0,1,2,3]},{[id]:{passed:0,total:5}});
  expect(report.questions[0].score).toBe(0);
  const row = interviewSummary({...s,status:"complete",report});
  expect(row?.skills.find(skill=>skill.label === "SQL")?.score).toBe(0);
  expect(JSON.stringify(row)).not.toContain("HCLTech");
  const short = {...s,turns:s.turns.slice(0,1)};
  const early = guidedReport(short,{},{[id]:{passed:3,total:5}});
  expect(early.overall).toBe(60);
  expect(interviewSummary({...short,report:early,status:"complete"})?.skills).toHaveLength(1);
});

it("adapts using only complete recent rounds for the same role and company", () => {
  const s = reduce(reduce(initialState(setup()),{type:"begin"}),{type:"timeout"}).session;
  const report = guidedReport(s,{});
  const complete = {...s,status:"complete" as const,report};
  const high = {...complete,createdAt:5,report:{...report,overall:95}};
  const assess = (history:typeof complete[]) => roundLevel("adaptive",history,"HCLTech",config.role);
  expect(assess([])).toBe("medium");
  expect(assess([complete])).toBe("easy");
  expect(assess([high])).toBe("hard");
  expect(assess([complete,high,high,high])).toBe("hard");
  expect(assess([{...high,config:{...config,placement:true,company:"TCS"}}])).toBe("medium");
  expect(assess([{...high,report:{...report,questions:report.questions.slice(0,3)}}])).toBe("medium");
  expect(roundLevel("easy",[high],"HCLTech",config.role)).toBe("easy");
});

it("validates guided and challenge prompts for every placement set", () => {
  for (const track of Object.keys(tracks) as Track[]) for (let i=0;i<3;i++) {
    const normal = placementPlan("",i,track);
    const easy = PlanSchema.parse(placementPlan("A".repeat(80),i,track,"easy"));
    const hard = PlanSchema.parse(placementPlan("A".repeat(80),i,track,"hard"));
    expect(easy.questions[0].question).toContain(normal.questions[0].hint);
    expect(hard.questions[9].signals).toHaveLength(5);
    expect(hard.questions[9].question).not.toBe(normal.questions[9].question);
  }
});
