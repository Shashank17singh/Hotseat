"use client";

import { useState } from "react";
import { gradeCode,percent,type Grade } from "@/lib/grading";
import type { Task } from "@/lib/lab";

export function GradeSolution({task,code}:{task:Task;code:string}) {
  const [running,setRunning] = useState(false);
  const [result,setResult] = useState<{code:string;grade?:Grade}>();
  async function submit() {
    setRunning(true);
    try { setResult({code,grade:await gradeCode(task,code)}); }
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
  </div>;
}
