import type {Draft, StudioContext} from "./proposalStudio";
import type {DocumentImage} from "../types/proposal";

export type Slide={section:string;title:string;body:string;notes:string;image?:DocumentImage;table?:string[][];
  steps?:string[];shape?:"card"|"arrow"|"metric";timing?:{from:number;to:number;total:number}};

// Keep the source wording. The notes preserve the full paragraph behind each excerpt.
function excerpt(text:string,limit:number){
  const line=text.trim().replace(/\s+/g," ");
  if(line.length<=limit)return line;
  const head=line.slice(0,limit-1);
  const end=Math.max(head.lastIndexOf(". "),head.lastIndexOf("? "),head.lastIndexOf("! "));
  if(end>limit/2)return head.slice(0,end+1);
  return head.slice(0,head.lastIndexOf(" ")>limit/2?head.lastIndexOf(" "):head.length)+"…";
}

export function presentationSlides(d:Draft,c:StudioContext):Slide[]{
  const slides:Slide[]=[];
  const add=(section:string,title:string,text:string,notes=text)=>{
    slides.push({section,title:excerpt(title,115),body:excerpt(text,260),notes:[title,notes].join("\n\n")});
  };
  const list=(section:string,title:string,items:string[])=>{
    const rows=items.filter(v=>v.trim());
    for(let i=0;i<rows.length;i+=3){
      const group=rows.slice(i,i+3);
      slides.push({section,title,body:group.map(t=>"• "+excerpt(t,92)).join("\n"),notes:group.join("\n")});
    }
  };
  add("Propuesta metodológica",d.title,[c.company,c.minutes+" minutos",c.participants+" participantes"].filter(Boolean).join(" · "));
  add("Propósito","Objetivo general",d.objective);
  list("Propósito","Objetivos específicos",d.specificObjectives);
  add("Metodología","Cómo se realiza la experiencia",d.methodology);
  d.phases.forEach((p,i)=>{
    const section="Actividad "+(i+1)+"   /   Minutos "+p.minuto_inicio+" a "+p.minuto_fin;
    add(section,p.fase,p.objetivo_momento,[p.objetivo_momento,p.descripcion_vivencial].join("\n\n"));
    slides[slides.length-1].timing={from:p.minuto_inicio,to:p.minuto_fin,total:c.minutes};
  });
  list("Preparación","Personal y materiales previstos",c.resources??[]);
  list("Preparación","Requerimientos de la empresa",d.requirements);
  if(d.legalReference.trim())add("Contexto","Marco de referencia",d.legalReference);
  for(const item of d.layout?.technical.customTexts??[]){
    if(item.style.hidden||!item.text.trim())continue;
    if(item.style.graphic==="table"){
      const [header,...rows]=item.text.split("\n").map(r=>r.split("\t"));
      for(let i=0;i<Math.max(1,rows.length);i+=5){
        const group=[header,...rows.slice(i,i+5)];
        const table=group.map(row=>row.map(cell=>excerpt(cell,Math.max(14,Math.floor(100/header.length)))));
        slides.push({section:"Propuesta metodológica",title:excerpt(d.title,90),body:table.map(r=>r.join(" · ")).join("\n"),
          notes:group.map(r=>r.join(" | ")).join("\n"),table});
      }
    }else if(item.style.graphic==="flow"){
      const lines=item.text.split("\n").filter(Boolean);
      for(let i=0;i<lines.length;i+=3){
        const group=lines.slice(i,i+3),steps=group.map(s=>excerpt(s,115));
        slides.push({section:"Secuencia",title:excerpt(d.title,88),steps,body:steps.join("\n"),notes:group.join("\n")});
      }
    }else if(item.style.graphic){
      slides.push({section:"Propuesta metodológica",shape:item.style.graphic,title:excerpt(d.title,88),body:excerpt(item.text,200),notes:item.text});
    }
    else add("Propuesta metodológica",d.title,item.text);
  }
  for(const image of d.images??[]){
    const credit=image.name.replace(/^Referencia (externa|propia) · /,"");
    slides.push({section:"Referencia visual",title:"Imagen de referencia",body:credit,notes:credit,image});
  }
  add("Evaluación","Resultados esperados",d.expectedImpact);
  return slides;
}
