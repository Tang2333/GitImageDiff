'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { colorPixelDifferences } = require('../media/pixel-diff');

test('shows matching pixels in gray, changes within tolerance in blue, and larger changes in red', () => {
  const size = { width: 4, height: 1 };
  const before = [100, 150, 200, 128, 1, 2, 3, 255, 4, 5, 6, 128, 7, 8, 9, 0];
  const after = [100, 150, 200, 128, 1, 2, 21, 255, 4, 5, 6, 109, 91, 82, 73, 0];
  colorPixelDifferences(before, after, 4, 0, size, size, 18);
  assert.deepEqual(after, [143, 143, 143, 128, 48, 116, 240, 255, 224, 52, 63, 255, 8, 8, 8, 0]);
});

test('moves a one-channel change from red to blue at the exact threshold', () => {
  const size = { width: 1, height: 1 };
  const before = [42, 0, 0, 255];
  const original = [43, 0, 0, 255];
  const red = [...original];
  const blue = [...original];
  colorPixelDifferences(before, red, 1, 0, size, size, 0);
  colorPixelDifferences(before, blue, 1, 0, size, size, 1);
  assert.deepEqual(red, [224, 52, 63, 255]);
  assert.deepEqual(blue, [48, 116, 240, 255]);
});

test('marks pixels inside only one image in red even at maximum tolerance', () => {
  const beforeSize = { width: 1, height: 3 };
  const afterSize = { width: 2, height: 2 };
  const before = new Uint8ClampedArray(16);
  const after = new Uint8ClampedArray(16);
  colorPixelDifferences(before, after, 2, 1, beforeSize, afterSize, 255);
  assert.deepEqual([...after], [0, 0, 0, 0, 224, 52, 63, 255, 224, 52, 63, 255, 0, 0, 0, 0]);
});
