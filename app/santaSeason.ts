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
  // Recurs annually. 23:59:00 on Dec 31 is already out of season.
  return part("month")===12 && (part("day")<31 || part("hour")<23 || part("minute")<59);
}
