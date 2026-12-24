import type { PlannedQuestion } from "./types";

// Original scenarios for practice. No employer question banks or hiring forecasts.
export const tracks = {
  general: ["General software", "Core software engineering", 0],
  hcltech: ["HCLTech", "Networks, cloud and incident response", 0],
  tcs: ["TCS", "Programming, SQL and service delivery", 1],
  infosys: ["Infosys", "Algorithms, object design and APIs", 2],
  wipro: ["Wipro", "Testing, support and release quality", 0],
  accenture: ["Accenture", "Cloud migration, integration and clients", 1],
  cognizant: ["Cognizant", "Application support, data and automation", 2],
  capgemini: ["Capgemini", "Software delivery, APIs and testing", 1],
} as const;
export type Track = keyof typeof tracks;
type Scenario = [string, string, string, string];
const sets: Record<Exclude<Track, "general">, Scenario[]> = {
  cognizant: [
    ["Automation","A nightly job imports a file twice. How would you make a restart safe?","Consider an import identifier.","I made replays idempotent."],
    ["Testing","A customer imports a CSV from Excel. Which three cases would you test first?","Think of quoting, encodings and empty fields.","I covered malformed and valid rows."],
    ["Cloud computing","Your function works locally but times out in the cloud. Which measurements would you collect?","Separate start-up time from downstream latency.","I isolated the slow step."],
    ["Support","Users see yesterday’s balance after a successful payment. What would you check and communicate?","Consider cache invalidation and read replicas.","I protected users against a second payment."],
    ["SQL","You need the most recent invoice per client. How would you handle tied timestamps?","Choose a deterministic second key.","I used a stable ranking."],
    ["Programming","Two workers claim the same job. How would you ensure only one proceeds?","Consider an atomic state transition.","I explained the competing updates."],
    ["Monitoring","A service fails only at month end. How would you reproduce the conditions?","Look at data volume and scheduled work.","I proposed a realistic load test."],
    ["Delivery","A report column changes format. How do you find and protect its consumers?","Map dependencies and plan a transition.","I identified a compatibility check."],
    ["Networking","Only remote employees experience slow downloads. How would you isolate the cause?","Compare routes across locations.","I separated client and server delay."],
    ["Integration","An upstream service starts omitting optional values. What changes would you make?","Consider explicit defaults.","I separated missing data from zero."],
    ["Analytics","A dashboard total differs from a finance export. How would you reconcile them?","Trace one transaction end to end.","I checked date ranges and filters."],
    ["Incident response","A queue grows after an update. How would you reduce the backlog safely?","Consider downstream capacity.","I identified a recovery metric."],
  ],
  capgemini: [
    ["Object-oriented design","How would you add a new shipping carrier without changing every checkout path?","Consider an adapter.","I named a stable contract."],
    ["Integration","A partner sends currency values as strings. How do you validate them?","Consider decimal precision and locale.","I defined a validation boundary."],
    ["Testing","How would you test a cancellation near the refund deadline?","Check both sides of the boundary.","I accounted for time zones."],
    ["Delivery","An urgent release has one failing test. What information would guide your decision?","Describe impact and rollback.","I named a release criterion."],
    ["Algorithms","How would you detect duplicate invoice IDs in a file larger than memory?","Consider sorting or partitioning.","I explained memory limits."],
    ["SQL","A join drops customers who have no tickets. How would you keep them in the result?","Consider where filters run.","I handled nulls and zero counts."],
    ["Cloud computing","How would you move a reporting workload without losing its scheduled runs?","Plan the cutover and a fallback.","I checked for missing and duplicate runs."],
    ["Communication","A client wants a fixed date before defining acceptance criteria. How would you respond?","Identify assumptions and risks.","I proposed a verifiable milestone."],
    ["Programming","An API accepts the same booking twice. How would you change its request contract?","Consider retry identifiers.","I explained what happens on a replay."],
    ["Testing","How do you test a search feature when the upstream index refreshes asynchronously?","Avoid a fixed sleep.","I chose a bounded wait and a failure signal."],
    ["Release quality","What would you measure during a gradual rollout of a faster checkout?","Compare errors and latency by version.","I defined a stop condition."],
    ["Support","A new version works for all but one client. How would you investigate?","Compare configuration and inputs.","I described a reproducible case."],
  ],
  hcltech: [
    ["Networking", "A site opens by IP address but fails by name on the office network. What would you check first?", "Compare name resolution inside and outside the office.", "I explained DNS resolution and a test that isolates it."],
    ["Virtualisation", "A virtual machine is running slowly while its host looks healthy. How would you investigate?", "Compare guest CPU, memory pressure and disk latency.", "I distinguished guest and host metrics."],
    ["Cloud computing", "A support portal has a short traffic spike every morning. How would you scale it without wasting capacity?", "Choose a signal and a safe scale-down rule.", "I considered startup time and spare capacity."],
    ["Incident response", "A customer service starts timing out during a shift change. What would you do and what would you hand over?", "Cover impact, mitigation and the next owner.", "I gave a clear escalation and handover plan."],
    ["Cloud computing", "A storage job fills the disk of a shared VM every weekend. How would you keep it running safely?", "Compare growth with retention and quotas.", "I named a capacity alert and a way to verify cleanup."],
    ["Networking", "Remote staff can open internal tools but video calls freeze. How would you narrow the cause?", "Distinguish packet loss, latency and bandwidth.", "I compared measurements on two paths."],
    ["Support", "A user reports intermittent access failures after moving departments. How would you trace the request?", "Compare role mapping and the time of a failed request.", "I checked permissions without broadening access."],
    ["Databases", "An overnight backup completed but the recovery objective was missed. What would you change?", "Separate recovery time from the amount of data at risk.", "I proposed a timed restore test."],
    ["Operating systems", "A service slows down after several days and restarts temporarily fix it. What would you measure?", "Track process memory and open resources over time.", "I described a reproducible way to confirm a leak."],
    ["Virtualisation", "How would you move a busy VM to a new host during a maintenance window?", "Check storage compatibility, capacity and downtime limits.", "I included an application check and a rollback point."],
    ["Deployment", "A new configuration reaches only half a fleet. How would you bring it back into a consistent state?", "Compare the intended and applied versions.", "I checked each group before continuing."],
    ["Incident response", "Two alerts arrive together, one for a slow job and one for failed logins. How do you prioritise?", "Consider scope, urgency and user impact.", "I assigned owners and named a time for the next update."],
  ],
  tcs: [
    ["Algorithms", "How would you find the first non-repeating character in a large string while preserving its order?", "Think about two passes.", "I explained both time and space costs."],
    ["SQL", "Which customers placed more than three completed orders last month? Explain where WHERE and HAVING belong.", "Separate row filters from group filters.", "I explained the grouping and both filters."],
    ["Programming", "Two records have different IDs but the same business key. How would you detect duplicates without losing valid updates?", "Define equality before choosing a collection.", "I stated the duplicate rule and how to handle conflicts."],
    ["Delivery", "A client asks for a new export column the day before release. How would you decide whether it can ship?", "Consider consumers of the existing file.", "I checked compatibility and described a safe rollout."],
    ["SQL", "An orders report doubles revenue when it joins payments. Where would you look first?", "Compare each table’s row meaning before joining.", "I handled one-to-many records explicitly."],
    ["Algorithms", "How would you merge two sorted daily logs that do not fit in memory?", "Read a small amount from each stream.", "I described a tie rule and bounded memory use."],
    ["Testing", "How would you test leap years in a payroll calculation?", "Include century years and February boundaries.", "I named expected results for boundary cases."],
    ["Delivery", "The input format for a nightly job is changing. How would you keep old files readable?", "Use versions and representative fixtures.", "I covered both backward compatibility and retirement."],
    ["Programming", "How would you count distinct customer IDs when some have leading zeroes?", "First establish what makes two identifiers equal.", "I preserved business identifiers when parsing."],
    ["SQL", "How would you return the latest status for each support ticket when timestamps can tie?", "Use a second stable ordering column.", "I selected one row per ticket deterministically."],
    ["Batch processing", "A batch fails after 80 percent of the records are written. How would you restart it?", "Think about checkpoints and duplicate writes.", "I defined a safe restart boundary."],
    ["Communication", "Two teams define a completed delivery differently. How would you reconcile their dashboards?", "Compare a small set of shared examples.", "I proposed a definition and a verification step."],
  ],
  infosys: [
    ["Algorithms", "How would you detect a cycle in a linked list with constant extra space?", "Compare two pointers moving at different speeds.", "I explained why the pointers meet and how to handle an empty list."],
    ["Object-oriented design", "Design a billing module that accepts a new discount rule without changing the checkout flow.", "Separate the rule from the caller.", "I showed where to add a new rule."],
    ["Web APIs", "A mobile client needs an older version of your API. How would you evolve the response safely?", "Distinguish additive and breaking changes.", "I gave a compatibility test and a migration plan."],
    ["Data structures", "A service repeatedly reads the same 100 records. How would you keep the most recently used items in memory?", "Combine lookup with ordering.", "I described how lookup and eviction work together."],
    ["Algorithms", "Find the smallest missing positive number in a list. How would extra memory change your approach?", "Compare a set with rearranging the input.", "I distinguished lookup time from space cost."],
    ["Object-oriented design", "Design a report exporter that supports CSV and PDF without duplicating validation.", "Separate shared data preparation from file formatting.", "I showed how to add and test a new format."],
    ["Web APIs", "A feed changes while users scroll. How would you keep pagination stable?", "Consider a cursor with a unique tie-breaker.", "I explained inserts and page boundaries."],
    ["Data structures", "How would you find the top ten most frequent search terms from a log?", "Count occurrences before keeping the best candidates.", "I explained how to resolve tied counts."],
    ["Algorithms", "How would you find the shortest route through an unweighted grid with blocked cells?", "Consider a queue and a visited set.", "I handled blocked endpoints and no route."],
    ["Databases", "Two users try to book the last seat simultaneously. How would you prevent double booking?", "Locate the operation that must be atomic.", "I included a conflict response and concurrent test."],
    ["Testing", "How would you replace a real payment provider in automated checkout tests?", "Separate the provider interface from checkout logic.", "I tested success, timeout and repeated callbacks."],
    ["Architecture", "A notification service must handle a large burst of orders. How would you plan its queue?", "Compare incoming rate with worker throughput.", "I considered overload and duplicate delivery."],
  ],
  wipro: [
    ["Testing", "How would you test a login page that temporarily locks an account after repeated failures?", "Include the boundary and recovery path.", "I included valid, invalid and recovery cases."],
    ["Debugging", "A bug happens only on one phone model. How would you make it reproducible?", "Compare versions, permissions and device state.", "I identified the smallest reproducible case."],
    ["Support", "A scheduled data import finished but the daily report is empty. How would you trace the missing rows?", "Check counts between stages.", "I located the first stage that lost records."],
    ["Deployment", "A hotfix corrects a calculation used by existing reports. How would you release and verify it?", "Include historical data in your checks.", "I described regression testing and rollback."],
    ["Testing", "A search filter has three optional fields. How would you choose a small but useful test suite?", "Cover individual values, pairs and invalid ranges.", "I explained why the selected tests cover meaningful interactions."],
    ["Release quality", "A release passes staging but fails in production. How would you compare the environments?", "Look at configuration, data size and dependencies.", "I isolated one relevant difference."],
    ["Support", "A scheduled report arrives several hours late every Monday. What evidence would you collect?", "Separate queue delay, execution and delivery times.", "I found a measurable bottleneck."],
    ["Debugging", "A bug disappears when detailed logging is enabled. How would you investigate?", "Consider timing, concurrency and lightweight observations.", "I described a repeatable experiment."],
    ["Testing", "A flaky test fails only in the full suite. How would you isolate the cause?", "Vary the order and inspect shared state.", "I demonstrated independent setup and cleanup."],
    ["Deployment", "You are releasing a database change used by two versions of an application. How would you sequence it?", "Add compatibility before removing old fields.", "I kept a safe path for rollback."],
    ["Support", "The service dashboard is green but a client cannot submit forms. What would you check?", "Reproduce a complete path for the affected user group.", "I checked business results as well as server status."],
    ["Quality assurance", "What metrics would tell you a recurring production defect has really been fixed?", "Compare comparable traffic before and after a change.", "I included recurrence and regression checks."],
  ],
  accenture: [
    ["Cloud computing", "A client wants to move one part of a legacy application to the cloud. Which part would you select first?", "Balance coupling, risk and a measurable benefit.", "I explained the migration boundary."],
    ["Integration", "How would you integrate two services that disagree about date formats and time zones?", "Define a common representation.", "I described validation and conversion at the boundary."],
    ["Databases", "How would you verify that a data migration preserved every invoice total?", "Use counts and business-level reconciliation.", "I explained how to detect and repair mismatches."],
    ["Communication", "An integration deadline is at risk because a dependency is late. What options would you offer the client?", "Explain the impact of each option.", "I gave a clear choice with trade-offs."],
    ["Integration", "A partner sends duplicate order events out of sequence. How should your consumer handle them?", "Compare event identity with business version.", "I handled duplicates and stale updates separately."],
    ["Cloud computing", "A migration lowers latency but doubles cost. How would you investigate the difference?", "Break usage down by service and request volume.", "I chose a cost measure tied to business demand."],
    ["Communication", "A client requests a feature that conflicts with a launch deadline. How would you structure a decision?", "Offer a small deliverable and a later phase.", "I explained who must agree on the trade-off."],
    ["Databases", "A legacy export uses several spellings for the same supplier. How would you clean it safely?", "Preserve source values and review ambiguous matches.", "I proposed a reversible mapping."],
    ["Architecture", "A client wants to break a large application into services. Which boundary would you choose first?", "Map changes and dependencies to a business capability.", "I identified a measurable reason to separate the service."],
    ["Analytics", "A sales dashboard changes after a time-zone migration. How would you explain and validate it?", "Compare daily boundaries with the original timestamps.", "I reconciled a sample across both reports."],
    ["Integration", "An external API slows down during peak hours. How would you protect checkout responsiveness?", "Separate essential and deferrable work.", "I set a timeout and described user-visible behaviour."],
    ["Delivery", "How would you decide when a pilot is ready for a company-wide rollout?", "Choose success measures and a representative test group.", "I defined a rollout gate and a way to reverse the change."],
  ],
};
export function tailor(questions: PlannedQuestion[], track: Track, variant = 0) {
  if (track === "general") return;
  const offset = (variant % 3) * 4;
  sets[track].slice(offset, offset + 4).forEach(([competency, question, hint, criterion], i) => {
    const index = 6 + i;
    questions[index] = { ...questions[index], competency, question, hint,
      signals: [criterion, "I explained my first step.", "I used a specific example.", "I described how to check the outcome."] };
  });
}
