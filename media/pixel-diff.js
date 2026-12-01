'use strict';

function highlightPixelDifferences(before, after, width, startRow, beforeSize, afterSize) {
  let changed = 0;
  for (let p = 0; p < after.length; p += 4) {
    const pixel = p / 4;
    const x = pixel % width;
    const y = startRow + Math.floor(pixel / width);
    const inBefore = x < beforeSize.width && y < beforeSize.height;
    const inAfter = x < afterSize.width && y < afterSize.height;
    const alpha = before[p + 3];
    const different = inBefore !== inAfter || alpha !== after[p + 3] ||
      (alpha !== 0 && (before[p] !== after[p] || before[p + 1] !== after[p + 1] || before[p + 2] !== after[p + 2]));
    if (different) {
      after[p] = 249;
      after[p + 1] = 58;
      after[p + 2] = 125;
      after[p + 3] = 255;
      changed++;
    } else {
      after[p + 3] = 0;
    }
  }
  return changed;
}

if (typeof module !== 'undefined') module.exports = { highlightPixelDifferences };
