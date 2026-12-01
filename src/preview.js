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

function renderPreview(webview, media, label, filename, state) {
  const asset = name => escapeHtml(webview.asWebviewUri(vscode.Uri.joinPath(media, name)).toString());
  const isImage = Boolean(state.bytes && state.mime);
  const content = isImage
    ? `<main class="canvas" id="canvas">
        <img id="image" src="data:${state.mime};base64,${state.bytes.toString('base64')}" alt="${escapeHtml(filename)}">
        <p class="empty" id="decode-error" role="status" hidden>${escapeHtml(t('VS Code could not decode this image.'))}</p>
      </main>`
    : `<main class="empty">
        <p role="status">${escapeHtml(state.message)}</p>
        ${state.download ? `<button id="download" type="button">${escapeHtml(t('Download Git LFS image'))}</button>` : ''}
      </main>`;

  return `<!doctype html>
<html lang="${escapeHtml(vscode.env.language)}">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src ${webview.cspSource}; script-src ${webview.cspSource};">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="stylesheet" href="${asset('preview.css')}">
  <script defer src="${asset('preview.js')}"></script>
</head>
<body>
  <header aria-label="${escapeHtml(t('Image version'))}">
    <span class="version" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
    ${isImage ? `<span class="dimensions" id="dimensions"></span>
      <button id="zoom" type="button" aria-pressed="false"
        data-fit="${escapeHtml(t('Fit to view'))}" title="${escapeHtml(t('Show actual size'))}">100%</button>` : ''}
  </header>
  ${content}
</body>
</html>`;
}

module.exports = { renderPreview, imageMimeType };
