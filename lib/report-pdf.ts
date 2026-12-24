import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {panels} from "./studio";
import type {Session} from "./types";

// The report never leaves the browser. Keep standard text searchable, and
// use the browser's own shaping engine for Devanagari and other scripts.
export async function reportPdf(session:Session) {
  const {config,plan,report}=session;
  if(!report)throw Error("No report");
  const doc=await PDFDocument.create();
  doc.setTitle("Hotseat · "+config.role);
  const normal=await doc.embedFont(StandardFonts.Helvetica);
  const bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const navy=rgb(.07,.13,.24),blue=rgb(.08,.32,.69),muted=rgb(.26,.33,.43);
  let page=doc.addPage([595,842]),y=775;
  function heading(){
    page.drawText("HOTSEAT   /   INTERVIEW REPORT",{x:44,y:801,size:10,font:bold,color:blue});
    page.drawLine({start:{x:44,y:789},end:{x:551,y:789},thickness:1,color:blue});
    page.drawText("Personal practice   /   "+(config.selfReview?"Self-review and local checks":"AI review"),{x:44,y:30,font:normal,size:9,color:muted});
    page.drawText(String(doc.getPageCount()),{x:533,y:30,font:bold,size:9,color:muted});
  }
  function room(space:number){
    if(y-space>44)return;
    page=doc.addPage([595,842]);y=775;heading();
  }
  const canvas=document.createElement("canvas");
  const ctx=canvas.getContext("2d")!;
  const supported=new Set(normal.getCharacterSet());
  async function block(raw:string,size=11,strong=false,color=navy){
    if(!raw.trim())return;
    const font=strong?bold:normal;
    const text=raw.replace(/\s+/gu," ").trim();
    const native=Array.from(text).some(c=>!supported.has(c.codePointAt(0)!));
    const style=(strong?"bold ":"")+size+"px sans-serif";
    ctx.font=style;
    const width=(value:string)=>native?ctx.measureText(value).width:font.widthOfTextAtSize(value,size);
    const lines:string[]=[];
    let line="";
    for(const word of text.split(" ")){
      if(line&&width(line+" "+word)>504){lines.push(line);line="";}
      if(width(word)>504){
        for(const char of word){if(width(line+char)>504){lines.push(line);line="";}line+=char;}
      }else line+=(line?" ":"")+word;
    }
    lines.push(line);
    for(const row of lines){
      room(size*1.55);
      y-=size;
      if(native){
        const h=Math.ceil(size*1.6);
        canvas.width=1518;canvas.height=h*3;
        ctx.scale(3,3);ctx.font=style;ctx.fillStyle="#142743";ctx.fillText(row,0,size*1.18,505);
        const image=await doc.embedPng(canvas.toDataURL());
        page.drawImage(image,{x:44,y:y+size*1.18-h,width:506,height:h});
      }else page.drawText(row,{x:44,y,size,font,color});
      y-=size*.52;
    }
    y-=5;
  }
  heading();
  const panel=session.practiceSetup?.panel;
  await block(config.role,21,true);
  await block([config.company,panel?panels[panel]:session.projectBrief?"Project deep dive":session.defence?"Resume defence":session.practiceSetup?.custom?"Custom round":config.placement?"Placement":config.type,
    config.difficulty,new Date(session.createdAt).toLocaleDateString("en-GB")].filter(Boolean).join("   ·   "),11,false,muted);
  const count=report.questions.filter(q=>q.assessed).length;
  await block(report.overall+"/100   ·   "+count+" of "+plan.questions.length+" assessed",16,true,blue);
  if(count<plan.questions.length)await block("Partial round. Excluded from readiness comparisons.",11,true);
  await block(report.summary);
  for(const [title,lines] of [["Strengths",report.strengths],["Improvements",report.improvements],["Next steps",report.nextSteps]] as const){
    if(lines.length){room(55);await block(title,13,true,blue);for(const line of lines)await block("• "+line);}
  }
  for(const [i,q] of plan.questions.entries()){
    const r=report.questions.find(x=>x.id===q.id);
    room(86);y-=6;
    await block((i+1)+". "+q.competency+"   ·   "+(r?.assessed?r.score+"/100":"Not assessed"),13,true,blue);
    await block(q.question,11,true);
    if(!r?.assessed)continue;
    if(r.whatWorked)await block(r.whatWorked);
    if(r.whatToImprove)await block("Next time · "+r.whatToImprove,11,false,muted);
    if(r.betterAnswer)await block("Example · "+r.betterAnswer);
  }
  return new Blob([new Uint8Array(await doc.save())],{type:"application/pdf"});
}
