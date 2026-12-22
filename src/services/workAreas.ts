import type { AuthenticatedIdentity } from "./authService";
import { canAccessModule, canSeeEconomics } from "../../supabase/functions/_shared/accessControl";

export const sections = {quote:"Comercial",visit:"Agenda",request:"Por agendar",project:"Proyectos",order:"Bodega",bill:"Cobros",person:"Equipo",message:"Solicitudes"};
export type Area=keyof typeof sections;
export const availableAreas=(role:AuthenticatedIdentity["role"])=>{
  const areas:Area[]=["visit","person"];
  if(role!=="facilitador_externo")areas.push("quote","request");
  if(canAccessModule(role,"TECNICA_CONSULTORIA_SST"))areas.push("project");
  if(canSeeEconomics(role,""))areas.push("order","message");
  if(role==="facilitador_externo"||canSeeEconomics(role,""))areas.push("bill");
  return areas;
};
