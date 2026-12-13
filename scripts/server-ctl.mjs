import { spawn, execSync } from 'node:child_process';
import { existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const pidFile = resolve(rootDir, '.nup-server.pid');
const logFile = resolve(rootDir, '.nup-server.log');
const port = Number(process.env.NUP_PORT || 5173);
const url = `http://localhost:${port}/`;
const command = process.argv[2];

async function isServerResponding() {
  for (const host of ['localhost', '127.0.0.1']) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1200);
      const res = await fetch(`http://${host}:${port}/`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        if (html.includes('N-UP PDF Imposer')) return true;
      }
    } catch {
      // Try next host
    }
  }
  return false;
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function killPidTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      process.kill(pid, 'SIGTERM');
    }
    return true;
  } catch {
    return false;
  }
}

function findListeningPidsOnWindows() {
  if (process.platform !== 'win32') return [];
  try {
    const out = execSync(
      `powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess"`,
      { encoding: 'utf8' }
    );
    return out
      .split(/\r?\n/)
      .map((line) => Number(line.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
  } catch {
    return [];
  }
}

function getProcessCommandLineWindows(pid) {
  if (process.platform !== 'win32') return '';
  try {
    return execSync(
      `powershell -NoProfile -Command "(Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}' -ErrorAction SilentlyContinue).CommandLine"`,
      { encoding: 'utf8' }
    ).trim();
  } catch {
    return '';
  }
}

function openBrowserUrl(targetUrl) {
  if (process.env.NUP_NO_BROWSER === '1') return;
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '', targetUrl], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [targetUrl], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [targetUrl], { detached: true, stdio: 'ignore' }).unref();
  }
}

async function startServer() {
  if (await isServerResponding()) {
    console.log(`N-UP PDF Imposer is already running at ${url}`);
    openBrowserUrl(url);
    return;
  }

  const pdfjsCmaps = resolve(rootDir, 'public/pdfjs/cmaps');
  if (!existsSync(pdfjsCmaps)) {
    console.log('Syncing offline PDF.js assets...');
    execSync('node scripts/sync-pdfjs-assets.mjs', { cwd: rootDir, stdio: 'inherit' });
  }

  const viteBin = resolve(rootDir, 'node_modules/vite/bin/vite.js');
  if (!existsSync(viteBin)) {
    console.error('Dependencies missing. Run "npm install" first.');
    process.exit(1);
  }

  const outFd = openSync(logFile, 'w');
  const child = spawn(
    process.execPath,
    [viteBin, '--port', String(port), '--strictPort'],
    {
      cwd: rootDir,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', outFd, outFd],
    }
  );
  child.unref();

  writeFileSync(pidFile, String(child.pid), 'utf8');

  for (let i = 0; i < 60; i++) {
    if (await isServerResponding()) {
      console.log(`Started N-UP PDF Imposer (PID ${child.pid}) at ${url}`);
      openBrowserUrl(url);
      return;
    }
    if (!isPidAlive(child.pid)) {
      break;
    }
    await delay(250);
  }

  console.error(`Server failed to start on ${url}. Check ${logFile} for details.`);
  process.exit(1);
}

async function stopServer() {
  let stopped = false;

  if (existsSync(pidFile)) {
    const raw = readFileSync(pidFile, 'utf8').trim();
    const pid = Number(raw);
    if (isPidAlive(pid)) {
      stopped = killPidTree(pid) || stopped;
    }
    rmSync(pidFile, { force: true });
  }

  // Also clean up any Vite server for this workspace listening on the port (e.g. started manually).
  for (const pid of findListeningPidsOnWindows()) {
    const cmdline = getProcessCommandLineWindows(pid).toLowerCase();
    if (cmdline.includes('vite') || cmdline.includes('n-up')) {
      stopped = killPidTree(pid) || stopped;
    }
  }

  if (stopped) {
    console.log(`Stopped N-UP PDF Imposer on port ${port}.`);
  } else {
    console.log(`N-UP PDF Imposer is not running on port ${port}.`);
  }
}

if (command === 'start') {
  await startServer();
} else if (command === 'stop') {
  await stopServer();
} else {
  console.error('Usage: node scripts/server-ctl.mjs <start|stop>');
  process.exit(1);
}
