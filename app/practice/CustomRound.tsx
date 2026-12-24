"use client";

import {topicName} from "@/lib/studio";
import type { Mix } from "@/lib/placement";
import type { PlannedQuestion } from "@/lib/types";

export function CustomRound({mix,update,questions}:{mix:Mix;update:(value:Mix)=>void;questions:PlannedQuestion[]}) {
  return <fieldset className="custom-round">
    <legend>Choose your questions</legend>
    <div className="btn-row">
      {(["javascript","sql"] as const).map(key=><label className="field" key={key}>
        <span className="field__label">{key==="sql"?"SQL":"JavaScript"} questions</span>
        <select className="input" value={mix[key]} onChange={e=>update({...mix,[key]:Number(e.target.value)})}>
          {Array.from({length:11},(_,i)=><option value={i} key={i}>{i}</option>)}
        </select>
      </label>)}
    </div>
    <div className="lab-heading"><strong>Discussion topics</strong>
      <button className="textlink" type="button" onClick={()=>update({...mix,topics:mix.topics.length?[]:questions.slice(2).map((_,i)=>i+2)})}>{mix.topics.length?"Clear topics":"Select all topics"}</button>
    </div>
    {questions.slice(2).map((q,i)=><label className="tick" key={q.id}>
      <input type="checkbox" checked={mix.topics.includes(i+2)} onChange={e=>update({...mix,topics:e.target.checked?
        [...mix.topics,i+2].sort((a,b)=>a-b):mix.topics.filter(n=>n!==i+2)})} />
      <span>{topicName(questions,i+2)}</span>
    </label>)}
    <p role="status">{mix.javascript+mix.sql+mix.topics.length} selected · Choose 1 to 20 questions.</p>
  </fieldset>;
}
