'use strict';

const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');

const runGit = promisify(execFile);
const pointerHeader = 'version https://git-lfs.github.com/spec/v1';

function parseLfsPointer(bytes) {
  if (bytes.length > 1024) return undefined;

  const lines = bytes.toString('utf8').trimEnd().split(/\r?\n/);
  if (lines[0] !== pointerHeader) return undefined;

  const oid = lines.find(line => /^oid sha256:[a-f0-9]{64}$/.test(line))?.slice(11);
  const size = Number(lines.find(line => /^size \d+$/.test(line))?.slice(5));
  if (!oid || !Number.isSafeInteger(size)) return undefined;

  return { oid, size, hasExtensions: lines.some(line => line.startsWith('ext-')) };
}

function matchesPointer(bytes, { oid, size }) {
  return bytes.length === size && createHash('sha256').update(bytes).digest('hex') === oid;
}

async function findLfsObject(git, root, pointer, workingPath, signal) {
  // Git LFS extensions can transform the stored bytes. Only smudge can reverse them.
  if (pointer.hasExtensions) return undefined;

  const storage = await runGit(git, ['lfs', 'env'], {
    cwd: root,
    windowsHide: true,
    timeout: 10_000,
    signal
  }).catch(() => undefined);
  const mediaDirectory = /^LocalMediaDir=(.+)$/m.exec(storage?.stdout ?? '')?.[1];
  const { oid } = pointer;
  const objectPath = mediaDirectory && path.join(mediaDirectory, oid.slice(0, 2), oid.slice(2, 4), oid);
  for (const candidate of [objectPath, workingPath]) {
    if (!candidate) continue;
    const stat = await fs.stat(candidate).catch(() => undefined);
    if (!stat?.isFile() || stat.size !== pointer.size) continue;

    const bytes = await fs.readFile(candidate, { signal }).catch(() => undefined);
    if (bytes && matchesPointer(bytes, pointer)) return bytes;
  }
}

async function downloadLfsObject(git, root, workingPath, pointerBytes, pointer, signal) {
  const relativePath = path.relative(root, workingPath).split(path.sep).join('/');
  const job = runGit(git, ['lfs', 'smudge', '--', relativePath], {
    cwd: root,
    encoding: 'buffer',
    env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '0', GIT_TERMINAL_PROMPT: '0' },
    maxBuffer: pointer.hasExtensions ? 1024 * 1024 * 1024 : Math.max(pointer.size, 64 * 1024),
    timeout: 120_000,
    windowsHide: true,
    signal
  });
  // The process may exit before consuming stdin, for example when Git LFS is absent.
  job.child.stdin.on('error', () => {});
  job.child.stdin.end(pointerBytes);

  const { stdout } = await job;
  if (!stdout.length || parseLfsPointer(stdout) || (!pointer.hasExtensions && !matchesPointer(stdout, pointer))) {
    throw new Error('Missing or invalid Git LFS object');
  }
  return stdout;
}

module.exports = { parseLfsPointer, findLfsObject, downloadLfsObject };
