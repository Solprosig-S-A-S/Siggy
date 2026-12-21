import {prepareCatalogDocumentImage} from "./documentImageService";
// Only these public search terms leave the browser in automatic mode.
export function referenceTopic(text:string){
  const rules:[RegExp,string][]=[
    [/altura|arnés|andamio/i,"fall protection harness"],
    [/ruido|auditiv/i,"hearing protection"],
    [/ergonom|postur|pausas activas/i,"workplace ergonomics"],
    [/movilidad|conducci|seguridad vial/i,"road safety signs"],
    [/químic|sustancia/i,"chemical hazard pictograms"],
    [/evacuaci|emergencia|incendio/i,"emergency exit signs"],
    [/emocion|mental|comunicaci|liderazgo|psicosocial/i,"teamwork workshop"],
    [/eléctric|electric/i,"electrical safety signs"],
    [/protecci|casco|epp/i,"personal protective equipment"],
  ];
  return rules.find(([pattern])=>pattern.test(text))?.[1]??"industrial safety";
}
export type Reference={id:number;title:string;author:string;license:string;page:string;photo:string};
function plain(value:unknown){
  if(typeof value!=="string")return "";
  return value.replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/\s+/g," ").trim();
}
export function readReferences(result:unknown):Reference[]{
  type Metadata={value?:string};
  type Info={thumburl?:string;mime?:string;extmetadata?:Record<string,Metadata>};
  const pages=(result as {query?:{pages?:{pageid:number;title:string;imageinfo?:Info[]}[]}})?.query?.pages;
  const found:Reference[]=[];
  if(!Array.isArray(pages))return found;
  for(const entry of pages){
    const info=entry.imageinfo?.[0],meta=info?.extmetadata;
    if(!info?.thumburl||!/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\//.test(info.thumburl)||
      !Number.isSafeInteger(entry.pageid)||entry.pageid<1||!['image/jpeg','image/png','image/webp'].includes(info.mime??""))continue;
    const license=plain(meta?.LicenseShortName?.value), author=plain(meta?.Artist?.value);
    if(!/^(CC0( 1\.0)?|Public domain|CC BY(-SA)? [1-4]\.0)$/i.test(license)||
      (!author&&!/^(CC0|Public domain)/i.test(license))||meta?.Restrictions?.value)continue;
    const page="https://commons.wikimedia.org/?curid="+entry.pageid;
    const title=plain(entry.title).replace(/^File:/,"").replace(/\.(jpe?g|webp|png)$/i,"");
    if(!title||title.length+author.length>300)continue;
    found.push({id:entry.pageid,title,author,license,page,photo:info.thumburl});
  }
  return found.slice(0,8);
}
export async function searchReferences(query:string){
  const params=new URLSearchParams({action:"query",format:"json",formatversion:"2",origin:"*",
    generator:"search",gsrnamespace:"6",gsrsearch:query.trim()+" filetype:bitmap",gsrlimit:"20",
    prop:"imageinfo",iiprop:"url|mime|extmetadata",iiurlwidth:"960",
    iiextmetadatafilter:"LicenseShortName|Artist|Restrictions"});
  const response=await fetch("https://commons.wikimedia.org/w/api.php?"+params,{
    credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error("No se pudo consultar Wikimedia Commons. Puedes añadir una foto propia.");
  const result=await response.json();
  if(result.error)throw new Error("El buscador de Commons no pudo resolver esta consulta.");
  return readReferences(result);
}
export async function prepareReference(ref:Reference){
  const parts=[ref.title,ref.author,ref.license,ref.page];
  const license=ref.license.toLowerCase().match(/^cc by(-sa)? (\d\.0)$/);
  if(license)parts.push("https://creativecommons.org/licenses/by"+(license[1]??"")+"/"+license[2]+"/");
  return prepareCatalogDocumentImage(ref.photo,"Referencia externa · "+parts.filter(Boolean).join(", "));
}
