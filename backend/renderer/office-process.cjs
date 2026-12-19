/* Own the converter process tree; never retain output containing document data. */
const { spawn, execFile } = require('node:child_process');

function runOffice(binary, args, { timeoutMs = 120000, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
    });
    let failure;
    let cleanupTimer;
    let outputBytes = 0;
    const stop = (code) => {
      if (failure) return;
      failure = Object.assign(new Error('Converter process failed'), { code, killed: true });
      // Only this invocation's PID/tree is targeted, never a process name.
      if (process.platform === 'win32') {
        execFile(
          'taskkill.exe',
          ['/PID', String(child.pid), '/T', '/F'],
          { windowsHide: true, timeout: 3000 },
          (error) => {
            if (error) child.kill();
          },
        );
      } else {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }
      cleanupTimer = setTimeout(() => finish(failure), 5000);
      cleanupTimer.unref();
    };
    const timer = setTimeout(() => stop('ETIMEDOUT'), timeoutMs);
    const finish = (error) => {
      clearTimeout(timer);
      clearTimeout(cleanupTimer);
      if (error) reject(error);
      else resolve();
    };
    const drain = (bytes) => {
      outputBytes += bytes.length;
      if (outputBytes > 1024 * 1024) stop('EOUTPUTLIMIT');
    };
    child.stdout.on('data', drain);
    child.stderr.on('data', drain);
    child.once('error', (error) =>
      finish(
        Object.assign(new Error('Converter could not start'), {
          code: error.code || 'SPAWN_FAILED',
        }),
      ),
    );
    child.once('close', (code, signal) =>
      finish(
        failure ||
          (code === 0
            ? undefined
            : Object.assign(new Error('Converter exited unsuccessfully'), { code, signal })),
      ),
    );
  });
}

module.exports = { runOffice };
