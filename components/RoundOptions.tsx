"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Level } from "../lib/placement";

export function RoundOptions({level, setLevel, minutes, setMinutes, typed, strict, setStrict}: {
  strict:boolean; setStrict:(on:boolean)=>void;
  level:Level; setLevel:(value:Level)=>void;
  minutes:number; setMinutes:(value:number)=>void; typed:boolean;
}) {
  return <>
    {typed && <label className="tick strict-choice">
      <input type="checkbox" checked={strict} onChange={e => {
        const on = e.target.checked;
        setStrict(on);
        if (on && !minutes) setMinutes(30);
        if (on && level !== "hard") setLevel("medium");
      }}/>
      <span>Strict simulation
        <small>Timed, one pass, no hints or test runs before submission.</small>
      </span>
    </label>}
    <label className="field"><span className="field__label">Round difficulty</span>
      <select className="input" value={level} onChange={e => setLevel(e.target.value as Level)}>
        {!strict && <option value="adaptive">Adaptive</option>}
        {!strict && <option value="easy">Easy · guided prompts</option>}
        <option value="medium">Medium · standard</option>
        <option value="hard">Hard · extra constraints</option>
      </select>
      {level === "adaptive" && <span className="field__help">Starts at medium. Later rounds use your last three complete rounds for this role and track on this device.</span>}
    </label>
    <label className="field"><span className="field__label">Interview timer</span>
      <select className="input" value={typed ? minutes : 0} disabled={!typed} onChange={e => setMinutes(Number(e.target.value))}>
        {!strict && <option value="0">Untimed</option>}
        {[15,30,45,60].map(n => <option value={n} key={n}>{n} minutes</option>)}
      </select>
      {!typed ? <span className="field__help">Choose typed answers to use a timed round.</span> :
        minutes > 0 && <span className="field__help">Starts when you begin and continues during breaks. At zero, your draft is submitted for review. Blank answers score zero.</span>}
    </label>
  </>;
}

export function RoundTimer({until, onExpire}:{until:number;onExpire:()=>void}) {
  const [seconds, setSeconds] = useState<number>();
  const expire = useEffectEvent(onExpire);
  useEffect(() => {
    let finished = false;
    function tick() {
      if (finished) return;
      const remaining = Math.max(0,Math.ceil((until-Date.now())/1000));
      setSeconds(remaining);
      if (!remaining) { finished = true; expire(); }
    }
    const id = window.setInterval(tick,500);
    document.addEventListener("visibilitychange",tick);
    window.addEventListener("pageshow",tick);
    tick();
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange",tick);
      window.removeEventListener("pageshow",tick);
    };
  },[until]);
  if (seconds === undefined) return null;
  return <strong role="timer" className="round-timer" data-urgent={seconds <= 60}>
    {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")} left
  </strong>;
}
