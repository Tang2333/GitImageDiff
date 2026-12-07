'use strict';

const path = require('node:path');
const vscode = require('vscode');

const t = vscode.l10n.t;
const comparisonModes = new Map([
  ['columns', 'Three columns'],
  ['split', 'Swipe split'],
  ['overlay', 'Opacity overlay'],
  ['blink', 'Blink comparison'],
  ['magnifier', 'Linked magnifiers']
]);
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

function renderPixelStatus() {
  return `<footer class="pane-status pixel-status" aria-label="${escapeHtml(t('Pixel position and color'))}">
    <span class="pixel-position">X — · Y —</span>
    <span class="pixel-color">
      <span class="pixel-swatch" aria-hidden="true" hidden></span>
      <span>RGBA <span class="pixel-value">—</span></span>
    </span>
  </footer>`;
}

function renderImage({ position, label, ref, filename, mime, state }, index) {
  const isImage = state.bytes && mime;
  const heading = position && ref !== '~' ? t('{0} ({1})', position, label) : position ?? label;
  const content = isImage
    ? `<div class="viewport">
        <img class="image" src="data:${mime};base64,${state.bytes.toString('base64')}" alt="${escapeHtml(filename)}" draggable="false" hidden>
        ${position ? '<span class="crosshair" aria-hidden="true" hidden></span>' : ''}
        <p class="empty decode-error" role="status" hidden>${escapeHtml(t('VS Code could not decode this image.'))}</p>
      </div>`
    : `<div class="empty">
        <p role="status">${escapeHtml(state.message)}</p>
        ${state.download ? `<button data-download-index="${index}" type="button">${escapeHtml(t('Download Git LFS image'))}</button>` : ''}
      </div>`;
  return `<section class="pane"${position ? ` data-source-index="${index}"` : ''}>
    <header aria-label="${escapeHtml(position ? heading : t('Image version'))}"${position ? ' tabindex="0" aria-haspopup="menu"' : ''}>
      <span class="version" title="${escapeHtml(heading)}">${escapeHtml(heading)}</span>
      ${isImage ? `<span class="dimensions"></span>${zoomButton()}` : ''}
    </header>
    ${content}
    ${position ? renderPixelStatus() : ''}
  </section>`;
}

function renderDifference(tolerance) {
  const initialTolerance = isComparisonTolerance(tolerance) ? tolerance : 18;
  const toleranceRange = `min="0" max="255" step="1" value="${initialTolerance}" disabled`;
  return `<section class="pane" id="difference">
    <header>
      <span class="version">${escapeHtml(t('Difference'))}</span>
      <span class="dimensions"></span>
      ${zoomButton()}
    </header>
    <div class="viewport">
      <canvas id="diff-image" class="image" aria-label="${escapeHtml(t('Pixel difference image'))}" hidden></canvas>
      <span class="crosshair" aria-hidden="true" hidden></span>
      <p class="empty" id="diff-status" role="status"
         data-too-large="${escapeHtml(t('The images are too large to generate a difference image.'))}"
         data-error="${escapeHtml(t('Could not generate the difference image.'))}">
        ${escapeHtml(t('The difference appears when both images are available.'))}
      </p>
    </div>
    <footer class="pane-status tolerance-status">
      <div class="tolerance-controls">
        <div class="tolerance-value-row">
          <label for="tolerance">${escapeHtml(t('Tolerance'))}</label>
          <input type="number" id="tolerance-value" inputmode="numeric"
            aria-label="${escapeHtml(t('Tolerance value'))}" ${toleranceRange}>
        </div>
        <input type="range" id="tolerance" ${toleranceRange}>
      </div>
    </footer>
  </section>`;
}

function renderComparisonMenu() {
  return `<div class="comparison-menu" role="menu" aria-label="${escapeHtml(t('Comparison actions'))}" hidden>
    <div data-file-actions role="group" aria-label="${escapeHtml(t('Image file information'))}">
      <button type="button" role="menuitem" data-file-info="filename">${escapeHtml(t('Copy File Name'))}</button>
      <button type="button" role="menuitem" data-file-info="absolutePath">${escapeHtml(t('Copy Full Path'))}</button>
      <button type="button" role="menuitem" data-file-info="relativePath">${escapeHtml(t('Copy Relative Path'))}</button>
    </div>
    <div data-file-actions-separator class="menu-separator" role="separator" hidden></div>
    <div data-comparison-actions>
      <div role="group" aria-label="${escapeHtml(t('Display mode'))}">
      ${Array.from(comparisonModes, ([id, label]) => `<button type="button" role="menuitemradio"
        data-mode="${id}" aria-checked="false"><span>${escapeHtml(t(label))}</span></button>`).join('')}
      </div>
      <div class="menu-separator" role="separator"></div>
      <button type="button" role="menuitem" data-action="save" aria-keyshortcuts="Meta+S">
        <span>${escapeHtml(t('Save'))}</span><kbd aria-hidden="true">⌘S</kbd>
      </button>
      <button type="button" role="menuitem" data-action="copy" aria-keyshortcuts="Meta+C">
        <span>${escapeHtml(t('Copy'))}</span><kbd aria-hidden="true">⌘C</kbd>
      </button>
    </div>
  </div>`;
}

function renderComparisonControls() {
  return `<div class="split-guide" hidden>
    <button class="split-handle" type="button" role="slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"
      aria-label="${escapeHtml(t('Split position'))}" title="${escapeHtml(t('Drag to reveal each image'))}"><span aria-hidden="true">↔</span></button>
  </div>
  <footer class="comparison-controls" hidden>
    <label class="opacity-controls" hidden>
      <span>${escapeHtml(t('Upper image opacity'))}</span>
      <input type="range" min="0" max="100" step="1" value="50">
      <output>50%</output>
    </label>
    <button class="blink-toggle" type="button" data-pause="${escapeHtml(t('Pause blinking'))}"
      data-play="${escapeHtml(t('Play blinking'))}" hidden>${escapeHtml(t('Pause blinking'))}</button>
  </footer>`;
}

function isComparisonMode(mode) {
  return comparisonModes.has(mode);
}

function isComparisonTolerance(tolerance) {
  return Number.isInteger(tolerance) && tolerance >= 0 && tolerance <= 255;
}

function renderPreview(webview, media, sources, mode, tolerance) {
  const asset = name => escapeHtml(webview.asWebviewUri(vscode.Uri.joinPath(media, name)).toString());
  const compare = sources.length === 2;
  const initialMode = isComparisonMode(mode) ? mode : 'columns';
  return `<!doctype html>
<html lang="${escapeHtml(vscode.env.language)}">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src ${webview.cspSource}; script-src ${webview.cspSource};">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="stylesheet" href="${asset('preview.css')}">
  ${compare ? `<script defer src="${asset('pixel-diff.js')}"></script>` : ''}
  ${compare ? `<script defer src="${asset('comparison-layout.js')}"></script>` : ''}
  ${compare ? `<script defer src="${asset('comparison-export.js')}"></script>` : ''}
  ${compare ? `<script defer src="${asset('comparison-menu.js')}"></script>` : ''}
  <script defer src="${asset('image-view.js')}"></script>
  <script defer src="${asset('preview.js')}"></script>
</head>
<body>
  <main ${compare ? `class="comparison" data-initial-mode="${initialMode}"` : 'class="single"'}>
    ${sources.map(renderImage).join('')}
    ${compare ? renderDifference(tolerance) + renderComparisonControls() : ''}
  </main>
  ${compare ? renderComparisonMenu() : ''}
</body>
</html>`;
}

module.exports = { escapeHtml, renderPreview, imageMimeType, isComparisonMode, isComparisonTolerance };
