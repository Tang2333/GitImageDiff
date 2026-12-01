'use strict';

const download = document.getElementById('download');
if (download) {
  const vscode = acquireVsCodeApi();
  download.addEventListener('click', () => vscode.postMessage({ type: 'download' }));
}

const image = document.getElementById('image');
if (image) {
  const canvas = document.getElementById('canvas');
  const zoom = document.getElementById('zoom');
  const dimensions = document.getElementById('dimensions');
  const decodeError = document.getElementById('decode-error');
  const actualSizeLabel = zoom.title;

  function updateDimensions() {
    const decoded = image.naturalWidth > 0;
    image.hidden = !decoded;
    zoom.hidden = !decoded;
    decodeError.hidden = decoded;
    dimensions.textContent = decoded ? `${image.naturalWidth} × ${image.naturalHeight}` : '';
  }

  image.addEventListener('load', updateDimensions);
  image.addEventListener('error', updateDimensions);
  if (image.complete) updateDimensions();

  zoom.addEventListener('click', () => {
    const actualSize = canvas.classList.toggle('actual-size');
    zoom.setAttribute('aria-pressed', String(actualSize));
    zoom.textContent = actualSize ? zoom.dataset.fit : '100%';
    zoom.title = actualSize ? zoom.dataset.fit : actualSizeLabel;
  });
}
