import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { helperBuildIdForEntry } from './helper-build.js';
import { helperLog } from './log.js';
import { defaultDataDir } from './paths.js';
import { readPairingFile } from './pairing.js';
import { helperHealthOk, lockFilePath, pidAlive, stopHelperProcess } from './instance-lock.js';
import { applyGuiPath } from './gui-path.js';
import { HELPER_VERSION } from './version.js';

export const ENSURE_TIMEOUT_MS = 15_000;

export interface EnsureResult {
  ok: boolean;
  alreadyRunning: boolean;
  reason?: string;
  nodePath?: string | null;
}

export async function waitForHelper(dataDir: string, timeoutMs = ENSURE_TIMEOUT_MS, expectedBuild = ''): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await helperHealthOk(dataDir) && (!expectedBuild || runningHelperMatches(dataDir, expectedBuild))) return true;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return (await helperHealthOk(dataDir)) && (!expectedBuild || runningHelperMatches(dataDir, expectedBuild));
}

export function helperLockHeld(dataDir: string): boolean {
  const path = lockFilePath(dataDir);
  if (!existsSync(path)) return false;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as { pid?: unknown };
    return typeof parsed.pid === 'number' && pidAlive(parsed.pid);
  } catch {
    return existsSync(path);
  }
}

export async function waitUntilHelperReleased(dataDir: string, pid: number | null, timeoutMs = 8_000): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const pidGone = !pid || !pidAlive(pid);
    if (pidGone && !helperLockHeld(dataDir) && !(await helperHealthOk(dataDir))) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const pidGone = !pid || !pidAlive(pid);
  return pidGone && !helperLockHeld(dataDir) && !(await helperHealthOk(dataDir));
}

export function runningHelperMatches(dataDir: string, expectedBuild: string): boolean {
  const pairing = readPairingFile(dataDir);
  if (!pairing) return false;
  if (pairing.helper_version !== HELPER_VERSION) return false;
  if (!expectedBuild || pairing.helper_build !== expectedBuild) return false;
  return true;
}

export async function replaceStaleHelper(dataDir: string, expectedBuild: string): Promise<boolean> {
  if (!(await helperHealthOk(dataDir))) return false;
  if (runningHelperMatches(dataDir, expectedBuild)) return true;
  const pairing = readPairingFile(dataDir);
  helperLog('running helper does not match this bundle; replacing it');
  if (pairing?.pid && pidAlive(pairing.pid)) await stopHelperProcess(pairing.pid);
  await waitUntilHelperReleased(dataDir, pairing?.pid ?? null);
  return false;
}

export async function ensureHelper(options: {
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  entry?: string;
  spawnDetached?: boolean;
  timeoutMs?: number;
} = {}): Promise<EnsureResult> {
  const env = options.env ?? process.env;
  applyGuiPath(env, { probeUserPath: env.AGENT_CHAT_SKIP_LOGIN_PATH !== '1' });
  const dataDir = options.dataDir ?? defaultDataDir(env);
  const entry = options.entry ?? fileURLToPath(import.meta.url);
  const expectedBuild = helperBuildIdForEntry(entry);
  if (await replaceStaleHelper(dataDir, expectedBuild)) {
    return { ok: true, alreadyRunning: true };
  }
  // The process already running --ensure is the Node the caller version-checked.
  const nodePath = process.execPath;
  if (!nodePath || !existsSync(nodePath)) {
    return { ok: false, alreadyRunning: false, reason: 'node_missing', nodePath: null };
  }
  if (options.spawnDetached !== false && env.AGENT_CHAT_HELPER_CHILD !== '1') {
    const child = spawn(nodePath, [...process.execArgv, entry], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: {
        ...env,
        AGENT_CHAT_HELPER_CHILD: '1',
        AGENT_CHAT_NODE_PATH: nodePath,
        LITERATURE_ZOTERO_MCP_DATA_DIR: env.LITERATURE_ZOTERO_MCP_DATA_DIR || dataDir,
      },
    });
    child.unref();
    helperLog(`ensure spawned helper pid ${child.pid ?? 'unknown'}`);
  }
  const ready = await waitForHelper(dataDir, options.timeoutMs ?? ENSURE_TIMEOUT_MS, expectedBuild);
  if (ready) return { ok: true, alreadyRunning: false, nodePath };
  // A previous helper can still hold the lock after health drops. Retry once the lock is free.
  if (helperLockHeld(dataDir)) {
    await waitUntilHelperReleased(dataDir, readPairingFile(dataDir)?.pid ?? null);
    if (options.spawnDetached !== false && env.AGENT_CHAT_HELPER_CHILD !== '1' && !(await helperHealthOk(dataDir))) {
      const child = spawn(nodePath, [...process.execArgv, entry], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: {
          ...env,
          AGENT_CHAT_HELPER_CHILD: '1',
          AGENT_CHAT_NODE_PATH: nodePath,
          LITERATURE_ZOTERO_MCP_DATA_DIR: env.LITERATURE_ZOTERO_MCP_DATA_DIR || dataDir,
        },
      });
      child.unref();
    }
    const retried = await waitForHelper(dataDir, options.timeoutMs ?? ENSURE_TIMEOUT_MS, expectedBuild);
    if (retried) return { ok: true, alreadyRunning: false, nodePath };
  }
  return { ok: false, alreadyRunning: false, reason: 'start_timeout', nodePath };
}

export function bundledHelperCandidates(pluginRoot: string | null, dataDir: string): string[] {
  const found: string[] = [];
  if (pluginRoot) found.push(join(pluginRoot, 'agent-chat', 'bundle', 'index.mjs'));
  found.push(join(dataDir, 'agent-chat', 'helper', 'index.mjs'));
  return found;
}

export function discoverHelperEntry(pluginRoot: string | null, dataDir: string, explicit?: string): string | null {
  if (explicit && existsSync(explicit)) return explicit;
  for (const candidate of bundledHelperCandidates(pluginRoot, dataDir)) {
    if (existsSync(candidate)) return candidate;
  }
  const here = dirname(fileURLToPath(import.meta.url));
  const sibling = join(here, 'index.mjs');
  if (existsSync(sibling)) return sibling;
  return null;
}
