export type HourlyTemperature = { timeMs:number; fahrenheit:number };
const hour=3_600_000;
const temperatureValid=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value);

export function readHourlyTemperatures(times:unknown, temperatures:unknown):HourlyTemperature[] {
  if(!Array.isArray(times)||!Array.isArray(temperatures))return [];
  return times.flatMap((seconds,i)=>Number.isInteger(seconds)&&temperatureValid(temperatures[i])
    ?[{timeMs:seconds*1000,fahrenheit:temperatures[i]}]:[]);
}

/** Estimate at the beginning of an upcoming event, or now in an active window. */
export function eventTemperatureF(
  samples:readonly HourlyTemperature[]|undefined,
  modelReference:string|null|undefined,
  event:{start:number;until:number},now:number,
):number|null {
  const reference=modelReference?Date.parse(modelReference):NaN;
  const target=Math.max(event.start,now);
  if(!Array.isArray(samples)||!Number.isFinite(reference)||!Number.isFinite(target)||
     now-reference < -15*60_000 || now-reference > 3*hour || target>=event.until)return null;
  let before:HourlyTemperature|undefined, after:HourlyTemperature|undefined;
  for(const sample of samples){
    if(!sample||!Number.isFinite(sample.timeMs)||!temperatureValid(sample.fahrenheit))continue;
    if(sample.timeMs===target)return Math.round(sample.fahrenheit);
    if(sample.timeMs<target&&(!before||sample.timeMs>before.timeMs))before=sample;
    if(sample.timeMs>target&&(!after||sample.timeMs<after.timeMs))after=sample;
  }
  if(!before||!after||after.timeMs-before.timeMs>hour)return null;
  return Math.round(before.fahrenheit+(after.fahrenheit-before.fahrenheit)*(target-before.timeMs)/(after.timeMs-before.timeMs));
}
