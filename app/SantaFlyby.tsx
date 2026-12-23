import {drawSleighTeam, santaSackAnchor} from "./santaSleighArt";
import {paintFallingPresent, presentLifetime, santaDropSchedule} from "./santaPresentArt";
import {santaPassDurationMs} from "./santaCadence";
import type {HolidayStage} from "./holidayPlacement";

export function drawSanta(c:CanvasRenderingContext2D,w:number,h:number,t:number,dir:1|-1,stage?:HolidayStage) {
  const seconds=santaPassDurationMs/1000;
  if(t<0 || t>=seconds) return;
  const rows=stage?.stacked;
  // The team extends about 75 units above and 62 below the harness.
  // Centre its silhouette in the gap between the local date and Zulu digits.
  const between=rows && rows.zuluTop>rows.dateBottom && rows.zuluTop<=h;
  const slot=between ? rows.zuluTop-rows.dateBottom : Infinity;
  const span=Math.min(w*(w<700?.59:.335),h*1.54,476*(slot+6)/137);
  const scale=span/476;
  const path=(age:number)=>(w+span)*(age/seconds)-span+8*scale;
  const altitude=between
    ? (age:number)=>(rows.dateBottom+rows.zuluTop)/2+(7+3*Math.sin(age*1.15))*scale
    : (age:number)=>Math.max(scale*78,h*(w<1.6*h?.372:.218))+Math.sin(age*1.15)*h*.018;
  const start=dir===1?path(t):w-path(t);
  c.save();
  c.shadowColor="rgba(7,19,42,.62)";c.shadowBlur=3*scale;c.shadowOffsetY=scale;
  drawSleighTeam(c,start,altitude(t),scale,dir,t);
  c.restore();
  // Compute release locations from the original time, even after resizing or skipped frames.
  for (const spec of santaDropSchedule) {
    const age=t-spec.at;
    if (age<0 || age>=presentLifetime) continue;
    const sack=santaSackAnchor(spec.at,dir);
    const from=path(spec.at);
    const x=(dir===1?from:w-from)+(sack.x-(dir===1?8:468))*scale;
    const y=altitude(spec.at)+(sack.y-61)*scale;
    const fall=Math.min((h-y-4)/213, w/790);
    if(fall<=0) continue;
    c.save();c.translate(x,y);c.scale(fall,fall);
    paintFallingPresent(c,spec,age,0,0,dir,Math.min(1.42,Math.max(1,w/(1400*fall))));
    c.restore();
  }
}
