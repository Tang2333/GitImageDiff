'use strict';

const vscode = require('vscode');
const path = require('node:path').posix;
const { imageMimeType } = require('./preview');

const viewId = 'gitImageDiff.workspaceFiles';
const t = vscode.l10n.t;
const isFolder = entry => Boolean(entry.type & vscode.FileType.Directory);
const sameUri = (a, b) => a?.toString() === b?.toString();
const isDescendant = (uri, parent) => uri.toString().startsWith(parent.toString().replace(/\/$/, '') + '/');

function registerWorkspaceFiles(context) {
  const { workspace, window } = vscode;
  const changes = new vscode.EventEmitter();
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  let timer;
  let compareWith;
  let clipboard;

  function refresh() {
    clearTimeout(timer);
    changes.fire();
  }

  function scheduleRefresh() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 150);
  }

  async function readChildren(uri) {
    const entries = await workspace.fs.readDirectory(uri).catch(() => []);
    const names = new Set(entries.map(([name]) => name));
    const explorer = workspace.getConfiguration('explorer', uri);
    const patterns = Object.entries(workspace.getConfiguration('files', uri).get('exclude', {}));
    let children = entries.map(([name, type]) => ({ name, type, uri: vscode.Uri.joinPath(uri, name) }))
      .filter(child => {
        const relative = workspace.asRelativePath(child.uri, false);
        return !patterns.some(([pattern, value]) => {
          if (!value || !path.matchesGlob(relative, pattern) && !path.matchesGlob(child.name, pattern)) return false;
          return value === true || typeof value.when === 'string' &&
            names.has(value.when.replace(/\$\(basename\)/g, path.parse(child.name).name));
        });
      });

    if (children.length && explorer.get('excludeGitIgnore') && workspace.isTrusted) {
      const git = vscode.extensions.getExtension('vscode.git')?.exports?.getAPI(1);
      const repository = git?.getRepository(uri);
      const ignored = await repository?.checkIgnore(children.map(child => child.uri.fsPath)).catch(() => undefined);
      if (ignored) children = children.filter(child => !ignored.has(child.uri.fsPath));
    }

    const sort = explorer.get('sortOrder', 'default');
    const modified = sort === 'modified' ? new Map(await Promise.all(children.map(child =>
      workspace.fs.stat(child.uri).then(stat => [child, stat.mtime], () => [child, 0])))) : undefined;
    return children.sort((a, b) => {
      const folderOrder = Number(isFolder(b)) - Number(isFolder(a));
      if (sort === 'filesFirst' && folderOrder) return -folderOrder;
      if (sort !== 'mixed' && folderOrder) return folderOrder;
      if (sort === 'type' && !isFolder(a)) {
        const typeOrder = collator.compare(path.extname(a.name), path.extname(b.name));
        if (typeOrder) return typeOrder;
      }
      if (modified && modified.get(a) !== modified.get(b)) return modified.get(b) - modified.get(a);
      return collator.compare(a.name, b.name);
    });
  }

  const provider = {
    onDidChangeTreeData: changes.event,
    getChildren(entry) {
      if (entry) return isFolder(entry) ? readChildren(entry.uri) : [];
      const folders = workspace.workspaceFolders ?? [];
      if (folders.length === 1 && !workspace.workspaceFile) return readChildren(folders[0].uri);
      return folders.map(folder => ({ name: folder.name, uri: folder.uri, type: vscode.FileType.Directory, root: true }));
    },
    getTreeItem(entry) {
      const folder = isFolder(entry);
      const state = !folder ? vscode.TreeItemCollapsibleState.None :
        entry.root ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed;
      const item = new vscode.TreeItem(entry.uri, state);
      item.label = entry.name;
      item.iconPath = folder ? vscode.ThemeIcon.Folder : vscode.ThemeIcon.File;
      const image = Boolean(imageMimeType(entry.name));
      item.contextValue = entry.root ? 'workspaceRoot' : folder ? 'workspaceFolder' : image ? 'workspaceImage' : 'workspaceFile';
      item.tooltip = workspace.asRelativePath(entry.uri);
      if (!folder) item.command = { command: 'vscode.open', title: t('Open file'), arguments: [entry.uri] };
      if (sameUri(entry.uri, compareWith)) item.description = t('Selected for comparison');
      return item;
    }
  };
  const view = window.createTreeView(viewId, { treeDataProvider: provider, canSelectMany: true, showCollapseAll: true });
  const watcher = workspace.createFileSystemWatcher('**/*', false, true, false);

  function selected(clicked, selection) {
    return Array.isArray(selection) && selection.includes(clicked) ? selection :
      clicked ? [clicked] : view.selection;
  }

  function topLevelEntries(entries) {
    return entries.filter(entry => !entries.some(parent => parent !== entry && isFolder(parent) && isDescendant(entry.uri, parent.uri)));
  }

  function setCompareWith(uri) {
    compareWith = uri;
    void vscode.commands.executeCommand('setContext', 'gitImageDiff.hasSelectedImage', Boolean(uri));
    refresh();
  }

  function compare(entries) {
    return vscode.commands.executeCommand('gitImageDiff.compareSelectedImages', undefined, entries.map(entry => entry.uri));
  }

  async function destination(entry) {
    if (entry) return isFolder(entry) ? entry.uri : vscode.Uri.joinPath(entry.uri, '..');
    if (workspace.workspaceFolders?.length === 1) return workspace.workspaceFolders[0].uri;
    if (workspace.workspaceFolders?.length > 1) return (await window.showWorkspaceFolderPick())?.uri;
  }

  async function nameInput(prompt, value) {
    return window.showInputBox({
      prompt, value,
      validateInput(name) {
        if (!name.trim() || name === '.' || name === '..' || /[/\\\0]/.test(name)) return t('Enter a valid file or folder name.');
      }
    });
  }

  async function exists(uri) {
    try {
      await workspace.fs.stat(uri);
      return true;
    } catch (error) {
      if (error.code === 'FileNotFound') return false;
      throw error;
    }
  }

  async function create(entry, folder) {
    const parent = await destination(entry ?? view.selection[0]);
    if (!parent) return;
    const name = await nameInput(folder ? t('New folder name') : t('New file name'));
    if (!name) return;
    const uri = vscode.Uri.joinPath(parent, name);
    if (await exists(uri)) throw vscode.FileSystemError.FileExists(uri);
    if (folder) {
      await workspace.fs.createDirectory(uri);
    } else {
      const edit = new vscode.WorkspaceEdit();
      edit.createFile(uri);
      if (!await workspace.applyEdit(edit)) throw new Error(t('Could not create the file.'));
      await vscode.commands.executeCommand('vscode.open', uri, { preview: false });
    }
    refresh();
  }

  async function transfer(entry) {
    const batch = clipboard;
    if (!batch) return;
    const parent = await destination(entry ?? view.selection[0]);
    if (!parent) return;
    const targets = new Set();
    const jobs = [];
    for (const source of batch.entries) {
      const target = vscode.Uri.joinPath(parent, source.name);
      if (sameUri(source.uri, target) && batch.cut) continue;
      if (sameUri(source.uri, target) || isDescendant(target, source.uri)) {
        throw new Error(t('Choose a different destination folder.'));
      }
      if (targets.has(target.toString()) || await exists(target)) throw vscode.FileSystemError.FileExists(target);
      targets.add(target.toString());
      jobs.push({ source, target });
    }
    for (const { source, target } of jobs) {
      if (batch.cut) {
        const edit = new vscode.WorkspaceEdit();
        edit.renameFile(source.uri, target);
        if (!await workspace.applyEdit(edit)) throw new Error(t('Could not move the file or folder.'));
        batch.entries = batch.entries.filter(item => item !== source);
      } else {
        await workspace.fs.copy(source.uri, target, { overwrite: false });
      }
      scheduleRefresh();
    }
    if (batch.cut && clipboard === batch) updateClipboard(undefined);
  }

  function updateClipboard(entries, cut) {
    clipboard = entries?.length ? { entries: topLevelEntries(entries), cut } : undefined;
    void vscode.commands.executeCommand('setContext', 'gitImageDiff.workspaceCanPaste', Boolean(clipboard));
  }

  const commands = {
    refreshFiles: refresh,
    openFileBeside: entry => vscode.commands.executeCommand('vscode.open', entry.uri, vscode.ViewColumn.Beside),
    revealFileInExplorer: entry => vscode.commands.executeCommand('revealInExplorer', entry.uri),
    copyFilePath: (entry, selection) => vscode.env.clipboard.writeText(
      selected(entry, selection).map(item => item.uri.fsPath).join('\n')),
    copyRelativeFilePath: (entry, selection) => vscode.env.clipboard.writeText(
      selected(entry, selection).map(item => workspace.asRelativePath(item.uri)).join('\n')),
    compareInFiles: (entry, selection) => compare(selected(entry, selection)),
    selectImageForComparison: entry => setCompareWith(entry.uri),
    clearSelectedImage: () => setCompareWith(undefined),
    compareWithImage(entry) {
      if (compareWith && entry && !sameUri(entry.uri, compareWith)) return compare([{ uri: compareWith }, entry]);
      void window.showWarningMessage(t('Select a different image to compare.'));
    },
    newFile: entry => create(entry, false),
    newFolder: entry => create(entry, true),
    async renameFile(entry = view.selection[0]) {
      if (!entry || entry.root) return;
      const name = await nameInput(t('New name'), entry.name);
      if (!name || name === entry.name) return;
      const target = vscode.Uri.joinPath(entry.uri, '..', name);
      const edit = new vscode.WorkspaceEdit();
      edit.renameFile(entry.uri, target);
      if (!await workspace.applyEdit(edit)) throw new Error(t('Could not rename the file or folder.'));
      if (sameUri(compareWith, entry.uri)) setCompareWith(target);
      else refresh();
    },
    async trashFiles(entry, selection) {
      const entries = topLevelEntries(selected(entry, selection).filter(item => !item.root));
      if (!entries.length) return;
      const confirm = t('Move to Trash');
      const description = entries.length === 1 ? entries[0].name : t('{0} items', entries.length);
      if (await window.showWarningMessage(t('Move {0} to the Trash?', description), { modal: true }, confirm) !== confirm) return;
      for (const item of entries) await workspace.fs.delete(item.uri, { recursive: true, useTrash: true });
      refresh();
    },
    copyFiles: (entry, selection) => updateClipboard(selected(entry, selection)),
    cutFiles: (entry, selection) => updateClipboard(selected(entry, selection).filter(item => !item.root), true),
    pasteFiles: transfer
  };

  context.subscriptions.push(
    changes, view, watcher, watcher.onDidCreate(scheduleRefresh), watcher.onDidDelete(scheduleRefresh),
    workspace.onDidChangeWorkspaceFolders(refresh), workspace.onDidCreateFiles(scheduleRefresh),
    workspace.onDidRenameFiles(scheduleRefresh), workspace.onDidDeleteFiles(scheduleRefresh),
    workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('files.exclude') || event.affectsConfiguration('explorer')) refresh();
    }),
    { dispose: () => clearTimeout(timer) },
    ...Object.entries(commands).map(([name, run]) => vscode.commands.registerCommand('gitImageDiff.' + name, async (...args) => {
      try {
        await run(...args);
      } catch (error) {
        void window.showErrorMessage(t('Git Image Diff: {0}', error.message));
      }
    }))
  );
}

module.exports = { registerWorkspaceFiles };
