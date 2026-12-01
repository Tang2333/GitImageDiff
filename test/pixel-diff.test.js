'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { highlightPixelDifferences } = require('../media/pixel-diff');

test('marks RGB and alpha changes and ignores hidden RGB values', () => {
  const size = { width: 4, height: 1 };
  const before = [10, 20, 30, 255, 1, 2, 3, 255, 4, 5, 6, 128, 7, 8, 9, 0];
  const after = [10, 20, 30, 255, 1, 2, 4, 255, 4, 5, 6, 127, 9, 8, 7, 0];
  assert.equal(highlightPixelDifferences(before, after, 4, 0, size, size), 2);
  assert.deepEqual(after, [10, 20, 30, 0, 249, 58, 125, 255, 249, 58, 125, 255, 9, 8, 7, 0]);
});

test('marks pixels inside only one image and ignores padding outside both images', () => {
  const beforeSize = { width: 1, height: 3 };
  const afterSize = { width: 2, height: 2 };
  const before = new Uint8ClampedArray(16);
  const after = new Uint8ClampedArray(16);
  assert.equal(highlightPixelDifferences(before, after, 2, 1, beforeSize, afterSize), 2);
  assert.deepEqual([...after], [0, 0, 0, 0, 249, 58, 125, 255, 249, 58, 125, 255, 0, 0, 0, 0]);
});
