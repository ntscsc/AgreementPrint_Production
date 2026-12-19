const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { runOffice } = require('../renderer/office-process.cjs');

test('converter exit failures retain status without retaining private output', async () => {
  await assert.rejects(
    runOffice(process.execPath, [
      '-e',
      'console.error("private-document-content");process.exit(7)',
    ]),
    (error) => error.code === 7 && !JSON.stringify(error).includes('private-document-content'),
  );
  await runOffice(process.execPath, ['-e', 'process.exit(0)']);
});

test('missing converter returns a safe executable error', async () => {
  await assert.rejects(
    runOffice(path.join(os.tmpdir(), 'missing-agreement-converter'), []),
    (error) => error.code === 'ENOENT' && !('path' in error),
  );
});

test('deadline terminates the owned launcher and its child, then permits another conversion', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agreement-process-test-'));
  const marker = path.join(directory, 'child.pid');
  try {
    const descendant =
      'require("node:fs").writeFileSync(process.argv[1],String(process.pid));setInterval(()=>{},1000)';
    const launcher =
      'require("node:child_process").spawn(process.execPath,["-e",process.argv[1],process.argv[2]],{stdio:"ignore"});setInterval(()=>{},1000)';
    await assert.rejects(
      runOffice(process.execPath, ['-e', launcher, descendant, marker], { timeoutMs: 5000 }),
      (error) => error.code === 'ETIMEDOUT' && error.killed,
    );
    const pid = Number(await fs.readFile(marker, 'utf8'));
    assert.ok(Number.isSafeInteger(pid) && pid > 0);
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
    await runOffice(process.execPath, ['-e', 'process.exit(0)']);
  } finally {
    assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
    assert.ok(path.basename(directory).startsWith('agreement-process-test-'));
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('unbounded converter output is stopped without buffering it', async () => {
  await assert.rejects(
    runOffice(process.execPath, [
      '-e',
      'setInterval(()=>process.stdout.write("x".repeat(65536)),1)',
    ]),
    (error) => error.code === 'EOUTPUTLIMIT',
  );
});
