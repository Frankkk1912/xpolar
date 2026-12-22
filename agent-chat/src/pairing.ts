import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chmodPrivateFile, ensurePrivateDir } from './fs-private.js';
import { pairingFilePath } from './paths.js';
import { HELPER_VERSION } from './version.js';

export interface PairingRecord {
  port: number;
  token: string;
  pid: number;
  helper_version: string;
  helper_build: string;
}

export function createPairingToken(): string {
  return randomBytes(32).toString('hex');
}

export function writePairingFile(dataDir: string, record: PairingRecord): string {
  const path = pairingFilePath(dataDir);
  ensurePrivateDir(dirname(path));
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  chmodPrivateFile(path);
  return path;
}

export function readPairingFile(dataDir: string): PairingRecord | null {
  try {
    const parsed = JSON.parse(readFileSync(pairingFilePath(dataDir), 'utf8')) as Partial<PairingRecord>;
    if (typeof parsed.port !== 'number' || typeof parsed.token !== 'string' || !parsed.token) return null;
    return {
      port: parsed.port,
      token: parsed.token,
      pid: typeof parsed.pid === 'number' ? parsed.pid : 0,
      helper_version: typeof parsed.helper_version === 'string' ? parsed.helper_version : HELPER_VERSION,
      helper_build: typeof parsed.helper_build === 'string' ? parsed.helper_build : '',
    };
  } catch {
    return null;
  }
}

export function tokensEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function extractBearer(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}
