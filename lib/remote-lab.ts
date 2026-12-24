import { tasks, type Task } from "./lab";

const compilers = {
  python: "cpython-3.13.18",
  java: "openjdk-jdk-21+35",
  cpp: "gcc-13.2.0",
};
type Language = keyof typeof compilers;
export const languages = { python: "Python", java: "Java", cpp: "C++", javascript: "JavaScript", sql: "SQLite" };
export const isRemote = (language: Task["language"]): language is Language =>
  language === "python" || language === "java" || language === "cpp";

function starter(language:Language,task:Task) {
  const input = task.cases[0].input;
  if(typeof input==="string") throw Error("Expected function input.");
  const java=language==="java";
  const vector=java?"int[]":"vector<int>";
  const string=java?"String":"string";
  const pair=task.id==="pair";
  const text=task.id==="window"||task.id==="balance";
  const argument=pair?"nums, target":text?"text":"x";
  const values=task.cases.concat(task.extra??[]).map(t=>t.expected);
  const output=Array.isArray(values[0])?vector:
    values.some(v=>typeof v==="string")?values.some(v=>typeof v==="number")?
      java?"Object":"variant<int,string>":string:"int";
  const initial=output===vector?(language==="python"?"[]":java?"new int[0]":"{}"):output===string?'""':"0";
  if(language==="python")return "def solve("+argument+"):\n    return "+initial;
  const type=Array.isArray(input[0])?vector:typeof input[0]==="number"?"int":string;
  const args=pair?vector+" nums, int target":type+" "+argument;
  return (java?"static ":"")+output+" solve("+args+") {\n    return "+initial+";\n}";
}

export const remoteTasks: Task[] = (Object.keys(compilers) as Language[]).flatMap(language =>
  tasks.filter(t => t.language === "javascript").map(t => ({
    ...t, language, id: language + "-" + t.id, starter: starter(language,t),
  })));

const javaHarness = String.raw`
static void show(Object v) {
  if (v instanceof int[] a) System.out.println(Arrays.toString(a));
  else if (v instanceof String s) System.out.println("\""+s.replace("\\","\\\\").replace("\"","\\\"").replace("\n","\\n")+"\"");
  else System.out.println(v);
}
public static void main(String[] args) {
`;
const cppHarness = String.raw`
void show(int n){cout << n << endl;}
void show(const string& s){cout << quoted(s) << endl;}
void show(const vector<int>& v){cout << "["; for(size_t i=0;i<v.size();i++) cout << (i?",":"") << v[i]; cout << "]" << endl;}
void show(const variant<int,string>& v){visit([](const auto& x){ show(x); },v);}
int main(){
`;

export function program(task: Task, source: string) {
  const lang = task.language;
  if (!isRemote(lang)) throw Error("This exercise runs locally.");
  const tests = task.cases.map(({input}) => {
    if (typeof input === "string") throw Error("Unsupported input.");
    const args = input.map(arg => {
      if (lang === "python" || !Array.isArray(arg)) return JSON.stringify(arg);
      return (lang === "java" ? "new int[]" : "vector<int>") + "{" + arg.join(",") + "}";
    });
    const call = "solve(" + args.join(", ") + ")";
    return lang==="python"?"print(json.dumps(" + call + "))":"show(" + call + ");";
  }).join("\n");
  const code = lang === "python" ? "import json\n" + source + "\n\n" + tests :
    lang === "java" ? "import java.util.*;\nclass Main {\n" + source + javaHarness + tests + "\n}\n}" :
    "#include <bits/stdc++.h>\nusing namespace std;\n" + source + cppHarness + tests + "\n}";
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
    catch { throw Error("Unexpected output. Return the requested number, string or array without extra text."); }
    return { actual: actual.slice(0, 500), passed: actual === JSON.stringify(task.cases[i].expected) };
  });
}
