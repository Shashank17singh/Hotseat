import { DIFFICULTIES, INTERVIEW_TYPES, SENIORITIES, labelOf } from "./catalog";
import { scorecard } from "./score";
import type { Session } from "./types";

const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const list = (name: string, items: string[]) => items.length
  ? `<h2>${name}</h2><ul>${items.map((text) => `<li>${escape(text)}</li>`).join("")}</ul>` : "";

export function reportHtml(session: Session) {
  const { report, config, plan } = session;
  if (!report) throw new Error("Finish the interview before exporting a report.");
  const details = [config.company && `${config.company} simulation`, labelOf(SENIORITIES, config.seniority),
    config.placement ? "Placement" : labelOf(INTERVIEW_TYPES, config.type), labelOf(DIFFICULTIES, config.difficulty),
    new Date(session.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })].filter(Boolean).join(" · ");
  const rows = (requirements: boolean) => scorecard(session, requirements).map((item) =>
    `<tr><th scope="row">${escape(item.label)}</th><td>${item.score ?? "Not assessed"}</td></tr>`,
  ).join("");
  const questions = plan.questions.map((question, index) => {
    const review = report.questions.find((item) => item.id === question.id);
    if (!review?.assessed) return "";
    const feedback = [["What worked", review.whatWorked], ["Next time", review.whatToImprove], ["Example", review.betterAnswer]]
      .filter(([, value]) => value).map(([title, value]) => `<p><strong>${title}</strong> · ${escape(value)}</p>`).join("");
    const moments = review.moments?.map((item) => {
      const turn = session.turns.find((entry) => entry.id === item.turnId);
      const time = `${Math.floor(item.start / 60)}:${String(Math.floor(item.start % 60)).padStart(2, "0")}`;
      return `<p>${turn?.kind === "follow_up" ? "Follow-up" : "Answer"} · ${time} · ${escape(item.note)}</p>`;
    }).join("") ?? "";
    return `<article><h3>${index + 1}. ${escape(question.competency)} · ${review.score}/100</h3><p>${escape(question.question)}</p>${feedback}${moments}</article>`;
  }).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hotseat · ${escape(config.role)}</title>
<style>
body{margin:0 auto;max-width:48rem;padding:clamp(1rem,5vw,4rem);font:16px/1.55 system-ui,sans-serif;color:#182337;overflow-wrap:anywhere}
header{border-top:5px solid #244eb9;padding-top:1rem}small{font-weight:650;letter-spacing:.08em;color:#244eb9}
h1,h2,h3{line-height:1.25;margin-bottom:.5rem}h2{margin-top:2rem}p{margin:.5rem 0}
b{font-size:2.5rem;color:#244eb9;font-variant-numeric:tabular-nums}
table{border-collapse:collapse;width:100%}th{text-align:left;font-weight:500}td{text-align:right;font-weight:650}
td,th,article{border-top:1px solid #cbd4e6;padding:.65rem 0}article, tr{break-inside:avoid}
@media print{body{padding:0;font-size:11pt}h2{break-after:avoid}}
</style></head><body><header><small>HOTSEAT · ${config.selfReview ? "SELF-ASSESSMENT" : "AI PRACTICE REPORT"}</small>
<h1>${escape(config.role)}</h1><p>${escape(details)}</p><b>${report.overall}/100</b> · ${escape(report.verdict)}
<p>${escape(report.summary)}</p></header>
<h2>Skills</h2><table>${rows(false)}</table>
${plan.jobRequirements?.length ? `<h2>Job requirements</h2><table>${rows(true)}</table>` : ""}
${list("What worked", report.strengths)}${list("What to improve", report.improvements)}
<h2>Question review</h2>${questions}${list("Next steps", report.nextSteps)}
</body></html>`;
}
