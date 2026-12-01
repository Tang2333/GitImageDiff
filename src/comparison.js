'use strict';

const vscode = require('vscode');

const comparisonType = 'gitImageDiff.comparisonInput';
const comparisonScheme = 'git-image-diff';

function comparisonSources(uri) {
  if (uri.scheme !== comparisonScheme) return { sources: [uri] };

  const { original, modified, title } = JSON.parse(uri.query);
  return { sources: [vscode.Uri.parse(original), vscode.Uri.parse(modified)], title };
}

function registerComparisonInput(context, viewType) {
  // Stable custom editors resolve the two diff sides independently. A notebook
  // diff exposes both source URIs together through the stable tab API.
  const serializer = vscode.workspace.registerNotebookSerializer(comparisonType, {
    deserializeNotebook: () => new vscode.NotebookData([]),
    serializeNotebook: () => { throw new Error('Image comparisons are read-only'); }
  });
  const opening = new WeakSet();
  const openComparison = async tab => {
    const input = tab.input;
    if (!tab.isActive || !(input instanceof vscode.TabInputNotebookDiff) ||
        input.notebookType !== comparisonType || opening.has(tab)) return;

    opening.add(tab);
    const uri = vscode.Uri.from({
      scheme: comparisonScheme,
      path: input.modified.path,
      query: JSON.stringify({
        original: input.original.toString(),
        modified: input.modified.toString(),
        title: tab.label
      })
    });
    try {
      await vscode.commands.executeCommand('vscode.openWith', uri, viewType, {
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
      for (const tab of [...opened, ...changed]) void openComparison(tab);
    })
  );
  for (const group of vscode.window.tabGroups.all) {
    if (group.activeTab) void openComparison(group.activeTab);
  }
}

module.exports = { comparisonSources, registerComparisonInput };
