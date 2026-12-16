import type { Task } from "./lab";

// Extra cases are withheld from the practice editor. All evaluation remains
// client-side, so these are practice checks, not confidential exam data.
const db = (rows: string) => "CREATE TABLE teams (id INTEGER PRIMARY KEY, team TEXT);" +
  "CREATE TABLE staff (name TEXT, team_id INTEGER, salary INTEGER);" +
  "INSERT INTO teams VALUES (1,'Data'),(2,'Apps'); INSERT INTO staff VALUES " + rows + ";";
const duplicate = db("('Ria',1,40),('Ria',1,60),('Ben',2,40)");
const tied = db("('Dev',2,0),('Ali',2,0),('Mia',2,0)");
const single = db("('Jay',1,73)");

const hidden: Record<string,Task["cases"]> = {
  pair:[
    {input:[[0,0],0],expected:[0,1]},
    {input:[[-8,-6,-1,10],-14],expected:[0,1]},
    {input:[[2,4,7,11,15],18],expected:[2,3]},
    {input:[[9,0,-3,1],1],expected:[1,3]},
    {input:[[],0],expected:[]},
  ],
  window:[
    {input:["dvdf"],expected:3}, {input:[" "],expected:1}, {input:["tmmzuxt"],expected:5},
    {input:["abcabcde"],expected:5},{input:["aA1!a"],expected:4},
  ],
  balance:[
    {input:["({[]})[]"],expected:1},{input:["{[}]"],expected:0},{input:["("],expected:0},
    {input:["()("],expected:0},{input:["[]{}()"],expected:1},{input:["(()]"],expected:0},
  ],
  staff:[
    {input:duplicate,expected:[["Apps",1],["Data",2]]},
    {input:tied,expected:[["Apps",3],["Data",0]]},
    {input:single,expected:[["Apps",0],["Data",1]]},
  ],
  salary:[
    {input:duplicate,expected:[[40]]},{input:tied,expected:[[null]]},{input:single,expected:[[null]]},
  ],
  leaders:[
    {input:duplicate,expected:[["Ben",40],["Ria",60]]},
    {input:tied,expected:[["Ali",0],["Dev",0],["Mia",0]]},{input:single,expected:[["Jay",73]]},
  ],
};
export const gradingCases = (task: Task) => [...task.cases,...(task.extra ?? hidden[task.id] ?? [])];
