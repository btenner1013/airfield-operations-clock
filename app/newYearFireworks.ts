const memphis = new Intl.DateTimeFormat("en-US", {
  timeZone:"America/Chicago",year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric",hourCycle:"h23",
});
export type FireworksMode = "off"|"regular"|"midnight";
export function newYearFireworksMode(utcMs:number, trusted:boolean, reduced:boolean):FireworksMode {
  if(!trusted||reduced||!Number.isFinite(utcMs)||Math.abs(utcMs)>8.64e15)return "off";
  const parts=memphis.formatToParts(utcMs);
  const part=(key:string)=>Number(parts.find(p=>p.type===key)?.value);
  if(part("month")===12&&part("day")>=26)return "regular";
  if(part("month")!==1||part("day")!==1)return "off";
  return part("hour")===0&&part("minute")<5?"midnight":"regular";
}

export const fireworksPalette=["#ffcf65","#fc72a8","#81e6ff","#b2faa8","#d1a2ff","#ff966e"];
export function celebrationYear(utcMs:number):number|null {
  if(!Number.isFinite(utcMs)||Math.abs(utcMs)>8.64e15)return null;
  const parts=memphis.formatToParts(utcMs);
  const part=(key:string)=>Number(parts.find(p=>p.type===key)?.value);
  if(part("month")===12&&part("day")>=26)return part("year")+1;
  if(part("month")===1&&part("day")===1)return part("year");
  return null;
}

export const burstDuration=7050;
export function fireworksCadenceMs(night:boolean, mode:Exclude<FireworksMode,"off">) {
  return mode==="midnight"?8400:night?11200:14500;
}
