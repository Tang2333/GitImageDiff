'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { parseLfsPointer, findLfsObject, downloadLfsObject } = require('../src/git-lfs');

function pointerFor(bytes) {
  const oid = createHash('sha256').update(bytes).digest('hex');
  return Buffer.from(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize ${bytes.length}\n`);
}

test('recognizes a valid Git LFS pointer without mistaking arbitrary bytes for one', () => {
  const bytes = Buffer.from('image bytes');
  const pointer = pointerFor(bytes);
  assert.deepEqual(parseLfsPointer(pointer), {
    oid: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length,
    hasExtensions: false
  });
  assert.equal(parseLfsPointer(bytes), undefined);
  assert.equal(parseLfsPointer(Buffer.from(pointer.toString().replace('sha256:', 'sha1:'))), undefined);
});

test('uses the exact LFS revision and can download a missing object from a local remote', async t => {
  const git = (root, args, input) => execFileSync('git', args, { cwd: root, input, stdio: ['pipe', 'pipe', 'pipe'] });
  try {
    git(process.cwd(), ['lfs', 'version']);
  } catch {
    t.skip('Git LFS is unavailable');
    return;
  }

  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'git-image-diff-lfs-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  git(root, ['init', '--quiet']);
  git(root, ['config', 'lfs.storage', 'alternate-lfs']);
  const remote = path.join(root, 'remote.git');
  git(root, ['init', '--bare', '--quiet', remote]);
  git(root, ['remote', 'add', 'origin', remote]);

  const file = path.join(root, '图 像.png');
  const before = Buffer.from('old image');
  const after = Buffer.from('new image');
  const pointerBytes = git(root, ['lfs', 'clean'], before);
  const pointer = parseLfsPointer(pointerBytes);
  await fs.writeFile(file, after);
  assert.deepEqual(await findLfsObject('git', root, pointer, file), before);

  git(root, ['lfs', 'push', '--object-id', 'origin', pointer.oid]);
  const { oid } = pointer;
  const cached = path.join(root, '.git', 'alternate-lfs', 'objects', oid.slice(0, 2), oid.slice(2, 4), oid);
  await fs.unlink(cached);
  assert.equal(await findLfsObject('git', root, pointer, file), undefined);
  assert.deepEqual(await downloadLfsObject('git', root, file, pointerBytes, pointer), before);
  assert.deepEqual(await findLfsObject('git', root, pointer, file), before);

  const afterPointer = parseLfsPointer(pointerFor(after));
  assert.deepEqual(await findLfsObject('git', root, afterPointer, file), after);
});
