import type {TechnicalWorkspace, TechnicalAssignment} from "./technicalWorkflow.ts";

export const allocationHours = (
  data: TechnicalWorkspace,
  item: TechnicalAssignment,
) =>
  item.status !== "cancelled"
    ? item.hours
    : data.executions
        .filter(
          (row) => row.assignmentId === item.id && row.review === "approved",
        )
        .reduce((sum, row) => sum + (row.recognizedHours ?? 0), 0);

export function monthlyAllocations(data:TechnicalWorkspace){
  const activities=new Map(data.activities.map(a=>[a.id,a.month]));
  const allocations=new Map<string,{hours:number;cost:number;pendingRates:number}>();
  for(const a of data.assignments){
    const month=activities.get(a.activityId);
    if(!month)continue;
    const row=allocations.get(month)??{hours:0,cost:0,pendingRates:0};
    const h=allocationHours(data,a);
    row.hours+=h;
    row.cost+=h*(a.hourlyPay??0);
    if(h>0&&a.hourlyPay==null)row.pendingRates+=1;
    allocations.set(month,row);
  }
  return allocations;
}

export function plannedBalanceFor(authorized:number|null,reserve:number,fixed:number,fees:number,pendingRates:number){
  return authorized==null||pendingRates>0?null:authorized-(reserve+fixed+fees);
}
