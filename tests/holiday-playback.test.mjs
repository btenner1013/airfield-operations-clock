import test from "node:test";
import assert from "node:assert/strict";
import {holidayBounds, groundPlacement, leprechaunPlacement, turkeyPlacement, yearPlacement, easterPlacement, halloweenPlacement} from "../app/holidayPlacement.ts";
import {holidayProgram} from "../app/holidayCalendar.ts";
import {nextPassAt, nextDirection, playbackDuration, availablePassMs} from "../app/holidayPlayback.ts";
import {flybyPolicy} from "../app/flyby.ts";
import {celebrationYear} from "../app/newYearFireworks.ts";

const seasons = ["02-14","03-03","03-17","03-28","05-31","10-30","10-31","11-10","11-11","11-25","12-27"]
  .map(date=>holidayProgram(Date.parse("2027-"+date+"T18:00:00Z")).pass);

test("turkey enters and exits completely, lands at ground level and clears the panel in either direction",()=>{
  for (const [w,h] of [[320,240],[390,391],[768,520],[844,140],[1440,325],[1920,485],[3840,1170]]) {
    const {left,scale,size,baseline} = turkeyPlacement(w,h);
    assert.ok(left-85*scale+130*size<=0);
    assert.ok(left+1400*scale-130*size>=w);
    assert.ok(baseline-196*size-36*scale>0);
    assert.ok(baseline+13*size<h && baseline>h*.95);
    assert.ok(Math.abs(2*left+1280*scale-w)<.001);
  }
});

test("the doves can climb above the header, with all three pumpkin faces inside the usable sky",()=>{
  for(const [w,h,headroom] of [[320,240,310],[390,391,370],[768,520,360],[844,140,88],[1440,325,126],[1920,485,158],[3840,1170,200]]){
    const stage={headroom,stacked:headroom>300};
    const easter=easterPlacement(w,h,stage);
    assert.ok(easter.top >= -headroom && easter.top + 405*easter.scale < h);
    assert.ok(Math.abs(easter.left + 640*easter.scale-w/2)<.01);
    for(const night of [true,false]){
      const {scale,top,left}=halloweenPlacement(w,h,night);
      for(const [x,y] of [[207,night?342:367],[485,night?339:379],[987,night?342:376]]){
        assert.ok(left+(x-69)*scale>=0 && left+(x+69)*scale<=w);
        assert.ok(top+(y-69)*scale>=0 && top+(y+69)*scale<h);
      }
    }
  }
});

test("only one pass follows each genuine C-17 departure for the full range of launch gaps", ()=>{
  for (const {cadence} of seasons) {
    let time = 0, dir = null;
    assert.equal(nextPassAt(0,true,null,null,cadence),null);
    for (const gap of [15_000,26_000,29_999,15_001,23_000,30_000]) {
      const end = time + 13_000;
      const start = nextPassAt(end,true,end,null,cadence);
      assert.equal(start,end+950);
      const freshDir=nextDirection(dir);
      assert.notEqual(dir,freshDir);dir=freshDir;
      for(const duration of [10_000,12_000,13_000,13_278,14_000,16_000,20_000]){
        const done = start + playbackDuration(duration,true);
        assert.ok(done <= end + gap - 300);
        assert.equal(nextPassAt(done,true,null,start,cadence),null);
        assert.equal(playbackDuration(duration,false),duration);
      }
      time = end + gap;
    }
  }
  assert.equal(availablePassMs,13_750);
});

test("independent solo passes use start-to-start time and do not reset direction as lighting or eligibility changes",()=>{
  for(const {cadence} of seasons){
    const start=nextPassAt(0,false,null,null,cadence);
    assert.equal(start,8_000);
    let dir=nextDirection(null);
    for(let i=1; i<=5; i++){
      const last=start+(i-1)*cadence;
      assert.equal(nextPassAt(last+10000,true,null,last,cadence),null);
      assert.equal(nextPassAt(last+11000,false,null,last,cadence),last+cadence);
      assert.equal(nextPassAt(last+12000,false,last+12000,last,cadence),last+12950);
      const next=nextDirection(dir);assert.equal(next,-dir);dir=next;
    }
  }
});

test("thunderstorms, low ceilings, lightning, shear and warnings only remove aircraft eligibility",()=>{
  const clear={category:"VFR",reducedMotion:false,currentAtis:true,alerts:[],windShear:null,
    lightning:{sourceTime:"2027-03-17T19:54Z",level:"none",isStale:false,isUnavailable:false}};
  assert.ok(flybyPolicy(clear).eligible);
  for(const update of [{category:"MVFR"},{category:"IFR"},{category:"LIFR"},{category:"UNAVAILABLE"},
    {windShear:{stale:false}}, {alerts:[{scope:"current",severity:"warning",sourceTime:"2027-03-17T19:54Z",stale:false}]},
    ...["vicinity","station","severe"].map(level=>({lightning:{...clear.lightning,level}}))]){
    const state=flybyPolicy({...clear,...update});
    assert.equal(state.eligible,false);
    for(const {cadence} of seasons)assert.equal(nextPassAt(13000,state.eligible,null,0,cadence),cadence);
  }
});

test("Christmas and New Year are simultaneous independent layers with a single incoming year",()=>{
  for(const y of [2027,2029,2037,2099])for(let i=0;i<7*24;i++){
    const ms=Date.UTC(y,11,26,6+i);
    const p=holidayProgram(ms);
    assert.equal(p.background?.year,celebrationYear(ms));
    assert.equal(p.background?.year,y+1);
    assert.equal(p.pass?.kind,i<144?"santa":undefined);
  }
});

test("the canvas ends above the panel and grounded art uses the same baseline at all supported sizes",()=>{
  for(const [w,header,panel] of [[3840,320,1360],[1920,155.8,667],[1366,108,380],[844,86,237],[390,369,768],[320,309,665]]){
    const box=holidayBounds(w,header,panel);
    assert.ok(box.top+box.height<=panel-7);
    const boots=leprechaunPlacement(w,box.height);
    const feet=groundPlacement(w,box.height,512,410,388,.38,.4);
    for(const [art,width,foot] of [[boots,284,174],[feet,512,388]]){
      assert.ok(art.top>0 && art.scale*width<=w*.41+.001);
      assert.ok(Math.abs(art.top+foot*art.scale-boots.baseline)<.01);
      assert.ok(box.height-boots.baseline>=2 && box.height-boots.baseline<=Math.max(3,box.height*.012));
    }
  }
  for(const args of [[0,10,490],[390,200,211],[NaN,0,80],[320,280,200]])assert.equal(holidayBounds(...args),null);
});

test("the coin toss fits between the windsock and Julian date and the boots stay down on smaller phones and TVs",()=>{
  const phone=leprechaunPlacement(390,390);
  const x=170*390/720+phone.stopShift;
  assert.ok(x-(273-284*.65)*phone.scale>74);
  assert.ok(x+(284*.65-124)*phone.scale<155);
  const short=leprechaunPlacement(320,250);
  assert.ok(short.top+16*short.scale>203);
  for (const [w,h] of [[1440,324],[1920,496],[3840,1528]]) {
    const tv=leprechaunPlacement(w,h);
    assert.ok(160 * tv.scale < w * .086);
    assert.ok(tv.top + 174*tv.scale >= h - Math.ceil(.01*h));
  }
});

test("the lit incoming year fits the measured space above the digits",()=>{
  for(const [width,headroom,clockTop,obstacles] of [
    [390,372,411,[{left:92,right:370,bottom:360}]],
    [1440,125,190,[{left:60,right:556,bottom:109},{left:1230,right:1389,bottom:160}]],
    [844,88,118,[{left:28,right:297,bottom:82}]],
    [3840,324,546,[{left:85,right:1300,bottom:277}]],
    [3840,178,809,[{left:94,right:856,bottom:154}]]]){
    const p=yearPlacement(width,{headroom,clockTop,obstacles});
    const top=p.top+headroom-p.size*.15;
    assert.ok(p.top+headroom>=p.size*.31,"space for the burst above the year");
    assert.ok(top>=0 && p.size > width*.10 && top+p.size*.30<clockTop);
    for(const o of obstacles)assert.ok(o.right<=width/2-p.size/2||o.left>=width/2+p.size/2||o.bottom<top);
  }
});
