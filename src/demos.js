'use strict';

const { randomBytes } = require('node:crypto');
const vscode = require('vscode');
const { escapeHtml } = require('./preview');

const t = vscode.l10n.t;

function demoPage(webview, images, title) {
  const nonce = randomBytes(16).toString('hex');
  const demos = [
    { file: 'image-comparison.gif', title: t('Pixel differences and synchronized zoom') },
    { file: 'open-comparison.gif', title: t('Open a comparison from Git or Explorer') },
    { file: 'sidebar-copy.gif', title: t('Sidebar and file information copy') }
  ];
  const items = demos.map(demo => {
    const image = webview.asWebviewUri(vscode.Uri.joinPath(images, demo.file)).toString();
    const heading = escapeHtml(demo.title);
    return `<figure>
      <figcaption>${heading}</figcaption>
      <img src="${escapeHtml(image)}" alt="${heading}">
    </figure>`;
  }).join('\n');

  return `<!doctype html>
<html lang="${escapeHtml(vscode.env.language)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; style-src 'nonce-${nonce}';">
  <title>${escapeHtml(title)}</title>
  <style nonce="${nonce}">
    body { margin: 0; color: var(--vscode-editor-foreground); font: var(--vscode-font-size) var(--vscode-font-family); }
    main { box-sizing: border-box; max-width: 1008px; margin: auto; padding: 24px; }
    h1 { margin: 0 0 24px; font-size: 1.55em; font-weight: 600; }
    figure { margin: 0 0 24px; }
    figcaption { margin-bottom: 8px; font-weight: 600; }
    img { display: block; width: 100%; height: auto; border: 1px solid var(--vscode-panel-border); border-radius: 4px; }
  </style>
</head>
<body>
  <main><h1>${escapeHtml(title)}</h1>${items}</main>
</body>
</html>`;
}

function registerDemos(context) {
  let panel;
  const images = vscode.Uri.joinPath(context.extensionUri, 'docs', 'images');

  context.subscriptions.push(
    { dispose() { panel?.dispose(); } },
    vscode.commands.registerCommand('gitImageDiff.showDemos', () => {
      if (panel) {
        panel.reveal();
        return;
      }

      const title = t('Git Image Diff Demos');
      panel = vscode.window.createWebviewPanel('gitImageDiff.demos', title, vscode.ViewColumn.Active, {
        localResourceRoots: [images]
      });
      panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'icon.png');
      panel.webview.html = demoPage(panel.webview, images, title);
      panel.onDidDispose(() => { panel = undefined; });
    })
  );
}

module.exports = { registerDemos };
