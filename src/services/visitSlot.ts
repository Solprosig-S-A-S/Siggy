import type { ArlReceipt } from "../components/ArlInbox";

export function visitSlot(value?: string) {
  if (!value || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return;
  const [date,time]=value.split("T");
  const day=new Date(date);
  if (!Number.isFinite(day.getTime()) || !day.toISOString().startsWith(date)) return;
  return {date,time};
}

// Los datos parciales sirven al formulario, pero no reservan una visita.
export function receiptVisitFields(row:ArlReceipt) {
  const empty={date:"",time:""};
  if(row.needs_review)return empty;
  const time=row.at_time?.slice(0,5)??"";
  const validTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)?time:"";
  if(row.event_id||row.visit_ids?.length)return {date:"",time:validTime};
  // La entrega de SURA y los intervalos de ejecución no fijan el día de la visita.
  const date=row.details?.visitDate || (row.issuer!=="SURA" && (!row.ends || row.starts===row.ends) ? row.starts : null);
  const validDate=date&&(!row.starts||date>=row.starts)&&(!row.ends||date<=row.ends)&&visitSlot(date+"T00:00");
  return {date:validDate?validDate.date:"",time:validTime};
}

export function receiptSlot(row:ArlReceipt) {
  const {date,time}=receiptVisitFields(row);
  return date&&time?{date,time}:undefined;
}

export function visitEnd(time:string,minutes?:number|null) {
  if (!minutes || minutes<=0 || !Number.isInteger(minutes)) return "";
  const [hour,minute]=time.split(":").map(Number);
  const end=hour*60+minute+minutes;
  return end>=1440?"":String(Math.floor(end/60)).padStart(2,"0")+":"+String(end%60).padStart(2,"0");
}
