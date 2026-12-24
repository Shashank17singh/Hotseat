"use client";
import {useEffect,useState} from "react";
import {answerDrafts,writeAnswerDraft} from "@/lib/answer-drafts";
import {templateSchema, type Template} from "@/lib/studio";

function list(){
  try {return answerDrafts().flatMap(([key,value])=>{
    if(!key.startsWith("template/")) return [];
    const parsed=templateSchema.safeParse(value);
    return parsed.success?[{key,entry:parsed.data}]:[];
  }).sort((a,b)=>a.entry.name.localeCompare(b.entry.name));} catch{return [];}
}

export function Workshop({current,apply,generate,valid}:{current:Omit<Template,"name">;apply:(t:Template)=>void;generate:(text:string)=>void;valid:boolean}){
  const [text,setText]=useState("");
  const [name,setName]=useState("");
  const [items,setItems]=useState<ReturnType<typeof list>>([]);
  const [notice,notify]=useState("");
  useEffect(()=>{
    const refresh=()=>setItems(list());
    queueMicrotask(refresh);
    window.addEventListener("storage",refresh);
    return ()=>window.removeEventListener("storage",refresh);
  },[]);
  function save(){
    if(list().some(i=>i.entry.name.toLowerCase()===name.trim().toLowerCase()))return notify("Choose a different template name.");
    if(!valid||!writeAnswerDraft("template/"+crypto.randomUUID(),{...current,name:name.trim()}))return notify("Could not save. Check the round and browser storage.");
    setItems(list());setName("");notify("Template saved on this device.");
  }
  return <>
    <details className="lab-example">
      <summary>Build from a job description</summary>
      <label className="field">Job description<textarea className="input" maxLength={8000} rows={5} value={text} onChange={e=>setText(e.target.value)} placeholder="Paste the skills and responsibilities"/></label>
      <p className="field__help">Matches keywords to the current question set on this device. The posting stays in this form. Review your selection before starting.</p>
      <button type="button" className="btn" disabled={!text.trim()} onClick={()=>generate(text)}>Suggest questions</button>
    </details>
    <details className="lab-example">
      <summary>Round templates ({items.length})</summary>
      <p className="field__help">Save the current settings, role, project and question set on this device. Templates are included in your backup.</p>
      {items.map(({key,entry})=><div key={key} className="btn-row">
        <button type="button" className="btn" onClick={()=>{apply(entry);notify("Loaded "+entry.name+".");}}>Load {entry.name}</button>
        <button type="button" className="textlink" aria-label={"Remove "+entry.name} onClick={()=>{
          notify(writeAnswerDraft(key)?"Template removed.":"Could not remove this template.");setItems(list());
        }}>Remove</button>
      </div>)}
      <label className="field">Template name<input className="input" maxLength={50} value={name} onChange={e=>setName(e.target.value)}/></label>
      <button className="btn" disabled={!name.trim()||!valid||items.length>=30} type="button" onClick={save}>Save current round</button>
      <p role="status" className="field__help">{items.length>=30?"Remove a template to save another.":notice}</p>
    </details>
  </>;
}
