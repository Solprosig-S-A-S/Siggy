import {AlignmentType,Document,Footer,HeadingLevel,ImageRun,PageNumber,Packer,Paragraph,Table,TableCell,TableRow,TextRun,WidthType} from "docx";
import type {Draft,StudioContext} from "./proposalStudio";
import {checkDraft} from "./proposalStudio";
import {validateDocumentImages} from "../../supabase/functions/_shared/documentImages";
import {styledRuns,normalizeDocumentText} from "../../supabase/functions/_shared/documentLayout";
import type {DocumentTextStyle} from "../types/documentLayout";

export async function buildProposalWord(draft:Draft,ctx:StudioContext){
  const issues=checkDraft(draft,ctx);
  if(issues.length)throw new Error(issues.join(" "));
  validateDocumentImages(draft.images??[]);
  const body:(Paragraph|Table)[]=[];
  const font="Times New Roman";
  const brand=draft.layout?.technical.accent?.slice(1)??"163C60";
  function head(title:string,sub=false){
    body.push(new Paragraph({text:title,heading:sub?HeadingLevel.HEADING_2:HeadingLevel.HEADING_1,keepNext:true}));
  }
  function runs(text:string,style:DocumentTextStyle={},offset=0){
    return styledRuns(text,style,offset).map(run=>new TextRun({text:run.text,
      bold:run.bold?true:style.bold,color:(run.color??style.color)?.slice(1),
      underline:run.underline?{color:run.underline.slice(1)}:undefined,
      shading:run.highlight?{fill:run.highlight.slice(1)}:undefined}));
  }
  const style=(id:string)=>draft.layout?.technical.blocks[id];
  function paragraph(text:string,format?:DocumentTextStyle){
    let offset=0;
    for(const line of text.split(/\r?\n/).map(t=>t.trim()).filter(Boolean)){
      body.push(new Paragraph({children:runs(line,format,offset),widowControl:true}));
      offset+=normalizeDocumentText(line).replace(/\s/g,"").length;
    }
  }
  function list(values:string[],prefix?:string){
    values.forEach((text,i)=>{if(text.trim())body.push(new Paragraph({children:runs(text,prefix?style(prefix+i):undefined,1),bullet:{level:0}}));});
  }
  const shown=(id:string)=>!draft.layout?.technical.blocks[id]?.hidden;
  const title=draft.title.trim();
  body.push(new Paragraph({text:"SOLPROSIG",keepNext:true,spacing:{after:100}}),
    new Paragraph({heading:HeadingLevel.TITLE,children:runs(title,style("title")),keepNext:true}));
  paragraph([ctx.company,ctx.code].filter(Boolean).join(", "));
  paragraph(`Duración de ${ctx.minutes} minutos para ${ctx.participants} participantes.`);
  if(shown("objective")){head("Objetivo de la intervención");paragraph(draft.objective,style("objective"));}
  const specific=draft.specificObjectives.filter((_,i)=>shown("specific-"+i));
  if(specific.length){head("Objetivos específicos",true);list(specific,"specific-");}
  if(draft.legalReference.trim()&&shown("legal")){head("Marco de referencia",true);paragraph(draft.legalReference,style("legal"));}
  if(shown("methodology")){head("Metodología y alcance");paragraph(draft.methodology,style("methodology"));}
  if(shown("impact")){head("Resultados esperados");paragraph(draft.expectedImpact,style("impact"));}
  head("Cronograma");
  const widths=[1380,3020,4960];
  const row=(cells:string[],header=false)=>new TableRow({tableHeader:header,children:cells.map((text,i)=>new TableCell({
    width:{size:widths[i],type:WidthType.DXA},shading:header?{fill:brand}:undefined,
    children:[new Paragraph({alignment:i===0?AlignmentType.RIGHT:AlignmentType.LEFT,
      keepNext:header,spacing:{after:60},children:[new TextRun({text,color:header?"FFFFFF":"162738",bold:header,size:22})]})],
  }))});
  const border={style:"single" as const,size:5,color:"D9D9D9"};
  body.push(new Table({width:{type:WidthType.DXA,size:9360},columnWidths:widths,
    margins:{top:85,bottom:85,left:95,right:95},
    borders:{top:border,bottom:border,left:border,right:border,insideHorizontal:border,insideVertical:border},
    rows:[row(["Minutos","Actividad","Objetivo"],true),...draft.phases.map(p=>row([
      `${p.minuto_inicio}–${p.minuto_fin}`,p.fase,p.objetivo_momento]))]}));
  head("Desarrollo de la experiencia");
  draft.phases.forEach((p,i)=>{
    head(`${i+1}. ${p.fase} (${p.minuto_fin-p.minuto_inicio} min)`,true);
    paragraph(p.descripcion_vivencial,style("phase-"+i+"-description"));
  });
  if(ctx.resources?.length){head("Personal y materiales previstos");list(ctx.resources);}
  if(draft.requirements.some(t=>t.trim())){head("Requerimientos de la empresa");list(draft.requirements,"requirement-");}
  for(const item of draft.layout?.technical.customTexts??[]){
    if(item.style.hidden)continue;
    if(item.style.graphic==="table"){
      const rows=item.text.split("\n").map(line=>line.split("\t"));
      const cols=Math.max(...rows.map(line=>line.length));
      const cellWidth=Math.floor(9360/cols);
      body.push(new Table({width:{type:WidthType.DXA,size:9360},columnWidths:Array(cols).fill(cellWidth),
        rows:rows.map((line,r)=>new TableRow({tableHeader:r===0,children:Array.from({length:cols},(_,i)=>new TableCell({
          width:{size:cellWidth,type:WidthType.DXA},shading:r===0?{fill:brand}:undefined,
          children:[new Paragraph({children:[new TextRun({text:line[i]??"",bold:r===0,color:r===0?"FFFFFF":"162738"})]})],
        }))}))}));
      body.push(new Paragraph({text:""}));
    }else if(item.style.graphic==="flow")list(item.text.split("\n"));
    else paragraph(item.text,item.style);
  }
  if(draft.images?.length)head("Referencias visuales");
  for(const image of draft.images??[]){
    const scale=Math.min(590/image.pixelWidth,480/image.pixelHeight,1);
    const caption=image.name.replace(/^Referencia (externa|propia) · /,"");
    const bytes=Uint8Array.from(atob(image.src.split(",")[1]),x=>x.charCodeAt(0));
    if(bytes[0]!==255||bytes[1]!==216)throw new Error("Revisa la imagen "+image.name);
    body.push(new Paragraph({keepNext:true,alignment:AlignmentType.CENTER,children:[
      new ImageRun({type:"jpg",data:bytes,transformation:{width:Math.max(1,Math.round(image.pixelWidth*scale)),height:Math.max(1,Math.round(image.pixelHeight*scale))},
        altText:{name:"Imagen de referencia",title:caption,description:caption}})]}),
      new Paragraph({children:[new TextRun({text:"Imagen de referencia. "+caption,size:20,italics:true})]}));
  }
  const heading=(size:number)=>({run:{font,size,bold:true,color:brand},paragraph:{spacing:{before:240,after:120},keepNext:true}});
  return Packer.toBlob(new Document({title,creator:"SOLPROSIG",styles:{default:{
    document:{run:{font,size:24},paragraph:{spacing:{line:264,after:120}}},
    title:heading(36),heading1:heading(30),heading2:heading(26),
  }},sections:[{properties:{page:{size:{width:12240,height:15840},margin:{top:1440,bottom:1440,left:1440,right:1440}}},
    footers:{default:new Footer({children:[new Paragraph({alignment:AlignmentType.CENTER,children:[new TextRun({children:[PageNumber.CURRENT]})]})]})},
    children:body}]}));
}
