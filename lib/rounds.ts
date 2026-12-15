import type { PlannedQuestion } from "./types";

// Original scenarios for practice. No employer question banks or hiring forecasts.
export const tracks = {
  general: ["General software", "Core software engineering", 0],
  hcltech: ["HCLTech", "Networks, cloud and incident response", 0],
  tcs: ["TCS", "Programming, SQL and service delivery", 1],
  infosys: ["Infosys", "Algorithms, object design and APIs", 2],
  wipro: ["Wipro", "Testing, support and release quality", 0],
  accenture: ["Accenture", "Cloud migration, integration and clients", 1],
} as const;
export type Track = keyof typeof tracks;
type Scenario = [string, string, string, string];
const sets: Record<Exclude<Track, "general">, Scenario[]> = {
  hcltech: [
    ["Networking", "A site opens by IP address but fails by name on the office network. What would you check first?", "Compare name resolution inside and outside the office.", "I explained DNS resolution and a test that isolates it."],
    ["Virtualisation", "A virtual machine is running slowly while its host looks healthy. How would you investigate?", "Compare guest CPU, memory pressure and disk latency.", "I distinguished guest and host metrics."],
    ["Cloud computing", "A support portal has a short traffic spike every morning. How would you scale it without wasting capacity?", "Choose a signal and a safe scale-down rule.", "I considered startup time and spare capacity."],
    ["Incident response", "A customer service starts timing out during a shift change. What would you do and what would you hand over?", "Cover impact, mitigation and the next owner.", "I gave a clear escalation and handover plan."],
  ],
  tcs: [
    ["Algorithms", "How would you find the first non-repeating character in a large string while preserving its order?", "Think about two passes.", "I explained both time and space costs."],
    ["SQL", "Which customers placed more than three completed orders last month? Explain where WHERE and HAVING belong.", "Separate row filters from group filters.", "I explained the grouping and both filters."],
    ["Programming", "Two records have different IDs but the same business key. How would you detect duplicates without losing valid updates?", "Define equality before choosing a collection.", "I stated the duplicate rule and how to handle conflicts."],
    ["Delivery", "A client asks for a new export column the day before release. How would you decide whether it can ship?", "Consider consumers of the existing file.", "I checked compatibility and described a safe rollout."],
  ],
  infosys: [
    ["Algorithms", "How would you detect a cycle in a linked list with constant extra space?", "Compare two pointers moving at different speeds.", "I explained why the pointers meet and how to handle an empty list."],
    ["Object-oriented design", "Design a billing module that accepts a new discount rule without changing the checkout flow.", "Separate the rule from the caller.", "I showed where to add a new rule."],
    ["Web APIs", "A mobile client needs an older version of your API. How would you evolve the response safely?", "Distinguish additive and breaking changes.", "I gave a compatibility test and a migration plan."],
    ["Data structures", "A service repeatedly reads the same 100 records. How would you keep the most recently used items in memory?", "Combine lookup with ordering.", "I described how lookup and eviction work together."],
  ],
  wipro: [
    ["Testing", "How would you test a login page that temporarily locks an account after repeated failures?", "Include the boundary and recovery path.", "I included valid, invalid and recovery cases."],
    ["Debugging", "A bug happens only on one phone model. How would you make it reproducible?", "Compare versions, permissions and device state.", "I identified the smallest reproducible case."],
    ["Support", "A scheduled data import finished but the daily report is empty. How would you trace the missing rows?", "Check counts between stages.", "I located the first stage that lost records."],
    ["Deployment", "A hotfix corrects a calculation used by existing reports. How would you release and verify it?", "Include historical data in your checks.", "I described regression testing and rollback."],
  ],
  accenture: [
    ["Cloud computing", "A client wants to move one part of a legacy application to the cloud. Which part would you select first?", "Balance coupling, risk and a measurable benefit.", "I explained the migration boundary."],
    ["Integration", "How would you integrate two services that disagree about date formats and time zones?", "Define a common representation.", "I described validation and conversion at the boundary."],
    ["Databases", "How would you verify that a data migration preserved every invoice total?", "Use counts and business-level reconciliation.", "I explained how to detect and repair mismatches."],
    ["Communication", "An integration deadline is at risk because a dependency is late. What options would you offer the client?", "Explain the impact of each option.", "I gave a clear choice with trade-offs."],
  ],
};
export function tailor(questions: PlannedQuestion[], track: Track) {
  if (track === "general") return;
  sets[track].forEach(([competency, question, hint, criterion], i) => {
    const index = 6 + i;
    questions[index] = { ...questions[index], competency, question, hint,
      signals: [criterion, "I explained my first step.", "I used a specific example.", "I described how to check the outcome."] };
  });
}
