import type { ArlReceipt } from "../components/ArlInbox";

export function visitSlot(value?: string) {
  if (!value || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return;
  const [date,time]=value.split("T");
  const day=new Date(date);
  if (!Number.isFinite(day.getTime()) || !day.toISOString().startsWith(date)) return;
  return {date,time};
}

export function receiptSlot(row:ArlReceipt) {
  if (row.needs_review || row.event_id || row.visit_ids?.length || !row.at_time) return;
  // La entrega de SURA y las ventanas de ejecución no son citas.
  const date=row.details?.visitDate || (row.issuer!=="SURA" && (!row.ends || row.starts===row.ends) ? row.starts : null);
  if (!date || (row.starts && date<row.starts) || (row.ends && date>row.ends)) return;
  return visitSlot(date+"T"+row.at_time.slice(0,5));
}

export function visitEnd(time:string,minutes?:number|null) {
  if (!minutes || minutes<=0 || !Number.isInteger(minutes)) return "";
  const [hour,minute]=time.split(":").map(Number);
  const end=hour*60+minute+minutes;
  return end>=1440?"":String(Math.floor(end/60)).padStart(2,"0")+":"+String(end%60).padStart(2,"0");
}
