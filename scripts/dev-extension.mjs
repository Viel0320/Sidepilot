import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyExtensionStaticAssets } from './copy-extension-static-assets.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const tscBin = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const childProcesses = [];
let shuttingDown = false;

runInitialTypeScriptBuild();
copyInitialStaticAssets();
startChild('TypeScript watch', process.execPath, [tscBin, '-p', 'tsconfig.json', '--noEmit', '--watch', '--preserveWatchOutput', 'false']);
startChild('CRXJS Vite dev server', process.execPath, [viteBin, '--host', '127.0.0.1']);

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

function runInitialTypeScriptBuild() {
  // Initial TypeScript Check (Validate migrated domain modules before Vite starts because Vite now consumes their .ts source directly.)
  const result = spawnSync(process.execPath, [tscBin, '-p', 'tsconfig.json', '--noEmit'], {
    cwd: root,
    stdio: 'inherit'
  });

  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

function copyInitialStaticAssets() {
  // Initial Dev Static Asset Copy (Refresh dist assets and the Bookmark icon filename index before CRXJS starts serving source entries.)
  copyExtensionStaticAssets(root);
}

function startChild(label, command, args) {
  // Dev Process Supervision (Run TypeScript watch and CRXJS-powered Vite together without adding another process-manager dependency.)
  const child = spawn(command, args, {
    cwd: root,
    env: {
      ...process.env,
      FORCE_COLOR: '1'
    },
    stdio: 'inherit'
  });

  childProcesses.push(child);
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    console.error(`${label} exited unexpectedly${signal ? ` with ${signal}` : ` with code ${code}`}.`);
    shutdown('SIGTERM', code || 1);
  });

  return child;
}

function shutdown(signal, exitCode = 0) {
  // Dev Process Shutdown (Stop both watchers together so Ctrl+C does not leave a Vite or TypeScript process running in the background.)
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of childProcesses) {
    if (!child.killed) {
      child.kill(signal);
    }
  }

  setTimeout(() => process.exit(exitCode), 100);
}
