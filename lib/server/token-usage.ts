import {AsyncLocalStorage} from "node:async_hooks";

type RecordUsage={model:string;input:number;output:number};
export const meter=new AsyncLocalStorage<RecordUsage[]>();
export function accountTokens(model:string,input?:number,output?:number){
  const rows=meter.getStore();
  if(!rows || input===undefined || output===undefined || !Number.isSafeInteger(input)||!Number.isSafeInteger(output)||input<0||output<0)return;
  const name=/^[a-zA-Z0-9._:/-]{1,100}$/.test(model)?model:"model";
  const row=rows.find(r=>r.model===name);
  if(row){row.input+=input;row.output+=output;}else rows.push({model:name,input,output});
}
