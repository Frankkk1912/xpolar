import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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
});
