'use strict';

function colorPixelDifferences(before, after, width, startRow, beforeSize, afterSize, tolerance) {
  for (let p = 0; p < after.length; p += 4) {
    const pixel = p / 4;
    const x = pixel % width;
    const y = startRow + Math.floor(pixel / width);
    const inBefore = x < beforeSize.width && y < beforeSize.height;
    const inAfter = x < afterSize.width && y < afterSize.height;
    const beforeAlpha = before[p + 3];
    const afterAlpha = after[p + 3];
    // Coverage differences stay red at every slider setting.
    let delta = inBefore !== inAfter ? 256 : Math.abs(beforeAlpha - afterAlpha);
    if (beforeAlpha !== 0 && afterAlpha !== 0) {
      delta = Math.max(delta, Math.abs(before[p] - after[p]),
        Math.abs(before[p + 1] - after[p + 1]), Math.abs(before[p + 2] - after[p + 2]));
    }
    if (delta !== 0) {
      const withinTolerance = delta <= tolerance;
      after[p] = withinTolerance ? 48 : 224;
      after[p + 1] = withinTolerance ? 116 : 52;
      after[p + 2] = withinTolerance ? 240 : 63;
      after[p + 3] = 255;
    } else {
      const gray = Math.round(before[p] * 0.2126 + before[p + 1] * 0.7152 + before[p + 2] * 0.0722);
      after[p] = gray;
      after[p + 1] = gray;
      after[p + 2] = gray;
    }
  }
}

if (typeof module !== 'undefined') module.exports = { colorPixelDifferences };
