'use strict';

const vscode = require('vscode');
const path = require('node:path');
const { parseLfsPointer, findLfsObject, downloadLfsObject } = require('./git-lfs');
const { renderPreview, imageMimeType } = require('./preview');

const viewType = 'gitImageDiff.preview';
const t = vscode.l10n.t;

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

  resolveCustomEditor({ uri }, panel) {
    const { webview } = panel;
    webview.options = { enableScripts: true, localResourceRoots: [this.media] };

    let details;
    try {
      details = resourceDetails(uri);
    } catch {
      webview.html = renderPreview(webview, this.media, t('Image'), path.basename(uri.path), {
        message: t('Could not read this image version.')
      });
      return;
    }

    const { file, ref, label } = details;
    const filename = path.posix.basename(file.path);
    const mime = imageMimeType(filename);
    const git = vscode.extensions.getExtension('vscode.git')?.exports?.getAPI(1);
    const lifetime = new AbortController();
    const listeners = [];
    let previous;
    let timer;
    let busy = false;
    let needsRefresh = false;

    const display = state => {
      if (lifetime.signal.aborted) return;
      if (state.bytes && previous?.bytes?.equals(state.bytes)) return;
      if (!state.bytes && state.message === previous?.message &&
          state.download?.pointer.oid === previous?.download?.pointer.oid) return;
      previous = state;
      webview.html = renderPreview(webview, this.media, label, filename, { ...state, mime });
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
      const job = previous?.download;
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

    listeners.push(webview.onDidReceiveMessage(message => {
      if (message?.type === 'download' && previous?.download && vscode.workspace.isTrusted) void update(true);
    }));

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

    panel.onDidDispose(() => {
      lifetime.abort();
      clearTimeout(timer);
      listeners.forEach(listener => listener.dispose());
    });

    if (!mime) {
      display({ message: t('This file type cannot be previewed as an image.') });
      return;
    }
    display({ message: t('Loading image…') });
    void update();
  }
}

function activate(context) {
  context.subscriptions.push(vscode.window.registerCustomEditorProvider(viewType, new ImagePreviewProvider(context), {
    supportsMultipleEditorsPerDocument: true
  }));
}

module.exports = { activate };
