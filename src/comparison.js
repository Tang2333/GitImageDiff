'use strict';

const vscode = require('vscode');
const { basename } = require('node:path').posix;
const { imageMimeType } = require('./preview');

const comparisonType = 'gitImageDiff.comparisonInput';
const comparisonScheme = 'git-image-diff';
const imageSourceSchemes = new Set(['file', 'git', 'vscode-remote']);
const t = vscode.l10n.t;

function isImageComparison(uri) {
  return uri.scheme === comparisonScheme;
}

function comparisonSources(uri) {
  if (!isImageComparison(uri)) return { sources: [uri] };

  const { original, modified, title, labels } = JSON.parse(uri.query);
  const sources = [vscode.Uri.parse(original), vscode.Uri.parse(modified)];
  const compareFiles = Array.isArray(labels) || sources.every(({ scheme }) => scheme === 'file' || scheme === 'vscode-remote');
  return { sources, title, labels: compareFiles ? sources.map(source => vscode.workspace.asRelativePath(source)) : undefined };
}

function resourceDetails(uri) {
  if (uri.scheme === 'git') {
    const { path: gitPath, ref } = JSON.parse(uri.query);
    if (typeof gitPath !== 'string' || typeof ref !== 'string') throw new Error('Invalid Git resource');

    const label = ref === '' || ref === 'index' ? t('Index') :
      ref === '~' ? t('Before working tree changes') :
      /^[a-f0-9]{40,64}$/.test(ref) ? ref.slice(0, 8) : ref;
    return { file: vscode.Uri.file(gitPath), label, ref };
  }
  return { file: uri, label: uri.scheme === 'file' ? t('Working tree') : t('Image') };
}

const fileInfoFormats = new Map([
  ['filename', file => basename(file.path)],
  ['absolutePath', file => file.fsPath],
  ['relativePath', file => vscode.workspace.asRelativePath(file)]
]);

async function copyImageFileInfo(files, kind) {
  const format = fileInfoFormats.get(kind);
  if (!format || !files.length) return;

  const unique = new Map(files.map(file => [file.toString(), file]));
  try {
    await vscode.env.clipboard.writeText([...unique.values()].map(format).join('\n'));
  } catch {
    void vscode.window.showErrorMessage(t('Could not copy image file information.'));
  }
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
  // VS Code 1.120 added workbench.diffEditorAssociations.
  const [major, minor] = vscode.version.split('.').map(Number);
  const legacyAssociations = major === 1 && minor < 120;
  const opening = new WeakSet();
  const openTabComparison = async tab => {
    const input = tab.input;
    if (!tab.isActive || opening.has(tab)) return;

    const notebook = (input instanceof vscode.TabInputNotebook || input instanceof vscode.TabInputNotebookDiff) &&
      input.notebookType === comparisonType;
    // Older hosts use a text diff when a Git revision and a working-tree file resolve to different editors.
    const legacyDiff = legacyAssociations && input instanceof vscode.TabInputTextDiff &&
      [input.original, input.modified].every(uri => imageSourceSchemes.has(uri.scheme) && imageMimeType(uri.path));
    if (!notebook && !legacyDiff) return;

    opening.add(tab);
    try {
      const options = {
        viewColumn: tab.group.viewColumn,
        preview: tab.isPreview,
        preserveFocus: !tab.group.isActive
      };
      if (input instanceof vscode.TabInputNotebook) {
        await vscode.commands.executeCommand('vscode.openWith', input.uri, viewType, options);
      } else {
        await openComparison(viewType, { original: input.original, modified: input.modified, title: tab.label }, options);
      }
      // The original tab can disappear while TRAE replaces the preview tab.
      // A cleanup failure must not be reported as a failed image comparison.
      try {
        if (vscode.window.tabGroups.all.some(group => group.tabs.includes(tab))) {
          await vscode.window.tabGroups.close(tab, true);
        }
      } catch (error) {
        console.warn('Git Image Diff could not close the original comparison tab.', error);
      }
    } catch (error) {
      console.error('Git Image Diff could not open the comparison.', error);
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

module.exports = {
  comparisonSources, resourceDetails, copyImageFileInfo, isImageComparison, registerComparisonInput, registerExplorerComparison
};
