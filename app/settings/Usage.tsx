"use client";
import {useEffect,useState} from "react";
import {readUsage,price,setPrice,clearUsage,type Entry} from "@/lib/usage";

export function Usage(){
  const [rows,update]=useState<Entry[]>([]);
  const [issue,setIssue]=useState(false);
  useEffect(()=>{
    const refresh=()=>update(readUsage());
    queueMicrotask(refresh);
    window.addEventListener("storage",refresh);
    window.addEventListener("hotseat-usage",refresh);
    return ()=>{window.removeEventListener("storage",refresh);window.removeEventListener("hotseat-usage",refresh);};
  },[]);
  return <details className="lab-example">
    <summary>Personal API usage and estimated cost</summary>
    <p className="field__help">This browser counts tokens reported for successful personal text requests. Use your provider’s USD rates per million tokens. Estimates exclude audio, discounts, cache pricing, taxes and requests without usage data.</p>
    {!rows.length&&<p>No token usage recorded yet.</p>}
    {rows.map(row=><div key={row.model}>
      <h3>{row.model}</h3>
      <p>{row.calls} requests · {row.input.toLocaleString()} input · {row.output.toLocaleString()} output tokens</p>
      <div className="lab-pair">{(["priceIn","priceOut"] as const).map(field=>
        <label key={field} className="field">{field==="priceIn"?"Input rate":"Output rate"}
          <input className="input" type="number" min="0" step="any" value={row[field]} placeholder="USD per million"
            onChange={e=>setIssue(!setPrice(row.model,field,e.target.value))}/>
        </label>)}</div>
      <p>{price(row)===undefined?"Enter both rates for an estimate.":"Estimated cost · $"+price(row)!.toFixed(6)}</p>
    </div>)}
    {!!rows.length&&<button className="textlink" type="button" onClick={()=>{try{clearUsage();update([]);}catch{setIssue(true);}}}>Reset usage on this device</button>}
    {issue&&<p role="alert">Could not update browser storage.</p>}
  </details>;
}
