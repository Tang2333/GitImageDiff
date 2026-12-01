'use strict';

const vscode = require('vscode');
const { basename } = require('node:path').posix;
const { imageMimeType } = require('./preview');

const comparisonType = 'gitImageDiff.comparisonInput';
const comparisonScheme = 'git-image-diff';

function comparisonSources(uri) {
  if (uri.scheme !== comparisonScheme) return { sources: [uri] };

  const { original, modified, title, labels } = JSON.parse(uri.query);
  const sources = [vscode.Uri.parse(original), vscode.Uri.parse(modified)];
  const compareFiles = Array.isArray(labels) || sources.every(({ scheme }) => scheme === 'file' || scheme === 'vscode-remote');
  return { sources, title, labels: compareFiles ? sources.map(source => vscode.workspace.asRelativePath(source)) : undefined };
}

function openComparison(viewType, { original, modified, title, labels }, options) {
  const uri = vscode.Uri.from({
    scheme: comparisonScheme,
    path: modified.path,
    query: JSON.stringify({ original: original.toString(), modified: modified.toString(), title, labels })
  });
  return vscode.commands.executeCommand('vscode.openWith', uri, viewType, options);
}

function registerExplorerComparison(context, viewType) {
  context.subscriptions.push(vscode.commands.registerCommand('gitImageDiff.compareSelectedImages', async (_resource, selected) => {
    try {
      // The Explorer's menu context describes the clicked item. Validate both selected resources.
      if (!Array.isArray(selected) || selected.length !== 2 ||
          !selected.every(uri => uri instanceof vscode.Uri && imageMimeType(uri.path)) ||
          (await Promise.all(selected.map(uri => vscode.workspace.fs.stat(uri))))
            .some(({ type }) => !(type & vscode.FileType.File))) {
        void vscode.window.showWarningMessage(vscode.l10n.t('Select two supported image files to compare.'));
        return;
      }

      const [original, modified] = selected;
      const names = selected.map(uri => basename(uri.path));
      const labels = names[0] === names[1] ? selected.map(uri => vscode.workspace.asRelativePath(uri)) : names;
      await openComparison(viewType, { original, modified, labels, title: labels.join(' ↔ ') }, { preview: false });
    } catch {
      void vscode.window.showErrorMessage(vscode.l10n.t('Could not open this image comparison.'));
    }
  }));
}

function registerComparisonInput(context, viewType) {
  // Stable custom editors resolve the two diff sides independently. A notebook
  // diff exposes both source URIs together through the stable tab API.
  const serializer = vscode.workspace.registerNotebookSerializer(comparisonType, {
    deserializeNotebook: () => new vscode.NotebookData([]),
    serializeNotebook: () => { throw new Error('Image comparisons are read-only'); }
  });
  const opening = new WeakSet();
  const openTabComparison = async tab => {
    const input = tab.input;
    if (!tab.isActive || !(input instanceof vscode.TabInputNotebookDiff) ||
        input.notebookType !== comparisonType || opening.has(tab)) return;

    opening.add(tab);
    try {
      await openComparison(viewType, {
        original: input.original,
        modified: input.modified,
        title: tab.label
      }, {
        viewColumn: tab.group.viewColumn,
        preview: tab.isPreview,
        preserveFocus: !tab.group.isActive
      });
      if (tab.group.tabs.includes(tab)) await vscode.window.tabGroups.close(tab, true);
    } catch {
      void vscode.window.showErrorMessage(vscode.l10n.t('Could not open this image comparison.'));
    } finally {
      opening.delete(tab);
    }
  };

  context.subscriptions.push(
    serializer,
    vscode.window.tabGroups.onDidChangeTabs(({ opened, changed }) => {
      for (const tab of [...opened, ...changed]) void openTabComparison(tab);
    })
  );
  for (const group of vscode.window.tabGroups.all) {
    if (group.activeTab) void openTabComparison(group.activeTab);
  }
}

module.exports = { comparisonSources, registerComparisonInput, registerExplorerComparison };
