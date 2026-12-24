import {scoped,sameSpace} from "./identity";
import {type AIProvider} from "./ai-access";
const key=scoped("hotseat.usage.v1");
export type Entry={model:string;input:number;output:number;calls:number;priceIn:string;priceOut:string};
export function readUsage():Entry[]{
  try {
    const rows=JSON.parse(sameSpace()?localStorage.getItem(key)??"[]":"[]");
    return Array.isArray(rows)?rows.filter(r=>r&&typeof r.model==="string"&&[r.input,r.output,r.calls].every(Number.isSafeInteger)):[];
  }catch{return [];}
}
function store(rows:Entry[]) {
  if(!sameSpace())return;
  localStorage.setItem(key,JSON.stringify(rows.slice(-40)));
  window.dispatchEvent(new Event("hotseat-usage"));
}
export function noteUsage(provider:AIProvider,header:string|null){
  if(!header)return;
  try {
    const rows=readUsage();
    for(const {model,input,output} of JSON.parse(header)){
      if(typeof model!=="string"||model.length>100||![input,output].every(v=>Number.isSafeInteger(v)&&v>=0))continue;
      const name=provider+" / "+model;
      let row=rows.find(r=>r.model===name);
      if(!row){row={model:name,input:0,output:0,calls:0,priceIn:"",priceOut:""};rows.push(row);}
      row.input+=input;row.output+=output;row.calls++;
    }
    store(rows);
  }catch{/* Metering must never interrupt an interview. */}
}
export function price(row:Entry) {
  if(!row.priceIn||!row.priceOut)return;
  const a=Number(row.priceIn),b=Number(row.priceOut);
  if(!Number.isFinite(a+b)||a<0||b<0)return;
  return (row.input*a+row.output*b)/1e6;
}
export function setPrice(model:string,field:"priceIn"|"priceOut",value:string){
  try{store(readUsage().map(row=>row.model===model?{...row,[field]:value}:row));return true;}catch{return false;}
}
export function clearUsage(){localStorage.removeItem(key);}
