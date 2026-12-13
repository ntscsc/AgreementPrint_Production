const path = require("node:path");
const fs = require("node:fs");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const root = path.resolve(__dirname, "..");
function configuration(env = process.env) {
  const dotenv = require(path.join(root, "backend/node_modules/dotenv"));
  const values = {
    ...dotenv.parse(fs.readFileSync(path.join(root, "backend/.env"))),
    ...env,
  };
  const port = Number(values.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 3000)
    throw Error(
      "Backend PORT must be a valid port different from frontend port 3000.",
    );
  return { port, version: values.API_VERSION || "v1" };
}
async function freePort(port) {
  // Probe the actual loopback addresses. Windows may permit a wildcard bind
  // alongside an existing address-specific listener, so a wildcard alone is insufficient.
  for (const host of ["::", "0.0.0.0", "127.0.0.1", "::1"]) {
    await new Promise((resolve, reject) => {
      const probe = net.createServer();
      probe.once("error", (error) => {
        if (
          host.includes(":") &&
          ["EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code)
        )
          resolve();
        else
          reject(
            Error(
              `Port ${port} is unavailable (${error.code}). Stop the existing frontend/backend instance before running npm run dev. No existing process was stopped.`,
            ),
          );
      });
      probe.listen({ port, host, exclusive: true }, () => probe.close(resolve));
    });
  }
}
function prefix(stream, label, destination) {
  createInterface({ input: stream }).on("line", (line) =>
    destination.write(`[${label}] ${line}\n`),
  );
}
async function ready(url, alive, timeout = 90000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (!alive())
      throw Error(
        "Backend exited before becoming ready. Read the [backend] diagnostic above.",
      );
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (response.ok && (await response.json()).success) return;
    } catch {
      /* Retry only while the owned backend is still starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw Error(
    "Backend readiness timed out. Check the configured database, pending migrations and [backend] output.",
  );
}
function stopTree(child, terminate = spawn) {
  if (!child?.pid || child.exitCode != null || child.signalCode != null)
    return Promise.resolve();
  if (process.platform !== "win32") {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* Already stopped. */
    }
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const stop = terminate(
      "taskkill.exe",
      ["/PID", String(child.pid), "/T", "/F"],
      { windowsHide: true, stdio: "ignore" },
    );
    stop.once("exit", (code) =>
      code === 0
        ? resolve()
        : reject(
            Error(
              `Could not stop process tree ${child.pid} (exit ${code}). Close its terminal or stop it from an authorized PowerShell session.`,
            ),
          ),
    );
    stop.once("error", () =>
      reject(
        Error(
          `Could not stop process tree ${child.pid}. Process-control permission is required.`,
        ),
      ),
    );
  });
}
async function main() {
  const config = configuration(),
    children = [];
  let stopping = false;
  async function stop(code) {
    if (stopping) return;
    stopping = true;
    const outcomes = await Promise.allSettled(
      children.map((child) => stopTree(child)),
    );
    const failures = outcomes.filter(
      (outcome) => outcome.status === "rejected",
    );
    failures.forEach((outcome) =>
      console.error(`[dev] ${outcome.reason.message}`),
    );
    process.exit(failures.length ? 1 : code);
  }
  process.once("SIGINT", () => stop(0));
  process.once("SIGTERM", () => stop(0));
  function launch(label, cwd, args, env) {
    const child = spawn(process.execPath, args, {
      cwd,
      env,
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(child);
    prefix(child.stdout, label, process.stdout);
    prefix(child.stderr, label, process.stderr);
    child.once("error", () => {
      console.error(
        `[dev] ${label} could not start. Check installed dependencies.`,
      );
      stop(1);
    });
    child.once("exit", (code) => {
      if (!stopping) {
        console.error(
          `[dev] ${label} stopped (exit ${code}). Stopping the complete application.`,
        );
        stop(code || 1);
      }
    });
    return child;
  }
  try {
    // Check every port before spawning anything; never kill or reuse unrelated listeners.
    await freePort(config.port);
    await freePort(3000);
    console.log(
      "[dev] Using the existing backend/.env database configuration. No database is started or changed.",
    );
    const backend = launch(
      "backend",
      path.join(root, "backend"),
      [
        path.join(root, "backend/node_modules/nodemon/bin/nodemon.js"),
        "--exitcrash",
      ],
      { ...process.env, NODE_ENV: "development" },
    );
    await ready(
      `http://127.0.0.1:${config.port}/api/${config.version}/health/ready`,
      () => backend.exitCode === null && backend.signalCode === null,
    );
    if (stopping) return;
    console.log(
      "[dev] Backend and database schema are ready. Starting frontend.",
    );
    launch(
      "frontend",
      path.join(root, "frontend"),
      [
        path.join(root, "frontend/node_modules/vite/bin/vite.js"),
        "--port",
        "3000",
        "--strictPort",
      ],
      { ...process.env, API_PROXY_TARGET: `http://127.0.0.1:${config.port}` },
    );
    console.log(
      `[dev] Frontend: http://localhost:3000 | Backend: http://127.0.0.1:${config.port} | Ctrl+C stops both.`,
    );
  } catch (error) {
    console.error(`[dev] ${error.message}`);
    await stop(1);
  }
}
if (require.main === module) main();
module.exports = { configuration, freePort, ready, stopTree };
