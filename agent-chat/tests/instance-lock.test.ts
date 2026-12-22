import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname } from 'node:path';
import { describe, expect, it } from 'vitest';
import { startHelper } from '../src/helper.js';
import { acquireInstanceLock, helperHealthOk, lockFilePath, pidAlive, removeStaleLock } from '../src/instance-lock.js';
import { fakeClaude, fakeCodex, repoRoot, tempDir } from './helpers.js';

describe('single-instance helper lock', () => {
  it('lets the first starter take the lock and blocks a live second holder', () => {
    const dataDir = tempDir('xpolar-lock-');
    const first = acquireInstanceLock(dataDir);
    expect(first.acquired).toBe(true);
    expect(pidAlive(process.pid)).toBe(true);
    const second = acquireInstanceLock(dataDir);
    expect(second.acquired).toBe(false);
    expect(second.pid).toBe(process.pid);
    first.release();
    const third = acquireInstanceLock(dataDir);
    expect(third.acquired).toBe(true);
    third.release();
  });

  it('replaces a stale lock whose pid is gone', () => {
    const dataDir = tempDir('xpolar-lock-stale-');
    const first = acquireInstanceLock(dataDir);
    first.release();
    writeFileSync(lockFilePath(dataDir), `${JSON.stringify({ pid: 999_999_999 })}\n`);
    const next = acquireInstanceLock(dataDir);
    expect(next.acquired).toBe(true);
    next.release();
  });

  it('does not unlink a lock that a concurrent starter already replaced', () => {
    const dataDir = tempDir('xpolar-lock-race-');
    const path = lockFilePath(dataDir);
    mkdirSync(dirname(path), { recursive: true });
    const stale = `${JSON.stringify({ pid: 999_999_999 })}\n`;
    const live = `${JSON.stringify({ pid: process.pid, started_at: new Date().toISOString() })}\n`;
    writeFileSync(path, stale);
    writeFileSync(path, live);
    expect(removeStaleLock(path, stale)).toBe(false);
    expect(readFileSync(path, 'utf8')).toBe(live);
    expect(acquireInstanceLock(dataDir).acquired).toBe(false);
  });

  it('does not start a second helper on the same data directory', async () => {
    const dataDir = tempDir('xpolar-lock-helper-');
    const helper = await startHelper({
      dataDir,
      pluginRoot: repoRoot,
      claudePath: fakeClaude,
      codexPath: fakeCodex,
      env: { ...process.env, LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir, AGENT_CHAT_SKIP_LOGIN_PATH: '1' },
    });
    try {
      expect(await helperHealthOk(dataDir)).toBe(true);
      const again = await startHelper({
        dataDir,
        pluginRoot: repoRoot,
        env: { ...process.env, LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir, AGENT_CHAT_SKIP_LOGIN_PATH: '1' },
      });
      expect(again.alreadyRunning).toBe(true);
      expect(await helperHealthOk(dataDir)).toBe(true);
    } finally {
      await helper.close();
    }
  });

  it('releases the lock even when a client connection stays open', async () => {
    const dataDir = tempDir('xpolar-lock-close-');
    const helper = await startHelper({
      dataDir,
      pluginRoot: repoRoot,
      claudePath: fakeClaude,
      codexPath: fakeCodex,
      env: { ...process.env, LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir, AGENT_CHAT_SKIP_LOGIN_PATH: '1' },
    });
    const socket = createConnection({ host: '127.0.0.1', port: helper.port });
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('error', reject);
    });
    const started = Date.now();
    await helper.close();
    expect(Date.now() - started).toBeLessThan(2000);
    socket.destroy();
    const next = acquireInstanceLock(dataDir);
    expect(next.acquired).toBe(true);
    next.release();
  });
});
