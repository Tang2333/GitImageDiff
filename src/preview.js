'use strict';

const path = require('node:path');
const vscode = require('vscode');

const t = vscode.l10n.t;
const mimeTypes = new Map(Object.entries({
  '.png': 'image/png',
  '.apng': 'image/apng',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jpe': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml'
}));

function imageMimeType(filename) {
  return mimeTypes.get(path.extname(filename).toLowerCase());
}

function escapeHtml(text) {
  const chars = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return text.replace(/[&<>"']/g, char => chars[char]);
}

function zoomButton() {
  return `<button class="zoom" type="button" aria-pressed="false" hidden
    data-fit="${escapeHtml(t('Fit to view'))}" title="${escapeHtml(t('Show actual size'))}">100%</button>`;
}

function renderImage({ position, label, ref, filename, mime, state }, index) {
  const isImage = state.bytes && mime;
  const heading = position && ref !== '~' ? t('{0} ({1})', position, label) : position ?? label;
  const content = isImage
    ? `<div class="viewport">
        <img class="image" src="data:${mime};base64,${state.bytes.toString('base64')}" alt="${escapeHtml(filename)}" draggable="false" hidden>
        <p class="empty decode-error" role="status" hidden>${escapeHtml(t('VS Code could not decode this image.'))}</p>
      </div>`
    : `<div class="empty">
        <p role="status">${escapeHtml(state.message)}</p>
        ${state.download ? `<button data-download-index="${index}" type="button">${escapeHtml(t('Download Git LFS image'))}</button>` : ''}
      </div>`;
  return `<section class="pane">
    <header aria-label="${escapeHtml(t('Image version'))}">
      <span class="version" title="${escapeHtml(heading)}">${escapeHtml(heading)}</span>
      ${isImage ? `<span class="dimensions"></span>${zoomButton()}` : ''}
    </header>
    ${content}
  </section>`;
}

function renderDifference() {
  return `<section class="pane" id="difference">
    <header>
      <span class="version">${escapeHtml(t('Difference'))}</span>
      <span class="dimensions"></span>
      ${zoomButton()}
    </header>
    <div class="viewport">
      <canvas id="diff-image" class="image" aria-label="${escapeHtml(t('Pixel difference image'))}" hidden></canvas>
      <p class="empty" id="diff-status" role="status"
         data-identical="${escapeHtml(t('No pixel differences.'))}"
         data-too-large="${escapeHtml(t('The images are too large to generate a difference image.'))}"
         data-error="${escapeHtml(t('Could not generate the difference image.'))}">
        ${escapeHtml(t('The difference appears when both images are available.'))}
      </p>
    </div>
  </section>`;
}

function renderPreview(webview, media, sources) {
  const asset = name => escapeHtml(webview.asWebviewUri(vscode.Uri.joinPath(media, name)).toString());
  const compare = sources.length === 2;
  return `<!doctype html>
<html lang="${escapeHtml(vscode.env.language)}">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src ${webview.cspSource}; script-src ${webview.cspSource};">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="stylesheet" href="${asset('preview.css')}">
  ${compare ? `<script defer src="${asset('pixel-diff.js')}"></script>` : ''}
  <script defer src="${asset('image-view.js')}"></script>
  <script defer src="${asset('preview.js')}"></script>
</head>
<body>
  <main class="${compare ? 'comparison' : 'single'}">
    ${sources.map(renderImage).join('')}
    ${compare ? renderDifference() : ''}
  </main>
</body>
</html>`;
}

module.exports = { renderPreview, imageMimeType };
