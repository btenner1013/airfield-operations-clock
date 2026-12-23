import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { santaPassDurationMs } from "../app/santaCadence.ts";
import { valentinePassDurationMs } from "../app/valentineSeason.ts";
import { santaDropSchedule, presentLifetime } from "../app/santaPresentArt.ts";
import { santaSackAnchor } from "../app/santaSleighArt.ts";

const read = name => readFileSync(new URL("../app/" + name, import.meta.url), "utf8");
const route = JSON.parse(read("valentineAnimation.json"));

// Run each actual renderer with a recording canvas and its original timeline.
function renderer(file, dependencies) {
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true},
  });
  const exports = {};
  new Function("require", "exports", outputText)(name => dependencies[name], exports);
  return exports;
}

const phones = [
  // Width, drawing height, local time top, local date bottom, Zulu time top.
  [320, 251, 32, 120, 157],
  [375, 348, 32, 120, 157],
  [390, 389, 41, 138, 186],
  [430, 398, 41, 138, 186],
  [768, 406, 42, 140, 191],
];
const stageFor = ([,,top,dateBottom,zuluTop]) => ({
  headroom: 330, clockTop: 330 + top, obstacles: [], stacked: {dateBottom, zuluTop},
});

test("the sleigh stays between the local date and Zulu digits throughout both phone passes", () => {
  const { drawSanta } = renderer("SantaFlyby.tsx", {
    "./santaCadence": {santaPassDurationMs},
    "./santaSleighArt": {santaSackAnchor,drawSleighTeam(c,x,y,scale) { c.team = {x,y,scale}; }},
    "./santaPresentArt": {santaDropSchedule, presentLifetime,
      paintFallingPresent(c,spec) { c.released.add(spec.at); }},
  });
  for (const phone of phones) for (const direction of [1,-1]) {
    const [w,h] = phone, stage = stageFor(phone);
    const c = {save(){}, restore(){}, translate(){}, scale(){}, released:new Set()};
    for (let frame=0; frame<300; frame++) {
      drawSanta(c,w,h,frame/30,direction,stage);
      const {y,scale} = c.team;
      assert.ok(y - 75*scale >= stage.stacked.dateBottom - 5, "antlers stay clear of the date");
      assert.ok(y + 62*scale <= stage.stacked.zuluTop + 5, "runners stay above the digits");
      assert.ok(476*scale >= 148, "team remains legible");
    }
    assert.equal(c.released.size,6);
  }
});

test("both F-35 peaks are clear of the local clock, with full heart and arrow trails in either direction", () => {
  const { drawValentine } = renderer("ValentineFlyby.tsx", {
    "./valentineSeason": {valentinePassDurationMs},
    "./valentineAnimation.json": route,
  });
  const atlas = {aircraft:{}, smoke:{}};
  for (const phone of phones) for (const mirror of [false,true]) {
    const [w,h] = phone, stage = stageFor(phone);
    const jets = [], trails = [];
    const c = {
      save(){}, restore(){}, scale(){},
      translate(x,y) {this.point = {x,y};},
      drawImage(src,_u,_v,_sw,_sh,x,y,size) {
        if (src === atlas.aircraft) jets.push({...this.point,size});
        else trails.push({x:x+size/2,y:y+size/2});
      },
    };
    const crest = route.frames.reduce((best,[pair],i) =>
      pair.length && pair[0][1] < route.frames[best][0][0][1] ? i : best,0);
    drawValentine(c,w,h,crest/route.fps,mirror,true,atlas,stage);
    assert.equal(jets.length,2);
    for (const {x,y,size} of jets) {
      assert.ok(x > 0 && x < w && size > 90);
      assert.ok(y < phone[2] - 8 || (y > phone[3] + 8 && y < phone[4] - 8));
    }
    jets.length = trails.length = 0;
    drawValentine(c,w,h,9,mirror,false,atlas,stage);
    assert.equal(jets.length,1);
    assert.ok(jets[0].y > 0 && jets[0].y < h);
    assert.ok(trails.length > 240);
    assert.ok(trails.every(({x,y}) => x>0 && x<w && y>0 && y<h));
  }
});
