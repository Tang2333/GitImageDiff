'use strict';

const vscode = require('vscode');
const { comparisonSources, resourceDetails, copyImageFileInfo, isImageComparison } = require('./comparison');

const viewId = 'gitImageDiff.openComparisons';
const t = vscode.l10n.t;

function registerOpenComparisons(context, editorType) {
  const { tabGroups } = vscode.window;
  const changes = new vscode.EventEmitter();
  let sections = [];
  let items = new Map();
  let showGroups = false;
  let hasComparisons = false;

  function tabKey(tab) {
    const input = tab?.input;
    if (input instanceof vscode.TabInputCustom && input.viewType === editorType && isImageComparison(input.uri)) {
      // Some hosts rebuild the Tab objects on every tab-model update.
      return `tab:${tab.group.viewColumn}:${input.uri}`;
    }
  }

  function refresh() {
    items = new Map();
    sections = tabGroups.all.map(group => {
      const section = { column: group.viewColumn, items: [] };
      for (const tab of group.tabs) {
        const key = tabKey(tab);
        if (!key) continue;
        const item = { key, tab, section };
        section.items.push(item);
        items.set(key, item);
      }
      return section;
    }).filter(section => section.items.length).sort((a, b) => a.column - b.column);
    showGroups = sections.length > 1;
    if (hasComparisons !== (items.size > 0)) {
      hasComparisons = items.size > 0;
      void vscode.commands.executeCommand('setContext', 'gitImageDiff.hasOpenComparisons', hasComparisons);
    }
    changes.fire();
    revealActive();
  }

  function revealActive() {
    const item = items.get(tabKey(tabGroups.activeTabGroup.activeTab));
    if (view.visible && item) {
      void view.reveal(item, { select: true, focus: false }).then(undefined, () => {});
    }
  }

  const provider = {
    onDidChangeTreeData: changes.event,
    getChildren(element) {
      if (element) return element.items ?? [];
      return showGroups ? sections : sections.flatMap(section => section.items);
    },
    getParent(item) {
      return showGroups ? item.section : undefined;
    },
    getTreeItem(element) {
      if (!element.tab) {
        const item = new vscode.TreeItem(t('Group {0}', element.column), vscode.TreeItemCollapsibleState.Expanded);
        item.id = 'group:' + element.column;
        item.contextValue = 'comparisonGroup';
        return item;
      }

      const { tab } = element;
      const item = new vscode.TreeItem(tab.label);
      item.id = element.key;
      item.contextValue = tab.isPinned ? 'comparisonPinned' : tab.isPreview ? 'comparisonPreview' : 'comparison';
      item.iconPath = new vscode.ThemeIcon(tab.isPinned ? 'pinned' : 'git-compare');
      if (tab.isPreview) item.description = t('Preview');
      try {
        const { labels, sources } = comparisonSources(tab.input.uri);
        item.tooltip = (labels ?? sources.map(uri => vscode.workspace.asRelativePath(resourceDetails(uri).file))).join('\n↔\n');
      } catch {
        item.tooltip = tab.label;
      }
      item.command = { command: 'gitImageDiff.focusComparison', title: t('Open comparison'), arguments: [element] };
      return item;
    }
  };
  const view = vscode.window.createTreeView(viewId, { treeDataProvider: provider, canSelectMany: true });

  function selectedTabs(clicked, selection) {
    const selected = Array.isArray(selection) && selection.includes(clicked) ? selection :
      clicked ? [clicked] : view.selection;
    const keys = selected.flatMap(item => item.key ? [item.key] :
      (sections.find(section => section.column === item.column)?.items ?? []).map(child => child.key));
    return [...new Set(keys)].map(key => items.get(key)?.tab).filter(Boolean);
  }

  function focus(item, options = {}) {
    const tab = items.get(item?.key)?.tab;
    if (!tab) return;
    return vscode.commands.executeCommand('vscode.openWith', tab.input.uri, editorType, {
      viewColumn: tab.group.viewColumn,
      preview: tab.isPreview,
      ...options
    });
  }

  function close(tabs) {
    if (tabs.length) return tabGroups.close(tabs, true);
  }

  async function copyFiles(kind, item, selection) {
    const resources = item instanceof vscode.Uri
      ? [item].filter(isImageComparison)
      : selectedTabs(item, selection).map(tab => tab.input.uri);
    try {
      const files = resources.flatMap(resource =>
        comparisonSources(resource).sources.map(uri => resourceDetails(uri).file));
      await copyImageFileInfo(files, kind);
    } catch {
      void vscode.window.showErrorMessage(t('Could not copy image file information.'));
    }
  }

  const commands = {
    focusComparison: item => focus(item),
    async openComparisonBeside(item) {
      if (!items.has(item?.key)) return;
      await focus(item);
      if (tabKey(tabGroups.activeTabGroup.activeTab) === item.key) {
        await focus(item, { viewColumn: vscode.ViewColumn.Beside, preview: false });
      }
    },
    keepComparisonOpen: item => focus(item, { preview: false }),
    async pinComparison(item) {
      if (!items.has(item?.key)) return;
      await focus(item, { preview: false });
      if (tabKey(tabGroups.activeTabGroup.activeTab) === item.key) {
        await vscode.commands.executeCommand('workbench.action.pinEditor');
      }
    },
    async unpinComparison(item) {
      if (!items.has(item?.key)) return;
      await focus(item);
      if (tabKey(tabGroups.activeTabGroup.activeTab) === item.key) {
        await vscode.commands.executeCommand('workbench.action.unpinEditor');
      }
    },
    copyComparisonFilename: (item, selection) => copyFiles('filename', item, selection),
    copyComparisonAbsolutePath: (item, selection) => copyFiles('absolutePath', item, selection),
    copyComparisonRelativePath: (item, selection) => copyFiles('relativePath', item, selection),
    closeComparison: item => close(selectedTabs(item)),
    closeComparisons: (item, selection) => close(selectedTabs(item, selection)),
    closeOtherComparisons(item, selection) {
      const keep = new Set(selectedTabs(item, selection));
      if (keep.size) return close([...items.values()].map(item => item.tab).filter(tab => !tab.isPinned && !keep.has(tab)));
    },
    closeAllComparisons: () => close([...items.values()].map(item => item.tab)),
    closeGroupComparisons: section => close(selectedTabs(section))
  };

  context.subscriptions.push(
    changes, view, view.onDidChangeVisibility(({ visible }) => { if (visible) revealActive(); }),
    tabGroups.onDidChangeTabs(refresh), tabGroups.onDidChangeTabGroups(refresh),
    ...Object.entries(commands).map(([name, run]) => vscode.commands.registerCommand('gitImageDiff.' + name, run))
  );
  refresh();
}

module.exports = { registerOpenComparisons };
