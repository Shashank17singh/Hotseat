const cards = [
  ["Projects", "What did you personally build in your strongest project?", "Identify one user problem, one decision you owned and one observable result."],
  ["Algorithms", "How can you find a pair of numbers that adds up to a target in one pass?", "Keep a map of seen numbers. Check the complement before inserting each item so a number cannot pair with itself. Discuss duplicates and space cost."],
  ["SQL", "How would you list every department, including those with zero employees?", "Start with departments. LEFT JOIN employees, group by department ID and count a non-null employee key instead of counting all rows."],
  ["Networking", "A website opens by IP but fails by name. What do you check?", "Compare DNS resolution across networks, check resolver settings and inspect the returned records before changing anything."],
  ["Operating systems", "Why might two threads lose an update to a shared counter?", "Reading, adding and writing can interleave. Show one example and explain how atomic operations or a lock help."],
  ["Cloud", "How would you scale a portal during registration week?", "Identify the bottleneck, choose a demand metric, allow for startup time and account for database capacity."],
  ["Object design", "How would you add SMS to an email notification service?", "Define a sender interface, add adapters for each channel and test the caller against a fake sender."],
  ["APIs", "A user taps Pay twice. How would you prevent duplicate charges?", "Reuse an idempotency key per payment attempt. Reserve the key atomically and return the stored result for retries."],
  ["Debugging", "An import completes but the report has no rows. What next?", "Compare row counts at each stage, validate filters and date ranges and reproduce the failure on a small input."],
  ["Testing", "Which cases would you test for a password reset link?", "Cover valid use, expiry, reuse and an invalid link. Check that the flow avoids revealing which users have accounts."],
  ["Teamwork", "Tell me about a technical disagreement.", "Explain each viewpoint, the evidence used to decide and the impact on the team."],
  ["Learning", "How did you learn a tool under time pressure?", "Give a specific task, explain your learning method and show how you verified the result."],
];
let index = 0;
function draw() {
  const [topic, question, answer] = cards[index];
  document.querySelector("#topic").textContent = (index + 1) + " / " + cards.length + " · " + topic;
  document.querySelector("#position").value = index + 1;
  document.querySelector("#prompt").textContent = question;
  document.querySelector("#answer").textContent = answer;
  document.querySelector("#hint").open = false;
  document.querySelector("#back").disabled = index === 0;
  document.querySelector("#next").textContent = index === cards.length - 1 ? "Start again" : "Next question";
}
document.querySelector("#next").onclick = () => { index = (index + 1) % cards.length; draw(); };
document.querySelector("#back").onclick = () => { index = Math.max(0, index - 1); draw(); };
draw();

// A first visit via the shared offline link can bypass the main app entirely.
if (location.protocol === "https:" && navigator.onLine && "serviceWorker" in navigator && !navigator.serviceWorker.controller) {
  void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => undefined);
}
