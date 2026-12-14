"use client";

import { useRouter } from "next/navigation";
import { practiceDraft } from "@/lib/practice";
import { writeSetupDraft } from "@/lib/storage";
import type { Session } from "@/lib/types";

export function SkillPractice({ session, skill }: { session: Session; skill: string }) {
  const router = useRouter();
  return (
    <button type="button" className="btn" onClick={() => {
      if (session.config.placement && skill === "SQL") { router.push("/practice?mode=sql"); return; }
      if (session.config.placement && skill === "Data structures and algorithms") { router.push("/practice?mode=javascript"); return; }
      writeSetupDraft(practiceDraft(session, skill));
      router.push("/setup");
    }}>Practise {skill}</button>
  );
}
