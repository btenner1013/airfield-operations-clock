import { paintEaster } from "./holiday/easter.mjs";
import { halloween } from "./holiday/halloween.mjs";
import { easterPlacement, halloweenPlacement, type HolidayStage } from "./holidayPlacement";

export const easterImages = ["holidays/cross.png","holidays/dove.png"];

export function drawEaster(c:CanvasRenderingContext2D,w:number,h:number,t:number,
  reverse:boolean,night:boolean,images:HTMLImageElement[],stage:HolidayStage) {
  const {scale, left, top} = easterPlacement(w,h,stage);
  if (scale <= 0) return;
  c.save();
  c.translate(left,top);
  c.scale(scale,scale);
  if (reverse) {c.translate(1280,0); c.scale(-1,1);}
  paintEaster(c,t,night,images[0],images[1]);
  c.restore();
  // Feather the bottom of the golden light below the wood. The birds and
  // cross remain fully opaque, with no abrupt line at the instrument panel.
  const base=top+405*scale;
  const fade=c.createLinearGradient(0,base,0,h-2);
  fade.addColorStop(0,"rgba(0,0,0,0)");
  fade.addColorStop(1,"#000");
  c.save();
  c.globalCompositeOperation="destination-out";
  c.fillStyle=fade;
  c.fillRect(0,base,w,h-base);
  c.restore();
}

export function drawHalloween(c:CanvasRenderingContext2D,w:number,h:number,t:number,
  reverse:boolean,night:boolean) {
  const {scale, left, top} = halloweenPlacement(w,h,night);
  c.save();
  c.translate(left,top);
  c.scale(scale,scale);
  halloween(c,t,night,reverse);
  c.restore();
}
