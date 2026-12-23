import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { drawMemorial, memorialImages } from "../app/MemorialFlyby.ts";

test("Memorial flight uses the original day and night exposure atlases", () => {
  const sums = memorialImages.map(path => {
    const bytes = readFileSync(new URL("../public/assets/" + path, import.meta.url));
    return createHash("sha256").update(bytes).digest("hex");
  });
  assert.deepEqual(sums, [
    "fbb25c4356cc5f8f689793caf69086bea9a610f033657eb530eae8dcd43d44c7",
    "0b242b8476b2a20d180ce1da529ee6d1b75b2bd20ab30fb0db068cede7212dee",
  ]);
});

// Replay every source exposure, including the rows already clipped by the
// original top edge. The canvas origin is below the header in the clock.
function exposure(w, h, headroom, frame, reverse, night) {
  const rects = [], stack = [];
  let tr = { x: 0, y: headroom, sx: 1, sy: 1 };
  const ctx = {
    getTransform() { return { a: tr.sx }; },
    save() { stack.push({...tr}); },
    restore() { tr = stack.pop(); },
    translate(x, y) { tr.x += x * tr.sx; tr.y += y * tr.sy; },
    scale(x, y) { tr.sx *= x; tr.sy *= y; },
    drawImage(atlas, a, b, sw, sh, x, y, width, height) {
      assert.equal(atlas, night ? "night" : "day");
      assert.equal(Math.abs(tr.sx), tr.sy);
      assert.equal(sw, width);
      assert.equal(sh, height);
      const left = tr.x + x * tr.sx, right = left + width * tr.sx;
      assert.ok(Math.min(left, right) > 0 && Math.max(left, right) < w);
      const top = tr.y + y * tr.sy;
      assert.ok(top >= 0 && top + height * tr.sy < headroom + h);
      if (this.shadowOffsetY < 0) return; // phone rim under the same exposure
      rects.push({ left: Math.min(left, right), right: Math.max(left, right), top });
    },
  };
  drawMemorial(ctx, w, h, frame / 60, reverse, night, ["day", "night"], { headroom });
  assert.equal(stack.length, 0);
  return rects;
}

test("the missing man reaches the real top edge and both approaches fit through the last exposure", () => {
  for (const [w, h, top] of [[320,250,311],[390,389,372],[844,142,88],
    [1440,324,125],[1920,496,158],[3840,1528,178]]) {
    for (const night of [false, true]) for (let f=0;f<510;f++) {
      const left = exposure(w,h,top,f,false,night), right = exposure(w,h,top,f,true,night);
      assert.equal(left.length, right.length);
      left.forEach((r,i) => assert.ok(Math.abs(w - r.left - right[i].right) < 1e-6));
      if (f === 162) assert.equal(left.length, 4);
      if (f === 349) assert.equal(left[2].top, 0);
      if (f === 369) assert.equal(left.length, 3);
      if (f === 475) assert.equal(left.at(-1).top, 0);
      if (f > 475) assert.equal(left.length, 0);
    }
  }
});
