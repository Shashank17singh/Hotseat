import { gradingCases } from "./grading-cases";
import { taskForQuestion, type Task } from "./lab";
import type { Session } from "./types";

export type Grade = { passed: number; total: number; error?: string };
export type Grades = Record<string, Grade>;
export const percent = ({passed,total}: Grade) => Math.round(100 * passed / total);

// Always evaluate the submitted text in the same isolated worker as the lab.
// Loading failures are retryable and must never count as incorrect submissions.
export function gradeCode(task: Task, source: string): Promise<Grade> {
  const cases = gradingCases(task);
  const total = cases.length;
  if (!source.trim()) return Promise.resolve({passed:0,total,error:"No code submitted."});
  return new Promise((resolve,reject) => {
    if (task.language !== "javascript" && task.language !== "sql") return reject(Error("Local tests only."));
    const worker = new Worker("/lab/v1/" + task.language + ".js", {type:"module"});
    function finish(result?: Grade) {
      window.clearTimeout(timer);
      worker.terminate();
      if (result) resolve(result);
      else reject(Error("Local tests unavailable. Reload the practice files and retry."));
    }
    let timer = window.setTimeout(() => finish(), 30000);
    worker.onerror = worker.onmessageerror = () => finish();
    worker.onmessage = ({data}) => {
      if (data.ready) {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => finish({passed:0,total,error:"Time limit exceeded."}), 4000);
      } else if (data.results?.length === total) {
        finish({passed:data.results.filter((r: {passed:boolean}) => r.passed).length,total});
      } else if (data.error && !data.unavailable) {
        finish({passed:0,total,error:String(data.error).slice(0,240)});
      } else finish();
    };
    worker.postMessage({source,cases});
  });
}

export async function placementGrades(session: Session) {
  const grades: Grades = {};
  if (session.config.placement) {
    for (const turn of session.turns) {
      const task = taskForQuestion(turn.questionId);
      if (task && turn.kind === "main" && !turn.skipped) {
        grades[turn.questionId] = await gradeCode(task,turn.code ?? "");
      }
    }
  }
  return grades;
}
