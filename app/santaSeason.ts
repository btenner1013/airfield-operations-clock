const memphis = new Intl.DateTimeFormat("en-US",{
  timeZone:"America/Chicago",
  month:"numeric",
  day:"numeric",
  hour:"2-digit",
  minute:"2-digit",
  hourCycle:"h23",
});

export function santaInSeason(utcMs:number) {
  if(!Number.isFinite(utcMs)||Math.abs(utcMs)>8.64e15)return false;
  const parts=memphis.formatToParts(utcMs);
  const part=(name:string)=>Number(parts.find(p=>p.type===name)?.value);
  return part("month")===12;
}
