'use strict';

const fitMargin = 16;
const maxScale = 32;

class SynchronizedImageView {
  constructor(view, saveView) {
    this.view = view;
    this.saveView = saveView;
    this.panes = [];
    this.width = 0;
    this.height = 0;
    this.drag = undefined;
    this.resizeObserver = new ResizeObserver(() => this.render());
  }

  add(pane, image, width, height) {
    const viewport = pane.querySelector('.viewport');
    const zoom = pane.querySelector('.zoom');
    const entry = {
      viewport, image, zoom, width, height, actualSizeLabel: zoom.title,
      crosshair: pane.querySelector('.crosshair'),
      position: pane.querySelector('.pixel-position'),
      value: pane.querySelector('.pixel-value'),
      swatch: pane.querySelector('.pixel-swatch')
    };
    this.width = Math.max(this.width, width);
    this.height = Math.max(this.height, height);
    this.panes.push(entry);

    pane.querySelector('.dimensions').textContent = `${width} × ${height}`;
    image.style.width = `${width}px`;
    image.style.height = `${height}px`;
    if (entry.crosshair) viewport.tabIndex = -1;
    viewport.classList.add('can-pan');
    viewport.addEventListener('wheel', event => this.zoomAtPointer(event, viewport), { passive: false });
    viewport.addEventListener('pointerdown', event => this.startDrag(event, viewport));
    viewport.addEventListener('pointerenter', event => this.trackPointer(event, entry));
    viewport.addEventListener('pointermove', event => {
      this.trackPointer(event, entry);
      this.moveDrag(event);
    });
    viewport.addEventListener('pointerleave', () => {
      if (!this.pointerPaused && this.pointer?.entry === entry) {
        this.pointer = undefined;
        this.flushPointer();
      }
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      viewport.addEventListener(type, event => this.endDrag(event));
    }
    zoom.addEventListener('click', () => this.setView(this.view ? null : this.centeredView(1)));
    this.resizeObserver.observe(viewport);

    zoom.hidden = false;
    image.hidden = false;
    this.render();
  }

  fitScale() {
    let scale = 1;
    for (const { viewport } of this.panes) {
      const { clientWidth, clientHeight } = viewport;
      if (clientWidth === 0 || clientHeight === 0) continue;
      scale = Math.min(
        scale,
        Math.max(1, clientWidth - 2 * fitMargin) / this.width,
        Math.max(1, clientHeight - 2 * fitMargin) / this.height
      );
    }
    return scale;
  }

  centeredView(scale) {
    return { scale, centerX: this.width / 2, centerY: this.height / 2 };
  }

  currentView() {
    return this.view ?? this.centeredView(this.fitScale());
  }

  setView(view) {
    this.view = view;
    this.saveView(view);
    this.render();
  }

  render() {
    const view = this.currentView();
    const { scale, centerX, centerY } = view;
    const adjusted = Boolean(this.view);
    for (const { viewport, image, zoom, actualSizeLabel } of this.panes) {
      const x = viewport.clientWidth / 2 - centerX * scale;
      const y = viewport.clientHeight / 2 - centerY * scale;
      image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      viewport.classList.toggle('pixelated', scale >= 2);
      const label = adjusted ? zoom.dataset.fit : '100%';
      if (zoom.textContent !== label) {
        zoom.setAttribute('aria-pressed', String(adjusted));
        zoom.textContent = label;
        zoom.title = adjusted ? zoom.dataset.fit : actualSizeLabel;
      }
    }
    this.flushPointer(view);
  }

  trackPointer(event, entry) {
    if (!entry.crosshair || this.pointerPaused) return;
    this.pointer = { entry, clientX: event.clientX, clientY: event.clientY };
    if (this.pointerFrame === undefined) {
      this.pointerFrame = requestAnimationFrame(() => {
        this.pointerFrame = undefined;
        this.updatePixels(this.currentView());
      });
    }
  }

  pausePointer(event) {
    const entry = this.panes.find(({ viewport }) => viewport.contains(event.target));
    if (entry && event.button === 2) this.trackPointer(event, entry);
    this.pointerPaused = true;
    this.flushPointer();
  }

  resumePointer() {
    if (!this.pointerPaused) return;
    this.pointerPaused = false;
    this.pointer = undefined;
    this.flushPointer();
  }

  flushPointer(view = this.currentView()) {
    if (this.pointerFrame !== undefined) {
      cancelAnimationFrame(this.pointerFrame);
      this.pointerFrame = undefined;
    }
    this.updatePixels(view);
  }

  pointAtPointer({ scale, centerX, centerY }) {
    if (!this.pointer) return undefined;
    const { entry, clientX, clientY } = this.pointer;
    const { viewport } = entry;
    const { width, height } = this.layered ? this : entry;
    const bounds = viewport.getBoundingClientRect();
    const x = clientX - bounds.left;
    const y = clientY - bounds.top;
    if (x < 0 || y < 0 || x >= viewport.clientWidth || y >= viewport.clientHeight) return undefined;

    const imageX = centerX + (x - viewport.clientWidth / 2) / scale;
    const imageY = centerY + (y - viewport.clientHeight / 2) / scale;
    if (imageX < 0 || imageY < 0 || imageX >= width || imageY >= height) return undefined;
    return { x: imageX, y: imageY };
  }

  updatePixels(view) {
    const point = this.pointAtPointer(view);
    for (const entry of this.panes) {
      if (!entry.crosshair) continue;
      const inside = point && (this.layered || (point.x < entry.width && point.y < entry.height));
      const showMarker = inside && !entry.image.hidden;
      entry.crosshair.hidden = !showMarker;
      entry.viewport.classList.toggle('cursor-tracked', Boolean(showMarker && entry === this.pointer.entry));
      if (showMarker) {
        const x = entry.viewport.clientWidth / 2 + (point.x - view.centerX) * view.scale;
        const y = entry.viewport.clientHeight / 2 + (point.y - view.centerY) * view.scale;
        entry.crosshair.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      }
    }

    // Round only the coordinates used by the readouts.
    const pixel = point && { x: Math.floor(point.x), y: Math.floor(point.y) };
    for (const entry of this.panes) {
      if (!entry.position || (entry.pixelX === pixel?.x && entry.pixelY === pixel?.y)) continue;
      entry.pixelX = pixel?.x;
      entry.pixelY = pixel?.y;
      const inside = pixel && pixel.x < entry.width && pixel.y < entry.height;
      const color = inside ? this.readPixel(entry.image, pixel) : undefined;
      entry.position.textContent = pixel ? `X ${pixel.x} · Y ${pixel.y}` : 'X — · Y —';
      entry.value.textContent = color ? color.join(', ') : '—';
      entry.swatch.hidden = !color;
      if (color) {
        const [r, g, b, alpha] = color;
        entry.swatch.style.setProperty('--sample-color', `rgba(${r}, ${g}, ${b}, ${alpha / 255})`);
      }
    }
    this.updateMagnifiers?.(point, view);
  }

  readPixel(image, { x, y }) {
    if (!this.sampler) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      this.sampler = canvas.getContext('2d', { willReadFrequently: true });
    }
    try {
      this.sampler.clearRect(0, 0, 1, 1);
      this.sampler.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
      return this.sampler.getImageData(0, 0, 1, 1).data;
    } catch {
      // Reset the canvas origin before sampling the other image.
      if (this.sampler) this.sampler.canvas.width = 1;
      return undefined;
    }
  }

  zoomAtPointer(event, viewport) {
    if (!event.deltaY) return;
    event.preventDefault();
    const view = this.currentView();
    const wheelUnit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    const minScale = Math.min(0.05, this.fitScale(), view.scale);
    const scale = Math.max(minScale, Math.min(maxScale, view.scale * Math.exp(-event.deltaY * wheelUnit * 0.0025)));
    if (scale === view.scale) return;

    const bounds = viewport.getBoundingClientRect();
    const anchorX = event.clientX - bounds.left - viewport.clientWidth / 2;
    const anchorY = event.clientY - bounds.top - viewport.clientHeight / 2;
    const inverseScaleChange = 1 / view.scale - 1 / scale;
    this.setView({
      scale,
      centerX: view.centerX + anchorX * inverseScaleChange,
      centerY: view.centerY + anchorY * inverseScaleChange
    });
  }

  startDrag(event, viewport) {
    if (event.button !== 0 || this.drag) return;
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    viewport.setPointerCapture(event.pointerId);
    this.drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  }

  moveDrag(event) {
    const drag = this.drag;
    if (drag?.pointerId !== event.pointerId) return;
    if (!(event.buttons & 1)) {
      this.endDrag(event);
      return;
    }

    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (dx === 0 && dy === 0) return;

    const { scale, centerX, centerY } = this.currentView();
    this.setView({ scale, centerX: centerX - dx / scale, centerY: centerY - dy / scale });
  }

  endDrag(event) {
    if (this.drag?.pointerId !== event.pointerId) return;
    this.drag = undefined;
  }
}
