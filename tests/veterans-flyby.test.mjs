import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { drawVeterans, veteranImages } from "../app/VeteransFlyby.ts";

const layouts = [
  [320, 251, { headroom: 310, stacked: { dateBottom: 120, zuluTop: 164, zuluBottom: 215 } }],
  [390, 389, { headroom: 372, stacked: { dateBottom: 136, zuluTop: 180, zuluBottom: 243 } }],
  [844, 141, { headroom: 89, clockBottom: 174 }],
  [1440, 323, { headroom: 126, clockBottom: 299 }],
  [3840, 1170, { headroom: 178, clockBottom: 623 }],
];

function atlas(file) {
  const data = readFileSync(new URL("../public/assets/" + file, import.meta.url));
  assert.equal(data.toString("ascii", 8, 16), "WEBPVP8X");
  assert.equal(data.readUInt32LE(4) + 8, data.length);
  return { width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 };
}

for (const [night, reverse, mode] of [
  [false, false, "day"], [false, true, "nightB"],
  [true, false, "dayB"], [true, true, "night"],
]) {
  test("Veterans V2 " + mode + " uses one sheet pair and every aircraft crop fits", () => {
    const files = veteranImages(night, reverse);
    assert.deepEqual(files, [0, 1].map(i => "holidays/vets-" + mode + "-" + i + ".webp"));
    const images = files.map(atlas);
    for (const [w, h, stage] of layouts) {
      const seen = new Set();
      let scale, left, top, count;
      const c = {
        save() {}, restore() {},
        translate(x, y) { left = x; top = y; },
        scale(x, y) { assert.equal(x, y); scale *= x; },
        drawImage(sheet, sx, sy, sw, sh, x, y, width, height) {
          seen.add(sheet);
          assert.ok(sx >= 0 && sy >= 0 && sx + sw <= sheet.width && sy + sh <= sheet.height);
          assert.ok(top + scale * y > -stage.headroom && top + scale * (y + height) < h);
          if (count !== null) {
            assert.ok(left + x * scale > 0 && left + (x + width) * scale < w);
            count++;
          }
        },
      };
      for (let i = 0; i < 600; i++) {
        scale = 1;
        count = i === 322 ? 0 : null;
        drawVeterans(c, w, h, i / 60, reverse, night, images, stage);
        if (count !== null) assert.equal(count, 5);
      }
      assert.equal(seen.size, 2);
    }
  });
}

test("Veterans flagpole stays fixed in both directions and leaves room above the panels", () => {
  for (const [w, h, stage] of layouts) {
    for (const reverse of [true, false]) {
      let left, top, scale;
      const c = {
        save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
        translate(x, y) { left = x; top = y; }, scale(x) { scale = x; },
      };
      // The post-flight transform is already set in the pause before hoisting.
      drawVeterans(c, w, h, 10.2, reverse, false, [{}, {}], stage);
      assert.ok(Math.abs(left + 860 * scale - w * 860 / 1280) < 0.01);
      assert.ok(left + 1120 * scale < w);
      assert.ok(top + 222 * scale > 0 && top + 720 * scale < h);
      if (!stage.stacked) assert.ok(top + 222 * scale > stage.clockBottom - stage.headroom);
    }
  }
});
