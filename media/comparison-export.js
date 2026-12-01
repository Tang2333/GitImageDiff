'use strict';

function copyRenderedStyle(element, style) {
  for (let index = 0; index < style.length; index++) {
    const property = style.item(index);
    element.style.setProperty(property, style.getPropertyValue(property));
  }
}

function snapshotElement(source) {
  const style = getComputedStyle(source);
  if (style.display === 'none') return undefined;

  // An HTML canvas clone has no bitmap. Embed the current difference pixels.
  const snapshot = source instanceof HTMLCanvasElement ? new Image() : source.cloneNode(false);
  copyRenderedStyle(snapshot, style);
  if (source instanceof HTMLCanvasElement) {
    snapshot.src = source.toDataURL('image/png');
  } else if (source instanceof HTMLInputElement) {
    snapshot.setAttribute('value', source.value);
  }

  for (const child of source.childNodes) {
    const copy = child instanceof HTMLElement ? snapshotElement(child) : child.cloneNode();
    if (copy) snapshot.appendChild(copy);
  }
  if (source.classList.contains('crosshair')) {
    for (const pseudo of ['::before', '::after']) {
      const line = document.createElement('span');
      copyRenderedStyle(line, getComputedStyle(source, pseudo));
      snapshot.appendChild(line);
    }
  }
  return snapshot;
}

async function captureComparisonPng(comparison) {
  const { width, height } = comparison.getBoundingClientRect();
  if (width <= 0 || height <= 0) throw new Error('Empty comparison');

  const snapshot = snapshotElement(comparison);
  snapshot.style.backgroundColor = getComputedStyle(document.body).backgroundColor;
  snapshot.style.colorScheme = getComputedStyle(document.documentElement).colorScheme;
  const content = new XMLSerializer().serializeToString(snapshot);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <foreignObject width="100%" height="100%">${content}</foreignObject>
  </svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();

  const output = document.createElement('canvas');
  const scale = window.devicePixelRatio || 1;
  output.width = Math.max(1, Math.round(width * scale));
  output.height = Math.max(1, Math.round(height * scale));
  output.getContext('2d').drawImage(image, 0, 0, output.width, output.height);
  const blob = await new Promise((resolve, reject) => {
    output.toBlob(result => result ? resolve(result) : reject(new Error('Could not encode PNG')), 'image/png');
  });
  return blob.arrayBuffer();
}
