import { chmodSync, mkdirSync } from 'node:fs';

export function ensurePrivateDir(path: string): void {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  try {
    chmodSync(path, 0o700);
  } catch {
    // Windows cannot always apply POSIX modes.
  }
}

export function chmodPrivateFile(path: string): void {
  try {
    chmodSync(path, 0o600);
  } catch {
    // Windows cannot always apply POSIX modes.
  }
}
