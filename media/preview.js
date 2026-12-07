'use strict';

const vscode = acquireVsCodeApi();
const saved = vscode.getState();
const slider = document.querySelector('#tolerance');
const toleranceInput = document.querySelector('#tolerance-value');
const state = {
  view: saved?.scale ? saved : saved?.view,
  tolerance: saved?.tolerance ?? slider?.valueAsNumber,
  split: saved?.split ?? 50,
  opacity: saved?.opacity ?? 50
};
const views = new SynchronizedImageView(state.view, view => {
  state.view = view;
  vscode.setState(state);
});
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

function* drawDifference(canvas, before, after, tolerance) {
  const { width, height } = canvas;
  const output = canvas.getContext('2d');
  const tile = document.createElement('canvas');
  tile.width = width;
  tile.height = Math.min(height, Math.max(1, Math.floor(262_144 / width)));
  const tileContext = tile.getContext('2d', { willReadFrequently: true });
  const beforeSize = { width: before.naturalWidth, height: before.naturalHeight };
  const afterSize = { width: after.naturalWidth, height: after.naturalHeight };

  for (let y = 0; y < height; y += tile.height) {
    const rows = Math.min(tile.height, height - y);
    tileContext.clearRect(0, 0, width, rows);
    tileContext.drawImage(before, 0, -y);
    const original = tileContext.getImageData(0, 0, width, rows);

    tileContext.clearRect(0, 0, width, rows);
    tileContext.drawImage(after, 0, -y);
    const difference = tileContext.getImageData(0, 0, width, rows);
    colorPixelDifferences(original.data, difference.data, width, y, beforeSize, afterSize, tolerance);
    output.putImageData(difference, 0, y);
    yield;
  }
}

function installDifference(pane, before, after) {
  const canvas = pane.querySelector('#diff-image');
  const status = pane.querySelector('#diff-status');
  const width = Math.max(before.naturalWidth, after.naturalWidth);
  const height = Math.max(before.naturalHeight, after.naturalHeight);
  if (width > 32_767 || height > 32_767 || width * height > 64 * 1024 * 1024) {
    status.textContent = status.dataset.tooLarge;
    return () => false;
  }

  canvas.width = width;
  canvas.height = height;
  let ready = false;
  let frame;
  const redraw = () => {
    ready = false;
    cancelAnimationFrame(frame);
    const tiles = drawDifference(canvas, before, after, state.tolerance);
    const paint = () => {
      const deadline = performance.now() + 8;
      try {
        do {
          if (tiles.next().done) {
            if (canvas.hidden) {
              status.hidden = true;
              views.add(pane, canvas, width, height);
              slider.disabled = false;
              toleranceInput.disabled = false;
            }
            ready = true;
            return;
          }
        } while (performance.now() < deadline);
        frame = requestAnimationFrame(paint);
      } catch {
        canvas.hidden = true;
        slider.disabled = true;
        toleranceInput.disabled = true;
        status.hidden = false;
        status.textContent = status.dataset.error;
      }
    };
    frame = requestAnimationFrame(paint);
  };
  const setTolerance = value => {
    slider.value = String(value);
    if (value === state.tolerance) return;
    state.tolerance = value;
    vscode.setState(state);
    vscode.postMessage({ type: 'comparisonTolerance', tolerance: value });
    redraw();
  };
  slider.addEventListener('input', () => {
    toleranceInput.value = slider.value;
    setTolerance(slider.valueAsNumber);
  });
  toleranceInput.addEventListener('input', () => {
    if (toleranceInput.validity.valid && Number.isInteger(toleranceInput.valueAsNumber)) {
      setTolerance(toleranceInput.valueAsNumber);
    }
  });
  toleranceInput.addEventListener('blur', () => {
    const value = toleranceInput.valueAsNumber;
    if (Number.isFinite(value)) {
      setTolerance(Math.max(Number(slider.min), Math.min(Number(slider.max), Math.round(value))));
    }
    toleranceInput.value = slider.value;
  });
  toleranceInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      toleranceInput.blur();
    }
  });
  redraw();
  return () => ready;
}

async function showComparison(pane, images) {
  const comparison = pane.closest('.comparison');
  let setMode;
  let isDifferenceReady;
  let exporting = false;
  const canExport = () => !exporting && (views.layered || isDifferenceReady?.());

  async function exportComparison(action) {
    if (!canExport()) {
      closeMenu(true);
      return;
    }

    views.flushPointer();
    const capture = captureComparisonPng(comparison);
    closeMenu(true);
    exporting = true;
    try {
      if (action === 'copy') {
        // Request clipboard access during the user gesture, even if encoding is pending.
        void capture.catch(() => {});
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': capture })]);
        vscode.postMessage({ type: 'comparisonCopied' });
        exporting = false;
      } else {
        vscode.postMessage({ type: 'saveComparison', png: await (await capture).arrayBuffer() });
      }
    } catch {
      exporting = false;
      vscode.postMessage({ type: action === 'copy' ? 'comparisonCopyFailed' : 'comparisonCaptureFailed' });
    }
  }
  const closeMenu = installComparisonMenu(comparison, views, {
    isReady: () => Boolean(setMode),
    canExport,
    onExport: exportComparison,
    onMode(mode) {
      setMode(mode);
      vscode.postMessage({ type: 'comparisonMode', mode });
    },
    onFileInfo(index, kind) {
      vscode.postMessage({ type: 'copyImageFileInfo', index, kind });
    }
  });

  const [before, after] = await Promise.all(images);
  if (!before || !after) return;

  setMode = installComparisonLayout(comparison, views, state, () => vscode.setState(state), () => {
    isDifferenceReady ??= installDifference(pane, before, after);
  });
  window.addEventListener('message', ({ data }) => {
    if (data?.type !== 'comparisonExportFinished') return;
    exporting = false;
  });
}

const images = Array.from(document.querySelectorAll('img.image'), prepareImage);
const difference = document.getElementById('difference');
if (difference) {
  slider.value = String(state.tolerance);
  state.tolerance = slider.valueAsNumber;
  toleranceInput.value = slider.value;
  void showComparison(difference, images);
}
