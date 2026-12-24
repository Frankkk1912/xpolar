import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pairingFilePath } from '../src/paths.js';
import { repoRoot, tempDir } from './helpers.js';

function runEnsure(dataDir: string): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', 'tsx', join(repoRoot, 'agent-chat', 'src', 'index.ts'), '--ensure'], {
      cwd: join(repoRoot, 'agent-chat'),
      env: {
        ...process.env,
        LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir,
        AGENT_CHAT_SKIP_LOGIN_PATH: '1',
        AGENT_CHAT_PLUGIN_ROOT: repoRoot,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stderr = '';
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('exit', (code) => resolve({ code, stderr }));
  });
}

describe('helper --ensure', () => {
  it('starts a detached helper and a second --ensure reuses it', async () => {
    const dataDir = tempDir('xpolar-ensure-');
    const first = await runEnsure(dataDir);
    expect(first.code, first.stderr).toBe(0);
    const pairingPath = pairingFilePath(dataDir);
    expect(existsSync(pairingPath)).toBe(true);
    const pairing = JSON.parse(readFileSync(pairingPath, 'utf8')) as { pid: number; port: number; token: string };
    const health = await fetch(`http://127.0.0.1:${pairing.port}/v1/health`, {
      headers: { authorization: `Bearer ${pairing.token}` },
    });
    expect(health.ok).toBe(true);
    const body = await health.json() as { agents: unknown[] };
    expect(body.agents.length).toBeGreaterThanOrEqual(4);

    const second = await runEnsure(dataDir);
    expect(second.code, second.stderr).toBe(0);
    const again = JSON.parse(readFileSync(pairingPath, 'utf8')) as { pid: number; port: number };
    expect(again.pid).toBe(pairing.pid);
    expect(again.port).toBe(pairing.port);

    try {
      process.kill(pairing.pid, 'SIGTERM');
    } catch {
      // already stopped
    }
  }, 25_000);

  it('starts the helper with the Node that ran --ensure, not the first Node on PATH', async () => {
    const dataDir = tempDir('xpolar-ensure-node-');
    const fakeDir = tempDir('xpolar-fake-node-');
    mkdirSync(fakeDir, { recursive: true });
    const marker = join(fakeDir, 'used-fake-node');
    const fakeNode = join(fakeDir, process.platform === 'win32' ? 'node.cmd' : 'node');
    writeFileSync(
      fakeNode,
      process.platform === 'win32'
        ? `@echo off\r\necho used> "${marker}"\r\nexit /b 1\r\n`
        : `#!/bin/sh\necho used > "${marker}"\nexit 1\n`,
    );
    if (process.platform !== 'win32') {
      const { chmodSync } = await import('node:fs');
      chmodSync(fakeNode, 0o755);
    }
    const result = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
      const child = spawn(process.execPath, ['--import', 'tsx', join(repoRoot, 'agent-chat', 'src', 'index.ts'), '--ensure'], {
        cwd: join(repoRoot, 'agent-chat'),
        env: {
          ...process.env,
          PATH: `${fakeDir}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH ?? ''}`,
          LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir,
          AGENT_CHAT_SKIP_LOGIN_PATH: '1',
          AGENT_CHAT_PLUGIN_ROOT: repoRoot,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      let stderr = '';
      child.stderr?.on('data', (chunk) => {
        stderr += String(chunk);
      });
      child.on('exit', (code) => resolve({ code, stderr }));
    });
    expect(result.code, result.stderr).toBe(0);
    expect(existsSync(marker)).toBe(false);
    const pairing = JSON.parse(readFileSync(pairingFilePath(dataDir), 'utf8')) as { pid: number };
    try {
      process.kill(pairing.pid, 'SIGTERM');
    } catch {
      // already stopped
    }
  }, 25_000);

  it('replaces a running helper when the pairing build does not match', async () => {
    const dataDir = tempDir('xpolar-ensure-replace-');
    const first = await runEnsure(dataDir);
    expect(first.code, first.stderr).toBe(0);
    const pairingPath = pairingFilePath(dataDir);
    const pairing = JSON.parse(readFileSync(pairingPath, 'utf8')) as {
      pid: number;
      helper_build: string;
      helper_version: string;
    };
    expect(pairing.helper_build).toMatch(/^[a-f0-9]{64}$/);
    writeFileSync(pairingPath, `${JSON.stringify({ ...pairing, helper_build: '0'.repeat(64) }, null, 2)}\n`);
    const second = await runEnsure(dataDir);
    expect(second.code, second.stderr).toBe(0);
    const replaced = JSON.parse(readFileSync(pairingPath, 'utf8')) as { pid: number; helper_build: string };
    expect(replaced.pid).not.toBe(pairing.pid);
    expect(replaced.helper_build).toBe(pairing.helper_build);
    try {
      process.kill(replaced.pid, 'SIGTERM');
    } catch {
      // already stopped
    }
  }, 25_000);

  it('waits until the old helper pid and lock are gone before starting the replacement', async () => {
    const dataDir = tempDir('xpolar-ensure-lock-');
    const first = await runEnsure(dataDir);
    expect(first.code, first.stderr).toBe(0);
    const pairingPath = pairingFilePath(dataDir);
    const pairing = JSON.parse(readFileSync(pairingPath, 'utf8')) as { pid: number; helper_build: string };
    writeFileSync(pairingPath, `${JSON.stringify({ ...pairing, helper_build: 'f'.repeat(64) }, null, 2)}\n`);
    const second = await runEnsure(dataDir);
    expect(second.code, second.stderr).toBe(0);
    const replaced = JSON.parse(readFileSync(pairingPath, 'utf8')) as { pid: number; helper_build: string };
    expect(replaced.pid).not.toBe(pairing.pid);
    expect(replaced.helper_build).toBe(pairing.helper_build);
    expect(() => process.kill(pairing.pid, 0)).toThrow();
    try {
      process.kill(replaced.pid, 'SIGTERM');
    } catch {
      // already stopped
    }
  }, 25_000);
});
