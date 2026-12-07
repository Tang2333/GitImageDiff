'use strict';

const vscode = require('vscode');
const path = require('node:path');
const { parseLfsPointer, findLfsObject, downloadLfsObject } = require('./git-lfs');
const { renderPreview, imageMimeType, isComparisonMode, isComparisonTolerance } = require('./preview');
const { comparisonSources, registerComparisonInput, registerExplorerComparison } = require('./comparison');
const { registerOpenComparisons } = require('./open-comparisons');
const { registerWorkspaceFiles } = require('./workspace-files');

const viewType = 'gitImageDiff.preview';
const t = vscode.l10n.t;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const lastSaveDirectoryKey = 'lastComparisonSaveDirectory';
const comparisonModeKey = 'comparisonDisplayMode';
const comparisonToleranceKey = 'comparisonTolerance';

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

class ImagePreviewProvider {
  constructor(context) {
    this.media = vscode.Uri.joinPath(context.extensionUri, 'media');
    this.globalState = context.globalState;
    this.comparisonMode = this.globalState.get(comparisonModeKey);
  }

  openCustomDocument(uri) {
    return { uri, dispose() {} };
  }

  async readSnapshot(uri, file, git, signal) {
    let bytes;
    try {
      bytes = Buffer.from(await vscode.workspace.fs.readFile(uri));
    } catch (error) {
      if (error.code === 'FileNotFound') return { message: t('This version has no file.') };
      return { message: t('Could not read this image version.') };
    }
    if (!bytes.length) return { message: t('This version is empty.') };

    const pointer = parseLfsPointer(bytes);
    if (!pointer) return { bytes };
    if (!vscode.workspace.isTrusted) return { message: t('Trust this workspace to load the Git LFS image.') };

    const repository = git?.getRepository(file);
    const executable = git?.git.path;
    if (!executable || repository?.rootUri.scheme !== 'file' || file.scheme !== 'file') {
      return { message: t('Could not locate the Git repository for this LFS image.') };
    }

    const root = repository.rootUri.fsPath;
    const image = await findLfsObject(executable, root, pointer, file.fsPath, signal);
    if (image) return { bytes: image };

    return {
      message: t('This Git LFS image is missing from the local cache.'),
      download: { executable, root, filePath: file.fsPath, pointerBytes: bytes, pointer }
    };
  }

  async saveComparison(source, data) {
    if (!(data instanceof ArrayBuffer)) throw new Error('Invalid PNG data');
    const png = Buffer.from(data);
    if (!png.subarray(0, pngSignature.length).equals(pngSignature)) throw new Error('Invalid PNG signature');

    const filename = `${path.parse(source.filename).name}-diff.png`;
    let directory = vscode.workspace.getWorkspaceFolder(source.file)?.uri ??
      source.file.with({ path: path.posix.dirname(source.file.path), query: '', fragment: '' });
    const cachedDirectory = this.globalState.get(lastSaveDirectoryKey);
    if (cachedDirectory) {
      try {
        const uri = vscode.Uri.parse(cachedDirectory, true);
        const { type } = await vscode.workspace.fs.stat(uri);
        if (type & vscode.FileType.Directory) directory = uri;
      } catch {
        // The cached directory may have been deleted or become inaccessible.
      }
    }
    const destination = await vscode.window.showSaveDialog({
      title: t('Save comparison image'),
      defaultUri: vscode.Uri.joinPath(directory, filename),
      filters: { PNG: ['png'] }
    });
    if (!destination) return;

    await vscode.workspace.fs.writeFile(destination, png);
    const savedDirectory = destination.with({ path: path.posix.dirname(destination.path), query: '', fragment: '' });
    try {
      await this.globalState.update(lastSaveDirectoryKey, savedDirectory.toString());
    } catch {
      // The PNG is already saved even if VS Code cannot persist the directory.
    }
    vscode.window.setStatusBarMessage(t('Comparison image saved.'), 4000);
  }

  resolveCustomEditor({ uri }, panel) {
    const { webview } = panel;
    webview.options = { enableScripts: true, localResourceRoots: [this.media] };

    let sources;
    try {
      const comparison = comparisonSources(uri);
      const positions = comparison.labels ? [t('Left'), t('Right')] : [t('Before'), t('After')];
      sources = comparison.sources.map((source, index) => {
        const details = resourceDetails(source);
        const filename = path.posix.basename(details.file.path);
        return {
          ...details,
          label: comparison.labels?.[index] ?? details.label,
          uri: source,
          filename,
          mime: imageMimeType(filename),
          position: comparison.sources.length === 2 ? positions[index] : undefined,
          state: { message: t('Loading image…') }
        };
      });
      if (comparison.title) panel.title = comparison.title;
    } catch {
      webview.html = renderPreview(webview, this.media, [{
        label: t('Image'),
        filename: path.basename(uri.path),
        state: { message: t('Could not read this image version.') }
      }]);
      return;
    }

    let mode = this.comparisonMode;
    let tolerance = this.globalState.get(comparisonToleranceKey);
    const render = () => {
      webview.html = renderPreview(webview, this.media, sources, mode, tolerance);
    };
    render();

    const git = vscode.extensions.getExtension('vscode.git')?.exports?.getAPI(1);
    const watchers = sources.map(source => this.watchSnapshot(source, git, render));
    let exporting = false;
    let disposed = false;
    const messages = webview.onDidReceiveMessage(async message => {
      if (message?.type === 'download' && Number.isInteger(message.index)) {
        watchers[message.index]?.download();
      }
      if (sources.length !== 2) return;
      if (message?.type === 'comparisonMode' && isComparisonMode(message.mode)) {
        mode = this.comparisonMode = message.mode;
        await this.globalState.update(comparisonModeKey, mode).then(undefined, () => {});
        return;
      }
      if (message?.type === 'comparisonTolerance' && isComparisonTolerance(message.tolerance)) {
        tolerance = message.tolerance;
        await this.globalState.update(comparisonToleranceKey, tolerance).then(undefined, () => {});
        return;
      }
      if (message?.type === 'comparisonCaptureFailed') {
        void vscode.window.showErrorMessage(t('Could not capture the comparison image.'));
      }
      if (message?.type === 'comparisonCopyFailed') {
        void vscode.window.showErrorMessage(t('Could not copy the comparison image.'));
      }
      if (message?.type === 'comparisonCopied') {
        vscode.window.setStatusBarMessage(t('Comparison image copied.'), 4000);
      }
      if (message?.type === 'saveComparison' && !exporting) {
        exporting = true;
        try {
          await this.saveComparison(sources[1], message.png);
        } catch {
          void vscode.window.showErrorMessage(t('Could not save the comparison image.'));
        } finally {
          exporting = false;
          if (!disposed) void webview.postMessage({ type: 'comparisonExportFinished' });
        }
      }
    });
    panel.onDidDispose(() => {
      disposed = true;
      messages.dispose();
      watchers.forEach(watcher => watcher.dispose());
    });
  }

  watchSnapshot(source, git, render) {
    const { uri, file, ref, mime } = source;
    const lifetime = new AbortController();
    const listeners = [];
    let timer;
    let busy = false;
    let needsRefresh = false;

    const display = state => {
      if (lifetime.signal.aborted) return;
      const previous = source.state;
      if (state.bytes && previous?.bytes?.equals(state.bytes)) return;
      if (!state.bytes && state.message === previous?.message &&
          state.download?.pointer.oid === previous?.download?.pointer.oid) return;
      source.state = state;
      render();
    };

    const scheduleRefresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void update(), 150);
    };

    const update = async (download = false) => {
      if (busy) {
        needsRefresh ||= !download;
        return;
      }
      busy = true;
      const job = source.state.download;
      try {
        if (download && job) {
          display({ message: t('Downloading Git LFS image…') });
          const bytes = await downloadLfsObject(
            job.executable, job.root, job.filePath, job.pointerBytes, job.pointer, lifetime.signal
          );
          display({ bytes });
        } else {
          display(await this.readSnapshot(uri, file, git, lifetime.signal));
        }
      } catch {
        display(download
          ? { message: t('Could not download this Git LFS image. Check Git LFS and the remote connection.'), download: job }
          : { message: t('Could not read this image version.') });
      } finally {
        busy = false;
        if (needsRefresh && !lifetime.signal.aborted) {
          needsRefresh = false;
          scheduleRefresh();
        }
      }
    };

    if (uri.scheme === 'file') {
      const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(
        vscode.Uri.file(path.dirname(uri.fsPath)), '*'
      ));
      const refreshFile = changed => {
        if (changed.fsPath === uri.fsPath) scheduleRefresh();
      };
      listeners.push(watcher, watcher.onDidChange(refreshFile), watcher.onDidCreate(refreshFile), watcher.onDidDelete(refreshFile));
    } else if (git && ['', 'index', '~', 'HEAD', '~1', '~2', '~3'].includes(ref)) {
      const watchRepository = () => {
        const repository = git.getRepository(file);
        if (!repository) return false;
        listeners.push(repository.state.onDidChange(scheduleRefresh));
        return true;
      };
      if (!watchRepository()) {
        const opened = git.onDidOpenRepository(() => {
          if (watchRepository()) {
            opened.dispose();
            scheduleRefresh();
          }
        });
        listeners.push(opened);
      }
    }
    listeners.push(vscode.workspace.onDidGrantWorkspaceTrust(scheduleRefresh));

    if (mime) void update();
    else display({ message: t('This file type cannot be previewed as an image.') });

    return {
      download() {
        if (source.state.download && vscode.workspace.isTrusted) void update(true);
      },
      dispose() {
        lifetime.abort();
        clearTimeout(timer);
        listeners.forEach(listener => listener.dispose());
      }
    };
  }
}

function activate(context) {
  context.subscriptions.push(vscode.window.registerCustomEditorProvider(viewType, new ImagePreviewProvider(context), {
    supportsMultipleEditorsPerDocument: true
  }));
  registerComparisonInput(context, viewType);
  registerExplorerComparison(context, viewType);
  registerOpenComparisons(context, viewType);
  registerWorkspaceFiles(context);
}

module.exports = { activate };
