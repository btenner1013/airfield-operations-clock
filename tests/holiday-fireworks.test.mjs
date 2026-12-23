import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import * as layers from "../app/holiday/fireworks.mjs";
import * as placement from "../app/holidayPlacement.ts";
import * as clock from "../app/newYearFireworks.ts";

// Run the actual canvas factory without starting a browser or a second clock.
const source = readFileSync(new URL("../app/NewYearFireworks.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {compilerOptions:{
  target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.ReactJSX,
}}).outputText;
const api = {};
const imports = {"./holiday/fireworks.mjs":layers, "./holidayPlacement":placement, "./newYearFireworks.ts":clock};
new Function("require","exports",compiled)(name => imports[name],api);

const screens = [
  [320,251,310,342,[{left:77,right:300,bottom:308}],true],
  [390,389,372,411,[{left:92,right:370,bottom:360}],true],
  [844,142,88,118,[{left:28,right:475,bottom:70},{left:715,right:821,bottom:93}],false],
  [1440,324,125,190,[{left:60,right:556,bottom:109},{left:1230,right:1389,bottom:160}],false],
  [3840,1528,178,809,[{left:94,right:856,bottom:154}],false],
];
function frame(draw,[w,h,headroom,clockTop,obstacles,stacked],time) {
  const points = [];
  const ctx = {
    save(){}, restore(){}, translate(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){}, drawImage(){},
    createLinearGradient(){return {addColorStop(){}};},
    fillRect(x,y,width,height) {
      if (this.globalCompositeOperation !== "destination-out" && this.globalAlpha > .1) {
        points.push([this.fillStyle, x + width/2, y + height/2]);
      }
    },
  };
  const previous = globalThis.document;
  globalThis.document = {createElement:()=>({getContext:()=>null})};
  try {
    draw(ctx,w,h,time,{headroom,clockTop,obstacles,stacked:stacked ? {} : undefined});
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
  return points;
}

test("every fireworks show opens in progress and repeats after exactly four volleys",()=>{
  for(const year of [null,2040]) for(const [mode,night] of [["regular",true],["regular",false],["midnight",true]]) {
    const draw = api.makePyro(year,mode,night);
    const loop = 4*clock.fireworksCadenceMs(night,year === null ? "regular" : mode)/1000;
    const first = frame(draw,screens[3],0);
    assert.ok(first.length>100);
    assert.deepEqual(frame(draw,screens[3],loop),first);
    for(const seconds of [1.12,2.46,3.35,4.25,5.28]) assert.ok(frame(draw,screens[3],seconds).length>10);
  }
});

test("the year is centred above both clock layouts and changes with Memphis New Year",()=>{
  const digits = (year,screen) => frame(api.makePyro(year,"regular",false),screen,4.96)
    .filter(([color])=>color==="#ffb431" || color==="#ffed9d");
  for(const screen of screens) {
    const [w,,,clockTop] = screen;
    const points = digits(clock.celebrationYear(Date.parse("2038-12-31T21:00:00Z")),screen);
    assert.ok(points.length>240);
    assert.notDeepEqual(points,digits(2038,screen));
    const x = points.map(p=>p[1]), y = points.map(p=>p[2]);
    assert.ok(Math.abs((Math.min(...x)+Math.max(...x))/2 - w/2) < w*.02);
    assert.ok(Math.min(...y)>0 && Math.max(...y)<clockTop);
  }
});

test("Independence Day gets red, white and blue stars, with no New Year gold digits",()=>{
  for(const night of [true,false]) {
    const points = frame(api.makePyro(null,"regular",night),screens[1],4.97);
    const colors = new Set(points.map(([color])=>color));
    for(const color of ["#ff254b","#e3eeff","#467fff"]) assert.ok(colors.has(color),color);
    assert.ok(!colors.has("#ffb431") && !colors.has("#ffed9d"));
  }
});
