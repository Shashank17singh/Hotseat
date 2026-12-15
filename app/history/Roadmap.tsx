"use client";

import Link from "next/link";
import { useState } from "react";
import { readAnswerDraft, writeAnswerDraft } from "@/lib/answer-drafts";
import { preparationTasks } from "@/lib/readiness";

type Plan = { start:number; days:number; skills:{label:string}[]; done:number[] };
export function Roadmap({scope,skills,href}:{scope:string;skills:{label:string}[];href:string}) {
  const key = "plan/"+scope;
  const [plan,setPlan] = useState<Plan>(() => readAnswerDraft(key,{start:Date.now(),days:7,skills:skills.slice(0,4),done:[]}));
  const [confirm,ask] = useState(false);
  const [saved,setSaved] = useState(true);
  const tasks = preparationTasks(plan.skills,plan.days);
  const count = plan.done.filter(n=>n<plan.days).length;
  function update(next:Plan) {
    setSaved(writeAnswerDraft(key,next));
    setPlan(next);
  }
  return <details className="ready-week">
    <summary>{plan.days === 7 ? "Seven-day practice plan" : plan.days+"-day practice plan"}</summary>
    <p className="field__help">Start with the weakest skills in this group. Check off each day on this device. Refresh your plan when your priorities change.</p>
    <div className="btn-row">
      <label className="field">Plan length
        <select className="input" value={plan.days} onChange={e=>update({...plan,days:Number(e.target.value)})}>
          {[7,14,30].map(n=><option key={n} value={n}>{n} days</option>)}
        </select>
      </label>
      <span role="status">{count} of {plan.days} days complete</span>
      <button type="button" className="textlink" onClick={()=>ask(!confirm)}>{confirm?"Cancel":"Refresh plan"}</button>
    </div>
    {confirm && <div className="notice">
      <p>Start again today with your latest scores? This clears the checkmarks for this plan.</p>
      <button className="btn" onClick={()=>{update({start:Date.now(),skills:skills.slice(0,4),days:plan.days,done:[]});ask(false);}}>Start fresh</button>
    </div>}
    {!saved && <p role="alert">Your plan could not be saved on this device.</p>}
    <ol className="lab-plan roadmap">
      {tasks.map((task,i)=>{
        const date = new Date(plan.start);
        date.setDate(date.getDate()+i);
        return <li key={i}><span>Day {i+1}<br/>{date.toLocaleDateString(undefined,{day:"numeric",month:"short"})}</span>
          <label><input type="checkbox" checked={plan.done.includes(i)} onChange={e=>update({...plan,
            done:e.target.checked?[...plan.done,i]:plan.done.filter(n=>n!==i)})} />
            <span>{task}</span></label></li>;
      })}
    </ol>
    <div className="btn-row"><Link className="btn" href={href}>Practise now</Link>
      <Link className="textlink" href="/practice?mode=review&filter=due">Review due questions</Link></div>
  </details>;
}
