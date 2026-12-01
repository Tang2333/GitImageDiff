'use strict';

const blinkInterval = 500;
const layeredModes = new Set(['split', 'overlay', 'blink']);

function clamp(value, min, max) {
  return Math.max(min, Math.min(value, max));
}

function renderMagnifiers(panes, point, view) {
  for (const entry of panes) {
    const { viewport, image, width, height } = entry;
    const size = Math.min(120, viewport.clientWidth, viewport.clientHeight);
    if (!point || image.hidden || point.x >= width || point.y >= height || size < 32) {
      if (entry.magnifier) entry.magnifier.hidden = true;
      continue;
    }

    if (!entry.magnifier) {
      entry.magnifier = document.createElement('canvas');
      entry.magnifier.className = 'magnifier';
      entry.magnifier.setAttribute('aria-hidden', 'true');
      viewport.append(entry.magnifier);
    }
    const lens = entry.magnifier;
    const x = viewport.clientWidth / 2 + (point.x - view.centerX) * view.scale;
    const y = viewport.clientHeight / 2 + (point.y - view.centerY) * view.scale;
    const offset = 12;
    const lensLeft = x + size + offset <= viewport.clientWidth ? x + offset : x - size - offset;
    const lensTop = y + size + offset <= viewport.clientHeight ? y + offset : y - size - offset;
    lens.style.left = `${clamp(lensLeft, 0, viewport.clientWidth - size)}px`;
    lens.style.top = `${clamp(lensTop, 0, viewport.clientHeight - size)}px`;
    lens.style.width = lens.style.height = `${size}px`;

    const dpr = window.devicePixelRatio || 1;
    const pixels = Math.round(size * dpr);
    if (lens.width !== pixels || lens.height !== pixels) lens.width = lens.height = pixels;
    const ctx = lens.getContext('2d');
    const center = pixels / 2;
    const zoom = Math.max(4, view.scale * 3) * dpr;
    ctx.clearRect(0, 0, pixels, pixels);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, center - point.x * zoom, center - point.y * zoom, width * zoom, height * zoom);

    // Mark the exact sampled position in every lens.
    const radius = 6 * dpr;
    ctx.beginPath();
    ctx.moveTo(center - radius, center);
    ctx.lineTo(center + radius, center);
    ctx.moveTo(center, center - radius);
    ctx.lineTo(center, center + radius);
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = '#171717';
    ctx.stroke();
    ctx.lineWidth = dpr;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    lens.hidden = false;
  }
}

function installComparisonLayout(comparison, views, state, saveState, showDifference) {
  const guide = comparison.querySelector('.split-guide');
  const handle = guide.querySelector('.split-handle');
  const controls = comparison.querySelector('.comparison-controls');
  const opacityControls = controls.querySelector('.opacity-controls');
  const opacity = opacityControls.querySelector('input');
  const opacityValue = opacityControls.querySelector('output');
  const blinkToggle = controls.querySelector('.blink-toggle');
  let playing = false;
  let timer;

  const setSplit = value => {
    state.split = clamp(Math.round(value), 0, 100);
    comparison.style.setProperty('--split-position', `${state.split}%`);
    handle.setAttribute('aria-valuenow', String(state.split));
  };
  const setSplitAtPointer = event => {
    const { left, width } = guide.getBoundingClientRect();
    if (width > 0) setSplit(100 * (event.clientX - left) / width);
    saveState();
  };
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    setSplitAtPointer(event);
  });
  handle.addEventListener('pointermove', event => {
    if (handle.hasPointerCapture(event.pointerId)) setSplitAtPointer(event);
  });
  handle.addEventListener('keydown', event => {
    const values = { ArrowLeft: state.split - 2, ArrowDown: state.split - 2,
      ArrowRight: state.split + 2, ArrowUp: state.split + 2, Home: 0, End: 100 };
    if (!Object.hasOwn(values, event.key)) return;
    event.preventDefault();
    setSplit(values[event.key]);
    saveState();
  });
  setSplit(state.split);

  const setOpacity = value => {
    state.opacity = clamp(Math.round(value), 0, 100);
    opacity.value = String(state.opacity);
    opacityValue.textContent = `${state.opacity}%`;
    comparison.style.setProperty('--overlay-opacity', String(state.opacity / 100));
  };
  opacity.addEventListener('input', () => {
    setOpacity(opacity.valueAsNumber);
    saveState();
  });
  setOpacity(state.opacity);

  const updateBlinkTimer = () => {
    clearInterval(timer);
    if (playing && !document.hidden) {
      timer = setInterval(() => {
        comparison.dataset.blinkSide = comparison.dataset.blinkSide === 'before' ? 'after' : 'before';
      }, blinkInterval);
    }
  };
  const setPlaying = value => {
    playing = value;
    blinkToggle.textContent = playing ? blinkToggle.dataset.pause : blinkToggle.dataset.play;
    updateBlinkTimer();
  };
  blinkToggle.addEventListener('click', () => setPlaying(!playing));
  document.addEventListener('visibilitychange', updateBlinkTimer);

  const setMode = mode => {
    const layered = layeredModes.has(mode);
    comparison.dataset.mode = mode;
    comparison.classList.toggle('layered', layered);
    guide.hidden = mode !== 'split';
    opacityControls.hidden = mode !== 'overlay';
    blinkToggle.hidden = mode !== 'blink';
    controls.hidden = opacityControls.hidden && blinkToggle.hidden;
    comparison.dataset.blinkSide = 'before';
    setPlaying(mode === 'blink');

    views.layered = layered;
    views.updateMagnifiers = mode === 'magnifier' ? (point, view) => renderMagnifiers(views.panes, point, view) : undefined;
    if (!layered) showDifference();
    views.render();
  };
  setMode(comparison.dataset.initialMode);
  return setMode;
}
