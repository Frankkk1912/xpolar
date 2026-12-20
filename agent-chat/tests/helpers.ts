import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const fakeClaude = join(fixturesDir, 'fake-claude.mjs');
export const fakeCodex = join(fixturesDir, 'fake-codex.mjs');
export const fakeAgent = join(fixturesDir, 'fake-agent.mjs');
export const fakeGemini = join(fixturesDir, 'fake-gemini.mjs');
export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function tempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function installFakeBin(dir: string, name: string, target: string): string {
  mkdirSync(dir, { recursive: true });
  if (process.platform === 'win32') {
    const cmd = join(dir, `${name}.cmd`);
    writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "${target}" %*\r\n`);
    return cmd;
  }
  const dest = join(dir, name);
  writeFileSync(dest, `#!/bin/sh\nexec "${process.execPath}" "${target}" "$@"\n`);
  chmodSync(dest, 0o755);
  return dest;
}

export async function readSse(response: Response): Promise<Array<{ event: string; data: unknown }>> {
  const text = await response.text();
  const events: Array<{ event: string; data: unknown }> = [];
  for (const block of text.split('\n\n')) {
    const lines = block.split('\n');
    const event = lines.find((line) => line.startsWith('event: '))?.slice(7);
    const dataLine = lines.find((line) => line.startsWith('data: '))?.slice(6);
    if (!event || !dataLine) continue;
    events.push({ event, data: JSON.parse(dataLine) });
  }
  return events;
}

export function authHeaders(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
}
