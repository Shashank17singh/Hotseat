"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import type {Session} from "@/lib/types";
import {readAnswerDraft,watchDraft,writeAnswerDraft,answerDrafts} from "@/lib/answer-drafts";
import {dailyTask,localDay,streak} from "@/lib/training";

export function Preparation({sessions}:{sessions:Session[]}){
  const [target,setTarget]=useState(()=>readAnswerDraft("target-date",""));
  const [now,refresh]=useState(()=>new Date());
  const [saved,setSaved]=useState(true);
  useEffect(()=>{
    const tick=()=>refresh(new Date());
    const timer=setInterval(tick,60000);
    const reload=watchDraft("target-date",()=>setTarget(readAnswerDraft("target-date","")));
    window.addEventListener("storage",tick);
    return ()=>{clearInterval(timer);reload();window.removeEventListener("storage",tick);};
  },[]);
  const day=localDay(now),task=dailyTask(day);
  const days=new Set(sessions.filter(s=>s.report&&s.turns.some(t=>!t.skipped&&(t.answer||t.code))).map(s=>localDay(new Date(s.updatedAt))));
  let done=false;
  try {
    for(const [key] of answerDrafts())if(key.startsWith("daily/")){
      const date=Number(key.slice(6));days.add(date);if(date===day)done=true;
    }
  }catch{/* Progress storage is optional. */}
  const delta=Date.parse(target)/86400000-day;
  const run=streak(days,day);
  return <section className="section prep-board" aria-label="Preparation dashboard">
    <div><h2>Daily challenge</h2>
      <Link className="textlink" href={"/practice?mode="+task.language+"&exercise="+task.id}>{task.title} · {task.language==="sql"?"SQL":"JavaScript"}</Link>
      <p className="field__help">{done?"Completed today":"Pass all cases to complete today’s challenge."}</p>
    </div>
    <div><h3>{run} day{run===1?"":"s"} in a row</h3><p className="field__help">Finish an interview with an answer or solve the daily challenge. Last seven days on this device</p>
      <div className="practice-days">{Array.from({length:7},(_,i)=>{
        const date=day-6+i, label=new Date(date*86400000).toLocaleDateString("en-IN",{weekday:"short",timeZone:"UTC"});
        return <span key={date} aria-label={label+(days.has(date)?" practised":" inactive")} data-done={days.has(date)}>{label}{days.has(date)?" ✓":""}</span>;
      })}</div>
    </div>
    <div><label className="field">Interview date<input className="input" type="date" value={target} onChange={e=>{
      const v=e.target.value;setTarget(v);setSaved(writeAnswerDraft("target-date",v||undefined));
    }}/></label>
    <p className="field__help" role="status">{!saved?"Could not save this date.":!target?"Set a date for your countdown.":delta<0?"Choose your next date.":delta===0?"Interview today":delta===1?"Interview tomorrow":delta+" days remaining"}</p></div>
  </section>;
}

export function Radar({axes}:{axes:{label:string;value:number}[]}){
  if(axes.length<3)return null;
  const points=(values:number[])=>values.map((v,i)=>{
    const angle=2*Math.PI*i/axes.length;
    return [110+v*Math.sin(angle),110-v*Math.cos(angle)].join(",");
  }).join(" ");
  return <svg className="skill-radar" viewBox="0 0 220 220" role="img" aria-label={"Topic scores · "+axes.map(a=>a.label+" "+a.value).join(", ")}>
    {[25,50,75,100].map(v=><polygon key={v} points={points(axes.map(()=>v*.78))} stroke="currentColor" strokeOpacity=".28" fill="none"/>)}
    <polygon points={points(axes.map(a=>a.value*.78))} stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity=".2"/>
    {axes.map(({label},i)=>{
      const [x,y]=points(axes.map(()=>94)).split(" ")[i].split(",");
      return <text key={label} textAnchor="middle" x={x} y={y} dy={4} fontSize={11} fill="currentColor">{i+1}</text>;
    })}
  </svg>;
}
