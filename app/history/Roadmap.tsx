"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readAnswerDraft, watchDraft, writeAnswerDraft } from "@/lib/answer-drafts";
import { preparationTasks } from "@/lib/readiness";

type Plan = { start:number; days:number; skills:{label:string}[]; done:number[] };
export function Roadmap({scope,skills,href}:{scope:string;skills:{label:string}[];href:string}) {
  const key = "plan/"+scope;
  const [plan,setPlan] = useState<Plan>(() => readAnswerDraft(key,{start:Date.now(),days:7,skills:skills.slice(0,4),done:[]}));
  const [confirm,ask] = useState(false);
  const [saved,setSaved] = useState(true);
  const tasks = preparationTasks(plan.skills,plan.days);
  const count = plan.done.filter(n=>n<plan.days).length;
  useEffect(()=>watchDraft(key,()=>{
    const current = readAnswerDraft<Plan|null>(key,null);
    if (current) setPlan(current);
  }),[key]);
  function update(change:(before:Plan)=>Plan) {
    let pending = true;
    function commit() {
      if (!pending) return;
      pending = false;
      window.removeEventListener("pagehide",commit);
      const before = readAnswerDraft(key,plan);
      const next = change(before);
      setSaved(writeAnswerDraft(key,next));
      setPlan(next);
    }
    // Serialise concurrent tabs and apply only the checkbox changed here.
    setPlan(change);
    if (!navigator.locks) return commit();
    // Navigation cancels queued Web Locks. Flush a pending edit against
    // the latest local copy before the document is discarded or suspended.
    window.addEventListener("pagehide",commit,{once:true});
    void navigator.locks.request("hotseat/"+key,commit).catch(commit);
  }
  function resize(days:number) {
    update(before=>{
      const prior = preparationTasks(before.skills,before.days), next = preparationTasks(before.skills,days);
      return {...before,days,done:before.done.filter(i=>i<days && prior[i]===next[i])};
    });
  }
  function toggle(index:number,checked:boolean) {
    update(before=>{
      if (preparationTasks(before.skills,before.days)[index]!==tasks[index]) return before;
      const done = new Set(before.done);
      if (checked) done.add(index);
      else done.delete(index);
      return {...before,done:[...done]};
    });
  }
  return <details className="ready-week">
    <summary>{plan.days === 7 ? "Seven-day practice plan" : plan.days+"-day practice plan"}</summary>
    <p className="field__help">Start with the weakest skills in this group. Check off each day on this device. Changing length keeps checkmarks only for unchanged tasks.</p>
    <div className="btn-row">
      <label className="field">Plan length
        <select className="input" value={plan.days} onChange={e=>resize(Number(e.target.value))}>
          {[7,14,30].map(n=><option key={n} value={n}>{n} days</option>)}
        </select>
      </label>
      <span role="status">{count} of {plan.days} days complete</span>
      <button type="button" className="textlink" onClick={()=>ask(!confirm)}>{confirm?"Cancel":"Refresh plan"}</button>
    </div>
    {confirm && <div className="notice">
      <p>Start again today with your latest scores? This clears the checkmarks for this plan.</p>
      <button className="btn" onClick={()=>{update(before=>({start:Date.now(),skills:skills.slice(0,4),days:before.days,done:[]}));ask(false);}}>Start fresh</button>
    </div>}
    {!saved && <p role="alert">Your plan could not be saved on this device.</p>}
    <ol className="lab-plan roadmap">
      {tasks.map((task,i)=>{
        const date = new Date(plan.start);
        date.setDate(date.getDate()+i);
        return <li key={i}><span>Day {i+1}<br/>{date.toLocaleDateString(undefined,{day:"numeric",month:"short"})}</span>
          <label><input type="checkbox" checked={plan.done.includes(i)} onChange={e=>toggle(i,e.target.checked)} />
            <span>{task}</span></label></li>;
      })}
    </ol>
    <div className="btn-row"><Link className="btn" href={href}>Practise now</Link>
      <Link className="textlink" href="/practice?mode=review&filter=due">Review due questions</Link></div>
  </details>;
}
