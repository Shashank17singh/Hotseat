import bank from "./exercises.json";

export type Cell = string | number | null;
type TestCase = { input: (string | number | number[])[] | string; expected: number | string | number[] | Cell[][] };
export type Task = {
  id: string; language: "javascript" | "sql" | "python" | "java" | "cpp"; title: string; topic: string; prompt: string; hint: string;
  starter: string; cases: TestCase[]; extra?: TestCase[];
};

export const sampleDb = `CREATE TABLE teams (id INTEGER PRIMARY KEY, team TEXT);
CREATE TABLE staff (name TEXT, team_id INTEGER, salary INTEGER);
INSERT INTO teams VALUES (1,'Data'), (2,'Apps'), (3,'Cloud');
INSERT INTO staff VALUES
  ('Mira',1,70), ('Aman',2,60), ('Zoya',1,90), ('Ravi',2,90);`;
const otherDb = `CREATE TABLE teams (id INTEGER PRIMARY KEY, team TEXT);
CREATE TABLE staff (name TEXT, team_id INTEGER, salary INTEGER);
INSERT INTO teams VALUES (1,'Apps'), (2,'Cloud'), (3,'Data');
INSERT INTO staff VALUES ('Dev',2,60), ('Tara',2,60), ('Uma',2,75), ('Ali',3,45);`;
const emptyDb = `CREATE TABLE teams (id INTEGER PRIMARY KEY, team TEXT);
CREATE TABLE staff (name TEXT, team_id INTEGER, salary INTEGER);
INSERT INTO teams VALUES (1,'Data');`;

export const originalTasks: Task[] = [
  { id: "pair", language: "javascript", title: "Two numbers, one target", topic: "Arrays",
    prompt: "Given an integer array and a target, return the indices of two different elements that add up to the target. Return the smaller index first, or an empty array if no pair exists. Each input has at most one valid pair.",
    hint: "Store each seen value and its index. Look for the complement before inserting the current value.",
    starter: "function solve(nums, target) {\n  // Return an array of indices.\n  return [];\n}",
    cases: [
      { input: [[2, 7, 11, 15], 9], expected: [0, 1] }, { input: [[3, 2, 4], 6], expected: [1, 2] },
      { input: [[3, 3], 6], expected: [0, 1] }, { input: [[-4, 0, 6], 2], expected: [0, 2] },
      { input: [[2], 4], expected: [] },
    ] },
  { id: "window", language: "javascript", title: "Longest unique substring", topic: "Sliding window",
    prompt: "Return the length of the longest contiguous substring with no repeated characters. The input is an ASCII string. Treat uppercase and lowercase as different.",
    hint: "Remember the last index of each character. Only advance the left edge of your window.",
    starter: "function solve(text) {\n  return 0;\n}",
    cases: [{ input: ["abcabcbb"], expected: 3 }, { input: [""], expected: 0 }, { input: ["abba"], expected: 2 },
      { input: ["pwwkew"], expected: 3 }, { input: ["aAbBcCd"], expected: 7 }] },
  { id: "balance", language: "javascript", title: "Balanced brackets", topic: "Stacks",
    prompt: "Return 1 if a string of round, square and curly brackets closes every pair in the right order. Otherwise return 0. The empty string is balanced.",
    hint: "Compare every closing symbol with the most recent unmatched opening symbol.",
    starter: "function solve(text) {\n  return 0;\n}",
    cases: [{ input: ["([])"], expected: 1 }, { input: ["([)]"], expected: 0 }, { input: ["(()"], expected: 0 },
      { input: ["{}[]"], expected: 1 }, { input: [""], expected: 1 }, { input: [")("], expected: 0 }] },
  { id: "staff", language: "sql", title: "Headcount by team", topic: "Joins",
    prompt: "List each team name and its number of employees in alphabetical order by team. Include teams with zero employees. Staff team ID matches the team ID.",
    hint: "Start with teams, use a left join and count a non-null column from staff.",
    starter: "SELECT team\nFROM teams\nORDER BY team;",
    cases: [{ input: sampleDb, expected: [["Apps",2],["Cloud",0],["Data",2]] },
      { input: otherDb, expected: [["Apps",0],["Cloud",3],["Data",1]] }, { input: emptyDb, expected: [["Data",0]] }] },
  { id: "salary", language: "sql", title: "Second highest salary", topic: "Subqueries",
    prompt: "Find the second highest distinct salary in staff. Return one row with a null value when fewer than two distinct salaries exist.",
    hint: "Find the largest salary below the overall maximum.",
    starter: "SELECT MAX(salary) FROM staff;",
    cases: [{ input: sampleDb, expected: [[70]] }, { input: otherDb, expected: [[60]] }, { input: emptyDb, expected: [[null]] }] },
  { id: "leaders", language: "sql", title: "Top earners by team", topic: "Window functions",
    prompt: "For each team with employees, show the name and salary of everyone tied for that team’s highest salary. Order the result by employee name.",
    hint: "Rank salaries within each team using a window function, then select the first rank.",
    starter: "SELECT name, salary\nFROM staff\nORDER BY name;",
    cases: [{ input: sampleDb, expected: [["Ravi",90],["Zoya",90]] },
      { input: otherDb + " INSERT INTO staff VALUES ('Bo',2,75);", expected: [["Ali",45],["Bo",75],["Uma",75]] },
      { input: emptyDb, expected: [] }] },
];

// Store the shared inputs once. Keep grading cases out of sample runs.
export const tasks:Task[] = [...originalTasks,...bank.rows.map((row):Task=>{
  const {id,kind,title,topic,prompt,hint} = row;
  const sql = kind==="shop";
  const probes = (bank.probes as Record<string, Array<string|number|number[]>>)[id] ?? [];
  const cases:TestCase[] = [...bank.samples[kind as keyof typeof bank.samples],...probes].map((value,index)=>({
    input:sql ? String(value) : [value],expected:row.outputs[index] as TestCase["expected"],
  }));
  const argument = kind==="array"?"integer array":kind==="text"?"ASCII string":"nonnegative integer";
  return {id,title,topic,hint,language:sql?"sql":"javascript",
    prompt:sql?prompt:"Given "+(kind==="number"?"a ":"an ")+argument+" x, "+prompt[0].toLowerCase()+prompt.slice(1),
    starter:sql?"SELECT * FROM orders;":"function solve(x) {\n  // Return the result here.\n}",
    cases:cases.slice(0,3),extra:cases.slice(3)};
})];

export function taskForQuestion(id?: string) {
  return tasks.find((task) => id === "campus-" + task.id);
}
