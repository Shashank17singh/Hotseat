import {it,expect} from "vitest";
import {evaluateResults,percent} from "@/lib/grading";
import {gradingCases} from "@/lib/grading-cases";
import {tasks} from "@/lib/lab";
import {placementPlan,customPlan,roundLevel,repeatSetup} from "@/lib/placement";
import {fromJob,remap,topicName,panels,panelPlan,type Panel} from "@/lib/studio";
import {dailyTask,localDay,streak} from "@/lib/training";
import {PlanSchema} from "@/lib/types";
import {config,session} from "./fixtures";
import {guidedReport} from "@/lib/practice";
import {meter,accountTokens} from "@/lib/server/token-usage";
import {price} from "@/lib/usage";
import {aiRoute} from "@/lib/server/route";

it("checks constant outputs, genuine partial passes and full solutions for every local exercise",()=>{
  for(const task of tasks){
    const rows=gradingCases(task);
    const values=rows.map(r=>JSON.stringify(r.expected));
    expect(new Set(values).size).toBeGreaterThan(1);
    for(const output of new Set(values)){
      const grade=evaluateResults(values.map(v=>({actual:output,passed:output===v})));
      expect(percent(grade),task.id).toBe(0);
      expect(grade.constant).toBe(true);
    }
    expect(percent(evaluateResults(values.map(actual=>({actual,passed:true}))))).toBe(100);
  }
  expect(percent(evaluateResults([{actual:0,passed:true},{actual:1,passed:false}]))).toBe(50);
});
it("uses the whole standard bank and retains original repeat settings",()=>{
  for(const track of ["hcltech","tcs","infosys"] as const){
    const rounds=Array.from({length:54},(_,i)=>placementPlan("",i,track));
    expect(new Set(rounds.map(p=>p.questions[0].id)).size).toBe(54);
    expect(new Set(rounds.map(p=>p.questions[1].id)).size).toBe(48);
    const old=session({plan:rounds[0],practiceSetup:{variant:6,project:""}});
    expect(repeatSetup(old,track).variant).toBe(0);
  }
});
it("retains networking, separates database scenarios and avoids irrelevant hard prompts",()=>{
  const before=placementPlan("",0,"hcltech").questions;
  const after=placementPlan("",1,"hcltech").questions;
  const selection=remap(before,after,{sql:0,javascript:0,topics:[6,9]});
  expect(selection.mix.topics).toEqual([7]);expect(selection.missing).toEqual(["Incident response"]);
  expect(topicName(after,5)).not.toBe(topicName(after,9));
  expect(placementPlan("",1,"tcs","hard").questions[8].question).toContain("boundary");
  expect(fromJob("AWS and SQL database testing",before)).toEqual({sql:1,javascript:0,topics:[4,5,8,11]});
});
it("adapts to comparable custom rounds only",()=>{
  const mix={javascript:0,sql:1,topics:[]},plan=customPlan("",0,"hcltech","medium",mix);
  const s=session({plan,config:{...config,placement:true,questionCount:1,company:"HCLTech"},
    practiceSetup:{variant:0,project:"",custom:mix},status:"complete"});
  const report=guidedReport(s,{});
  report.overall=92;report.questions[0].assessed=true;
  expect(roundLevel("adaptive",[{...s,report}],"HCLTech",config.role,mix)).toBe("hard");
  expect(roundLevel("adaptive",[{...s,report}],"HCLTech",config.role)).toBe("medium");
  report.questions[0].assessed=false;
  expect(roundLevel("adaptive",[{...s,report}],"HCLTech",config.role,mix)).toBe("medium");
});
it("keeps five unique prompts per simulation and uses calendar days for streaks",()=>{
  for(const p of Object.keys(panels) as Panel[]){
    expect(PlanSchema.parse(panelPlan(p,"Developer","hard")).questions).toHaveLength(5);
  }
  const day=localDay(new Date(2026,11,24,23));
  expect(streak(new Set([day-3,day-2,day-1]),day)).toBe(3);
  expect(streak(new Set([day-3,day]),day)).toBe(1);
  expect(dailyTask(day).language).not.toBe(dailyTask(day+1).language);
});
it("isolates concurrent requests and calculates user-entered rates",async()=>{
  const values=await Promise.all([2,7].map(n=>meter.run([],async()=>{
    accountTokens("test",n,3);await Promise.resolve();accountTokens("test",1,0);
    return meter.getStore()?.[0]?.input;
  })));
  expect(values).toEqual([3,8]);
  expect(price({model:"test",input:200000,output:50000,calls:1,priceIn:"2",priceOut:"4"})).toBeCloseTo(.6);
});
it("only returns token counts for successful requests using a personal key",async()=>{
  const route=aiRoute(async()=>{
    accountTokens("test-model",113,5);
    return {ok:true};
  });
  const request=(headers:Record<string,string>)=>route(new Request("https://example.test/api/test",{headers}));
  const [own,shared,bad]=await Promise.all([
    request({"x-hotseat-provider":"openai","x-openai-key":"unit-test"}),
    request({"x-hotseat-provider":"shared"}),
    request({"x-hotseat-provider":"openai"}),
  ]);
  expect(own.status).toBe(200);
  expect(JSON.parse(own.headers.get("x-hotseat-usage")!)).toEqual([{model:"test-model",input:113,output:5}]);
  expect(own.headers.get("cache-control")).toBe("no-store");
  expect(shared.ok).toBe(true);
  expect(bad.ok).toBe(false);
  for(const r of [shared,bad])expect(r.headers.has("x-hotseat-usage")).toBe(false);
});
