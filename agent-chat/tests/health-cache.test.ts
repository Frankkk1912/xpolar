import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createHealthCache } from '../src/health.js';
import { startHelper, type StartedHelper } from '../src/helper.js';
import { authHeaders, fakeAgent, fakeClaude, fakeCodex, fakeGemini, repoRoot, tempDir } from './helpers.js';
import type { AgentAdapter } from '../src/adapters/types.js';

const helpers: StartedHelper[] = [];

afterEach(async () => {
  while (helpers.length) {
    const helper = helpers.pop();
    if (helper) await helper.close();
  }
});

function stubAdapter(id: 'claude' | 'codex', calls: string[]): AgentAdapter {
  return {
    id,
    async detect() {
      calls.push(`${id}:detect`);
      return { cli_found: true, path: `/bin/${id}`, version: '1.0' };
    },
    async authStatus() {
      calls.push(`${id}:auth`);
      return { logged_in: true, method: id };
    },
    cancel() {},
    async startTurn() {
      throw new Error('not used');
    },
  };
}

describe('health probe cache', () => {
  it('reuses CLI availability probes until the TTL expires or refresh is requested', async () => {
    const calls: string[] = [];
    const cache = createHealthCache(60_000);
    const adapters = [stubAdapter('claude', calls), stubAdapter('codex', calls)];
    const first = await cache.get(adapters, repoRoot);
    const second = await cache.get(adapters, repoRoot);
    expect(second).toBe(first);
    expect(calls).toEqual(['claude:detect', 'claude:auth', 'codex:detect', 'codex:auth']);
    await cache.get(adapters, repoRoot, { refresh: true });
    expect(calls).toHaveLength(8);
  });

  it('coalesces overlapping health probes onto one in-flight collect', async () => {
    const calls: string[] = [];
    const cache = createHealthCache(60_000);
    const adapters = [stubAdapter('claude', calls), stubAdapter('codex', calls)];
    const [left, right] = await Promise.all([
      cache.get(adapters, repoRoot),
      cache.get(adapters, repoRoot),
    ]);
    expect(left).toBe(right);
    expect(calls).toHaveLength(4);
  });

  it('serves cached GET /v1/health probes and lets refresh=1 spawn the CLIs again', async () => {
    const argvLog = join(tempDir('xpolar-health-argv-'), 'health.jsonl');
    const dataDir = tempDir('xpolar-health-');
    const helper = await startHelper({
      dataDir,
      pluginRoot: repoRoot,
      claudePath: fakeClaude,
      codexPath: fakeCodex,
      agentPath: fakeAgent,
      geminiPath: fakeGemini,
      env: {
        ...process.env,
        FAKE_AUTH: 'in',
        FAKE_ARGV_LOG: argvLog,
        GEMINI_API_KEY: 'test-gemini-login',
        LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir,
      },
      healthCacheTtlMs: 60_000,
    });
    helpers.push(helper);

    const first = await fetch(`http://127.0.0.1:${helper.port}/v1/health`, { headers: authHeaders(helper.token) });
    const second = await fetch(`http://127.0.0.1:${helper.port}/v1/health`, { headers: authHeaders(helper.token) });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const afterCached = readFileSync(argvLog, 'utf8').trim().split('\n');
    expect(afterCached.length).toBe(8);

    const refreshed = await fetch(`http://127.0.0.1:${helper.port}/v1/health?refresh=1`, { headers: authHeaders(helper.token) });
    expect(refreshed.status).toBe(200);
    const afterRefresh = readFileSync(argvLog, 'utf8').trim().split('\n');
    expect(afterRefresh.length).toBe(15);
  });
});
