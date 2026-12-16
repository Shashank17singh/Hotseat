"use client";

import { useRouter } from "next/navigation";
import { taskForQuestion } from "@/lib/lab";
import { practiceDraft } from "@/lib/practice";
import { writeSetupDraft } from "@/lib/storage";
import type { Session } from "@/lib/types";

export function SkillPractice({ session, skill }: { session: Session; skill: string }) {
  const router = useRouter();
  return (
    <button type="button" className="btn" onClick={() => {
      const weakest = session.report?.questions.filter(q=>q.assessed && session.plan.questions.some(p=>p.competency===skill && p.id===q.id))
        .sort((a,b)=>a.score-b.score)[0];
      const task = taskForQuestion(weakest?.id);
      if (session.config.placement && task) {
        router.push("/practice?mode="+task.language+"&exercise="+task.id);
        return;
      }
      if ((session.defence || session.config.placement) && weakest) {
        router.push("/practice?mode=review&item="+encodeURIComponent(session.id+":"+weakest.id));
        return;
      }
      if (session.config.placement && skill === "SQL") { router.push("/practice?mode=sql"); return; }
      if (session.config.placement && skill === "Data structures and algorithms") { router.push("/practice?mode=javascript"); return; }
      writeSetupDraft(practiceDraft(session, skill));
      router.push("/setup");
    }}>Practise {skill}</button>
  );
}
