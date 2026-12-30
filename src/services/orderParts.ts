import type {OrderValues} from "./arlImport";

export type SitePart = {name:string;hours:string};

export function splitContact(values:OrderValues) {
  let contact=values.contact||"";
  const email=contact.match(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
  if(email)contact=contact.replace(email,"");
  const phone=contact.match(/(?:\+?57[\s.-]*)?(?:\(?\d{3}\)?[\s.-]*)?\d{3}[\s.-]*\d{4}(?:\s*(?:ext\.?|x)\s*\d+)?/i)?.[0];
  if(phone)contact=contact.replace(phone,"");
  if(phone||email)contact=contact.replace(/(?:\s*(?:[-·|,;:/]|tel[eé]fono|celular|correo(?: electr[oó]nico)?|\btel\.?))+\s*$/i,"").trim();
  const separate=email && values.email && email.toLowerCase()!==values.email.toLowerCase();
  return {...values,contact,phone:values.phone||phone||"",email:email||values.email||"",
    ...(separate?{orderEmail:values.email}:{})};
}

function stored<T>(raw:string|undefined,keys:string[]):T[]|undefined{
  if(!raw)return;
  try {
    const rows=typeof raw==="string"?JSON.parse(raw):raw;
    if(Array.isArray(rows)&&rows.every(r=>r&&keys.every(k=>typeof r[k]==="string")))return rows;
  } catch { /* Leer el texto de órdenes antiguas. */ }
}

export function readSites(values:OrderValues):SitePart[]{
  return stored<SitePart>(values.siteItems,["name","hours"]) ??
    (values.sites||"").split(/\r?\n/).filter(s=>s.trim()).map(s=>{
      const m=s.trim().match(/^(.*?)\s*[:;]\s*(\d+(?:[.,]\d+)?)\s*h(?:oras?)?$/i);
      return {name:(m?.[1]??s).trim(),hours:m?.[2].replace(",",".")||""};
    });
}

export function contactAndNotes(row:{contact:string;details:OrderValues}){
  const c=splitContact({...row.details,contact:row.contact});

  return [c.contact&&"Contacto: "+c.contact,c.phone&&"Teléfono: "+c.phone,
    c.email&&"Correo: "+c.email].filter(Boolean).join("\n");
}
