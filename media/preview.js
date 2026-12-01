'use strict';

const vscode = acquireVsCodeApi();
const views = new SynchronizedImageView(vscode);
for (const button of document.querySelectorAll('[data-download-index]')) {
  button.addEventListener('click', () => vscode.postMessage({
    type: 'download',
    index: Number(button.dataset.downloadIndex)
  }));
}

async function prepareImage(image) {
  const pane = image.closest('.pane');
  try {
    await image.decode();
    views.add(pane, image, image.naturalWidth, image.naturalHeight);
    return image;
  } catch {
    image.hidden = true;
    pane.querySelector('.decode-error').hidden = false;
    return undefined;
  }
}

function drawDifference(canvas, before, after, width, height) {
  canvas.width = width;
  canvas.height = height;
  const output = canvas.getContext('2d');
  const tile = document.createElement('canvas');
  tile.width = width;
  tile.height = Math.min(height, Math.max(1, Math.floor(262_144 / width)));
  const tileContext = tile.getContext('2d', { willReadFrequently: true });
  const beforeSize = { width: before.naturalWidth, height: before.naturalHeight };
  const afterSize = { width: after.naturalWidth, height: after.naturalHeight };

  let changed = 0;
  for (let y = 0; y < height; y += tile.height) {
    const rows = Math.min(tile.height, height - y);
    tileContext.clearRect(0, 0, width, rows);
    tileContext.drawImage(before, 0, -y);
    const original = tileContext.getImageData(0, 0, width, rows);

    tileContext.clearRect(0, 0, width, rows);
    tileContext.drawImage(after, 0, -y);
    const difference = tileContext.getImageData(0, 0, width, rows);
    changed += highlightPixelDifferences(original.data, difference.data, width, y, beforeSize, afterSize);
    output.putImageData(difference, 0, y);
  }
  return changed;
}

async function showDifference(pane, images) {
  const [before, after] = await Promise.all(images);
  if (!before || !after) return;

  const canvas = pane.querySelector('#diff-image');
  const status = pane.querySelector('#diff-status');
  const width = Math.max(before.naturalWidth, after.naturalWidth);
  const height = Math.max(before.naturalHeight, after.naturalHeight);
  if (width > 32_767 || height > 32_767 || width * height > 64 * 1024 * 1024) {
    status.textContent = status.dataset.tooLarge;
    return;
  }

  try {
    if (drawDifference(canvas, before, after, width, height) === 0) {
      status.textContent = status.dataset.identical;
      return;
    }
    status.hidden = true;
    views.add(pane, canvas, width, height);
  } catch {
    status.textContent = status.dataset.error;
  }
}

const images = Array.from(document.querySelectorAll('img.image'), prepareImage);
const difference = document.getElementById('difference');
if (difference) void showDifference(difference, images);
