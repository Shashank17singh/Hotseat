import { originalTasks as tasks, type Task } from "./lab";

const compilers = {
  python: "cpython-3.13.18",
  java: "openjdk-jdk-21+35",
  cpp: "gcc-13.2.0",
};
type Language = keyof typeof compilers;
export const languages = { python: "Python", java: "Java", cpp: "C++", javascript: "JavaScript", sql: "SQLite" };
export const isRemote = (language: Task["language"]): language is Language =>
  language === "python" || language === "java" || language === "cpp";

function starter(language: Language, pair: boolean) {
  if (language === "python") return pair ? "def solve(nums, target):\n    return []" : "def solve(text):\n    return 0";
  if (language === "java") return pair ? "static int[] solve(int[] nums, int target) {\n    return new int[0];\n}" :
    "static int solve(String text) {\n    return 0;\n}";
  return pair ? "vector<int> solve(vector<int> nums, int target) {\n    return {};\n}" :
    "int solve(string text) {\n    return 0;\n}";
}

export const remoteTasks: Task[] = (Object.keys(compilers) as Language[]).flatMap(language =>
  tasks.filter(t => t.language === "javascript").map(t => ({
    ...t, language, id: language + "-" + t.id, starter: starter(language, t.id === "pair"),
  })));

export function program(task: Task, source: string) {
  const lang = task.language;
  if (!isRemote(lang)) throw Error("This exercise runs locally.");
  const tests = task.cases.map(({input, expected}) => {
    if (typeof input === "string") throw Error("Unsupported input.");
    const args = input.map(arg => {
      if (lang === "python" || !Array.isArray(arg)) return JSON.stringify(arg);
      return (lang === "java" ? "new int[]" : "vector<int>") + "{" + arg.join(",") + "}";
    });
    const call = "solve(" + args.join(", ") + ")";
    if (lang === "python") return "print(json.dumps(" + call + "))";
    if (lang === "java") return "System.out.println(" + (Array.isArray(expected) ? "Arrays.toString(" + call + ")" : call) + ");";
    return "show(" + call + ");";
  }).join("\n");
  const code = lang === "python" ? "import json\n" + source + "\n\n" + tests :
    lang === "java" ? "import java.util.*;\nclass Main {\n" + source + "\npublic static void main(String[] args) {\n" + tests + "\n}\n}" :
    "#include <bits/stdc++.h>\nusing namespace std;\n" + source +
    '\nvoid show(int n){cout << n << endl;}\nvoid show(vector<int> v){cout << "["; for(size_t i=0;i<v.size();i++) cout << (i?",":"") << v[i]; cout << "]" << endl;}\nint main(){\n' +
    tests + "\n}";
  return { compiler: compilers[lang], code, save: false };
}

export async function runRemote(task: Task, source: string, signal: AbortSignal) {
  const response = await fetch("https://wandbox.org/api/compile.json", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal, redirect: "error",
    credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
    body: JSON.stringify(program(task, source)),
  }).catch(() => { throw Error("Could not reach Wandbox. Check your connection or use a local exercise."); });
  if (!response.ok) throw Error(response.status === 429 ? "Wandbox is busy. Try again later." : "Wandbox is unavailable. Try again later.");
  const result = await response.json().catch(() => null);
  if (String(result?.status) !== "0" || result?.signal) {
    throw Error(String(result?.compiler_error || result?.program_error || result?.signal || "Wandbox could not run this solution.").slice(0, 1600));
  }
  const lines: string[] = typeof result.program_output === "string" ? result.program_output.trim().split(/\r?\n/) : [];
  if (lines.length !== task.cases.length) throw Error("Unexpected output. Remove debug prints and return one result per call.");
  return lines.map((line: string, i: number) => {
    let actual: string;
    try { actual = JSON.stringify(JSON.parse(line)); }
    catch { throw Error("Unexpected output. Return the requested number or array without extra text."); }
    return { actual: actual.slice(0, 500), passed: actual === JSON.stringify(task.cases[i].expected) };
  });
}
