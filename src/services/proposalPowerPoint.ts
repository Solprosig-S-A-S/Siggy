import PptxGenJS from "pptxgenjs";
import {checkDraft,type Draft,type StudioContext} from "./proposalStudio";
import {presentationSlides} from "./proposalSlides";
import {validateDocumentImages} from "../../supabase/functions/_shared/documentImages";

export async function buildPowerPoint(draft:Draft,context:StudioContext){
  const issues=checkDraft(draft,context);
  if(issues.length)throw new Error(issues.join(" "));
  validateDocumentImages(draft.images??[]);
  const deck=new PptxGenJS();
  deck.layout="LAYOUT_WIDE";
  deck.author="SOLPROSIG";
  deck.title=draft.title;
  const slides=presentationSlides(draft,context);
  const brand=draft.layout?.technical.accent?.slice(1);
  slides.forEach(({section,title,body,notes,image,table,steps,shape,timing},index)=>{
    const page=deck.addSlide();
    const cover=index===0;
    const ink=cover?"FFFFFF":brand??"143A60";
    const accent=cover?"FFFFFF":brand??"006E64";
    page.background={color:cover?brand??"123354":"F8FBFD"};
    const text=(value:string,y:number,h:number,fontSize:number,color:string,bold=false,x=.85,w=11.6)=>{
      page.addText(value,{x,y,w,h,fontFace:"Aptos",fontSize,color,bold,margin:0,
        align:"left",valign:"middle",fit:"shrink",paraSpaceAfter:5,breakLine:false,lang:"es-CO"});
    };
    text(section.toLocaleUpperCase("es-CO"),.47,.42,16,accent,true);
    page.addShape(deck.ShapeType.line,{x:.85,y:1.07,w:11.6,h:0,line:{color:accent,width:1.5}});
    if(steps){
      text(title,1.18,1.14,23,ink,true);
      const space=11.6/steps.length;
      steps.forEach((label,i)=>{
        const left=.85+i*space,w=space-.19;
        page.addShape(deck.ShapeType.roundRect,{x:left,y:2.75,w,h:3.25,rectRadius:.07,fill:{color:i%2?"E4EDF6":ink},line:{transparency:100}});
        text(String(i+1).padStart(2,"0"),2.99,.54,21,i%2?ink:"FFFFFF",true,left+.23,w-.46);
        text(label,3.71,2.04,16,i%2?ink:"FFFFFF",false,left+.23,w-.46);
        if(i<steps.length-1)page.addShape(deck.ShapeType.chevron,{x:left+w-.12,y:4.03,w:.45,h:.68,fill:{color:"1AA597"},line:{transparency:100}});
      });
    }else if(shape){
      text(title,1.18,1.14,23,ink,true);
      const arrow=shape==="arrow";
      page.addShape(arrow?deck.ShapeType.rightArrow:deck.ShapeType.roundRect,{x:.85,y:2.45,w:11.55,h:3.9,
        fill:{color:shape==="card"?"E4EDF6":ink},line:{transparency:100}});
      text(body,arrow?3.48:2.85,arrow?1.8:3.1,shape==="metric"?36:22,shape==="card"?ink:"FFFFFF",true,1.35,arrow?8.8:10.4);
    }else if(table){
      text(title,1.18,1.15,23,ink,true);
      page.addTable(table.map((row,r)=>row.map(cell=>({text:cell,options:{bold:r===0,color:r===0?"FFFFFF":ink,fill:{color:r===0?ink:"FFFFFF"}}}))),
        {x:.85,y:2.45,w:11.6,h:3.9,fontSize:13,margin:.06,autoPage:false});
    }else if(image){
      const scale=Math.min(7.2/image.pixelWidth,5/image.pixelHeight);
      const w=image.pixelWidth*scale,h=image.pixelHeight*scale;
      page.addImage({data:image.src,x:.85+(7.2-w)/2,y:1.42+(5-h)/2,w,h,altText:body});
      text(title,1.42,.7,22,ink,true,8.42,4.03);
      text(body,2.25,4.12,13,ink,false,8.42,4.03);
    }else{
      text(title,1.35,cover?2.85:1.68,cover?42:32,ink,true);
      text(body,cover?4.36:3.19,cover?1.86:timing?2.2:3.08,cover?22:24,ink);
      if(timing){
        const {from,to,total}=timing;
        page.addShape(deck.ShapeType.rect,{x:.85,y:5.87,w:11.6,h:.14,fill:{color:"D9E5ED"},line:{transparency:100}});
        page.addShape(deck.ShapeType.rect,{x:.85+11.6*from/total,y:5.87,w:11.6*(to-from)/total,h:.14,fill:{color:accent},line:{transparency:100}});
        text((to-from)+" min de "+total,6.06,.34,12,ink,true);
      }
    }
    text("SOLPROSIG",6.77,.36,13,accent,true);
    text((index+1)+" / "+slides.length,6.77,.36,13,ink,false,11.45,1.05);
    page.addNotes(notes);
  });
  return await deck.write({outputType:"blob",compression:true}) as Blob;
}
