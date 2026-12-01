'use strict';

const fitMargin = 16;
const maxScale = 32;

class SynchronizedImageView {
  constructor(vscode) {
    this.vscode = vscode;
    this.view = vscode.getState();
    this.panes = [];
    this.width = 0;
    this.height = 0;
    this.drag = undefined;
    this.resizeObserver = new ResizeObserver(() => this.render());
  }

  add(pane, image, width, height) {
    const viewport = pane.querySelector('.viewport');
    const zoom = pane.querySelector('.zoom');
    this.width = Math.max(this.width, width);
    this.height = Math.max(this.height, height);
    this.panes.push({ viewport, image, zoom, actualSizeLabel: zoom.title });

    pane.querySelector('.dimensions').textContent = `${width} × ${height}`;
    image.style.width = `${width}px`;
    image.style.height = `${height}px`;
    viewport.classList.add('can-pan');
    viewport.addEventListener('wheel', event => this.zoomAtPointer(event, viewport), { passive: false });
    viewport.addEventListener('pointerdown', event => this.startDrag(event, viewport));
    viewport.addEventListener('pointermove', event => this.moveDrag(event));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      viewport.addEventListener(type, event => this.endDrag(event));
    }
    zoom.addEventListener('click', () => this.setView(this.view ? null : this.centeredView(1)));
    this.resizeObserver.observe(viewport);

    this.render();
    zoom.hidden = false;
    image.hidden = false;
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
    this.vscode.setState(view);
    this.render();
  }

  render() {
    const { scale, centerX, centerY } = this.currentView();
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
    viewport.setPointerCapture(event.pointerId);
    this.drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    document.body.classList.add('panning');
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
    document.body.classList.remove('panning');
  }
}
