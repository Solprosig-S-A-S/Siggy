import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { ASSISTANT_LIMIT } from "./assistantLimit.ts";

const operation = "work-center:assistant:daily";

export function cartagenaMidnight(now: Date) {
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone:"America/Bogota" }).format(now);
  return new Date(day + "T00:00:00-05:00").toISOString();
}

// Compare both the day and the previous count before claiming a slot. A concurrent
// request that loses the race re-reads the same row. No prompt or response is stored.
export async function assistantQuota(admin:SupabaseClient, userId:string, claim:boolean, now=new Date()) {
  const start=cartagenaMidnight(now);
  const table=()=>admin.from("security_request_limits");
  for (let attempt=0;attempt<=ASSISTANT_LIMIT;attempt++) {
    const {data:row,error}=await table().select("window_start,requests")
      .eq("user_id",userId).eq("operation",operation).maybeSingle();
    if (error || (row && (Date.parse(row.window_start)>Date.parse(start) || !Number.isInteger(row.requests) || row.requests<0))) {
      throw Error("No se pudo verificar el límite diario.");
    }
    const used=row && Date.parse(row.window_start)===Date.parse(start) ? row.requests : 0;
    if (!claim || used>=ASSISTANT_LIMIT) return {granted:false,remaining:Math.max(0,ASSISTANT_LIMIT-used)};
    const next={window_start:start,requests:used+1};
    if (!row) {
      const result=await table().insert({user_id:userId,operation,...next});
      if (result.error?.code==="23505") continue;
      if (result.error) throw Error("No se pudo iniciar el contador.");
    } else {
      const result=await table().update(next).eq("user_id",userId).eq("operation",operation)
        .eq("window_start",row.window_start).eq("requests",row.requests).select("requests").maybeSingle();
      if (result.error) throw Error("No se pudo actualizar el contador.");
      if (!result.data) continue;
    }
    return {granted:true,remaining:ASSISTANT_LIMIT-next.requests};
  }
  throw Error("No se pudo reservar la consulta.");
}
