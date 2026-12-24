"use client";

import {dailyTask,localDay} from "@/lib/training";
import {writeAnswerDraft} from "@/lib/answer-drafts";
import { useState } from "react";
import { gradeCode,percent,type Grade } from "@/lib/grading";
import type { Task } from "@/lib/lab";

export function GradeSolution({task,code}:{task:Task;code:string}) {
  const [challenge,setChallenge]=useState("");
  const [running,setRunning] = useState(false);
  const [result,setResult] = useState<{code:string;grade?:Grade}>();
  async function submit() {
    setRunning(true);
    setChallenge("");
    try {
      const grade=await gradeCode(task,code);
      const day=localDay(new Date());
      if(grade.passed===grade.total&&dailyTask(day).id===task.id){
        setChallenge(writeAnswerDraft("daily/"+day,true)?"Daily challenge complete.":"Passed, but daily progress could not be saved.");
      }
      setResult({code,grade});
    }
    catch { setResult({code}); }
    finally { setRunning(false); }
  }
  const grade = result?.grade;
  return <div className="lab-example">
    <button className="btn" type="button" onClick={submit} disabled={running || !code.trim()}>
      {running?"Checking…":"Check all cases"}
    </button>
    <p className="field__help" role="status">{result?.code!==code ? "Includes hidden cases. This practice check stays out of your interview scores." :
      !grade ? "Could not load the local runner. Try again." :
      grade.passed+" of "+grade.total+" tests passed · "+percent(grade)+"/100. "+(grade.error ?? (grade.passed<grade.total ? task.hint : "All checks passed."))}</p>
    {challenge&&<p role="status">{challenge}</p>}
  </div>;
}
