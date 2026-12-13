const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { promisify } = require('node:util');

async function policy(family, { repeatFace = false, boldRevision = 'original' } = {}) {
  const filename = path.join(__dirname, 'render-docx.cjs');
  const execFile = () => { throw new Error('Unexpected real executable call'); };
  execFile[promisify.custom] = async (_binary, args) => {
    const pattern = args.at(-1);
    if (pattern === 'Noto Sans Tamil')
      return { stdout: 'Noto Sans Tamil\n/font-fixture/tamil.ttf' };
    const style = pattern.split('style=')[1];
    assert.ok(['Regular', 'Bold', 'Italic', 'Bold Italic'].includes(style));
    return { stdout: `${family}\n/font-fixture/${repeatFace ? 'Regular' : style}.ttf` };
  };
  const mockFs = { ...fs, readFile: async (file, ...args) => {
    const normalized = String(file).replace(/\\/g, '/');
    if (normalized.startsWith('/font-fixture/'))
      return Buffer.from(normalized + (normalized.endsWith('/Bold.ttf') ? boldRevision : ''));
    return fs.readFile(file, ...args);
  } };
  const module = { exports: {} };
  vm.runInNewContext(await fs.readFile(filename, 'utf8'), {
    module, exports: module.exports, __filename: filename, __dirname,
    Buffer, process: { platform: 'linux', env: { LIBREOFFICE_PATH: '/font-fixture/soffice' } },
    require: (name) => name === 'node:fs/promises' ? mockFs
      : name === 'node:child_process' ? { execFile } : require(name),
  }, { filename });
  return module.exports.rendererFingerprint();
}

test('Linux accepts all four genuine Times New Roman faces', async () => {
  assert.match(await policy('Times New Roman'), /^[a-f0-9]{64}$/);
});
test('Linux accepts the approved Liberation Serif fallback', async () => {
  assert.match(await policy('Liberation Serif'), /^[a-f0-9]{64}$/);
});
test('Linux rejects unrelated or misleading family names', async () => {
  for (const family of ['DejaVu Serif', 'Fake Liberation Serif'])
    await assert.rejects(policy(family), { code: 'DOCUMENT_FONT_UNAVAILABLE' });
});
test('Linux rejects a missing bold/italic face that falls back to regular', async () => {
  await assert.rejects(policy('Liberation Serif', { repeatFace: true }), { code: 'DOCUMENT_FONT_UNAVAILABLE' });
});
test('all face bytes and the selected family affect the cache fingerprint', async () => {
  assert.notEqual(await policy('Liberation Serif'), await policy('Times New Roman'));
  assert.notEqual(await policy('Liberation Serif'), await policy('Liberation Serif', { boldRevision: 'updated' }));
});
