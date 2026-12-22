import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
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

function readLockPid(path: string): number | null {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as { pid?: unknown };
    return typeof parsed.pid === 'number' ? parsed.pid : null;
  } catch {
    return null;
  }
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

  for (let attempt = 0; attempt < 3; attempt += 1) {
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
      const holder = readLockPid(path);
      if (holder && pidAlive(holder)) {
        return { acquired: false, path, pid: holder, release: () => {} };
      }
      try {
        unlinkSync(path);
      } catch {
        // another starter may already have replaced it
      }
    }
  }
  const holder = existsSync(path) ? readLockPid(path) : null;
  return { acquired: false, path, pid: holder, release: () => {} };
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
