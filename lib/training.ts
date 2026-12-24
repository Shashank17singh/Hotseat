import {tasks,type Task} from "./lab";

export function localDay(date:Date) {
  return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000;
}
export function dailyTask(day:number) {
  // Alternate languages and step through each bank before repeating.
  const bank=tasks.filter(t=>t.language===(day%2?"sql":"javascript"));
  return bank[Math.floor(day/2)%bank.length];
}
export function streak(days:Set<number>,today:number) {
  let count=0;
  for(let i=days.has(today)?today:today-1;days.has(i);i--) count++;
  return count;
}
const advanced=new Set("inversions lis zerosum greater palslices leaders topregion ahead lag lead moving diff priciest recent pivot".split(" "));
const introductory=new Set("range zeros evenodd square rotation prefix peaks vowels reversewords initials spaces digitsum digitrev isqrt paid open gross large status regions owners active daily".split(" "));
export function levelOf(t:Task) {
  const id=t.id.replace(/^(python|java|cpp)-/,"");
  return advanced.has(id)?"Hard":introductory.has(id)?"Easy":"Medium";
}
const targets:[string,string,string][]=[
  ["pair window firstdup once dedup missing zerosum mode equalpairs consecutive firstsingle firstpos balance cancel greater","O(n)","O(n)"],
  ["lis","O(n log n)","O(n)"],
  ["inversions","O(n log n)","O(n)"],
  ["border","O(n)","O(n)"],
  ["prime factors","O(√n)","O(1)"],
  ["palslices","O(n²)","O(1)"],
  ["coins","O(n)","O(n)"],
  ["digitsum digitrev factzero bitcount isqrt powtwo","O(log(n + 2)) or better","O(1)"],
  ["square","O(n log n)","O(n) or less"],
  ["common initials compress reversewords caesar longword palindrome","O(n)","O(n) or less"],
];
export function guidance(task:Task) {
  if(task.language==="sql")return "Check the query plan for scans and temporary sorts. Test missing rows, duplicate values and ties before choosing indexes.";
  const id=task.id.replace(/^(python|java|cpp)-/,"");
  const [,time,space]=targets.find(([ids])=>ids.split(" ").includes(id))??["","O(n)","O(1)"];
  const size=typeof task.cases[0].input[0]==="number"?"the input value":"the input length";
  return "Target approach · "+time+" time and "+space+" auxiliary space, excluding the result. Here n is "+size+". Compare your approach with this target. Hotseat does not measure your code’s complexity.";
}
