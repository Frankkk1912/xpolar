import { closeSync, existsSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chmodPrivateFile, ensurePrivateDir } from './fs-private.js';
import { agentChatDir } from './paths.js';
import { readPairingFile } from './pairing.js';

export interface InstanceLock {
  acquired: boolean;
  path: string;
  pid: number | null;
  release: () => void;
}

export function lockFilePath(dataDir: string, platform = process.platform): string {
  return join(agentChatDir(dataDir, platform), 'helper.lock');
}

export function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readLockRaw(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function readLockPid(path: string): number | null {
  const raw = readLockRaw(path);
  if (raw == null) return null;
  try {
    const parsed = JSON.parse(raw) as { pid?: unknown };
    return typeof parsed.pid === 'number' ? parsed.pid : null;
  } catch {
    return null;
  }
}

/**
 * Remove a stale lock only when the path still holds the same bytes we inspected.
 * A concurrent starter may already have replaced it with a live lock.
 */
export function removeStaleLock(path: string, expectedRaw: string): boolean {
  const current = readLockRaw(path);
  if (current == null || current !== expectedRaw) return false;
  const tomb = `${path}.${process.pid}.${Date.now()}.stale`;
  try {
    renameSync(path, tomb);
  } catch {
    return false;
  }
  const moved = readLockRaw(tomb);
  if (moved !== expectedRaw) {
    try {
      if (!existsSync(path)) renameSync(tomb, path);
    } catch {
      // another starter already owns the path
    }
    return false;
  }
  try {
    unlinkSync(tomb);
  } catch {
    // tombstone cleanup is best-effort
  }
  return true;
}

export function acquireInstanceLock(dataDir: string): InstanceLock {
  const dir = agentChatDir(dataDir);
  ensurePrivateDir(dir);
  const path = lockFilePath(dataDir);
  const release = () => {
    try {
      const current = readLockPid(path);
      if (current === process.pid) unlinkSync(path);
    } catch {
      // already gone
    }
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const fd = openSync(path, 'wx');
      try {
        writeFileSync(fd, `${JSON.stringify({ pid: process.pid, started_at: new Date().toISOString() })}\n`);
      } finally {
        closeSync(fd);
      }
      chmodPrivateFile(path);
      return { acquired: true, path, pid: process.pid, release };
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== 'EEXIST') throw error;
      const raw = readLockRaw(path);
      const holder = raw == null ? null : readLockPid(path);
      if (holder && pidAlive(holder)) {
        return { acquired: false, path, pid: holder, release: () => {} };
      }
      if (raw == null) continue;
      removeStaleLock(path, raw);
    }
  }
  const holder = existsSync(path) ? readLockPid(path) : null;
  return { acquired: false, path, pid: holder, release: () => {} };
}

export async function stopHelperProcess(pid: number, timeoutMs = 5_000): Promise<void> {
  if (!pidAlive(pid)) return;
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return;
  }
  const started = Date.now();
  while (pidAlive(pid) && Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (pidAlive(pid)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }
}

export async function helperHealthOk(dataDir: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  const pairing = readPairingFile(dataDir);
  if (!pairing) return false;
  if (pairing.pid && !pidAlive(pairing.pid)) return false;
  try {
    const response = await fetchFn(`http://127.0.0.1:${pairing.port}/v1/health`, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${pairing.token}`,
        'x-xpolar-helper-token': pairing.token,
      },
    });
    return response.ok;
  } catch {
    return false;
  }
}
