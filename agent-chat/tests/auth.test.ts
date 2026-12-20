import { describe, expect, it } from 'vitest';
import { createClaudeAdapter } from '../src/adapters/claude.js';
import { createCodexAdapter } from '../src/adapters/codex.js';
import { fakeClaude, fakeCodex, repoRoot, tempDir } from './helpers.js';

describe('auth probes', () => {
  it('reads Claude login from auth status without keeping token material', async () => {
    const adapter = createClaudeAdapter({
      overridePath: fakeClaude,
      env: { ...process.env, FAKE_AUTH: 'in' },
    });
    await expect(adapter.authStatus()).resolves.toEqual({ logged_in: true, method: 'claude.ai' });
    const signedOut = createClaudeAdapter({
      overridePath: fakeClaude,
      env: { ...process.env, FAKE_AUTH: 'out' },
    });
    await expect(signedOut.authStatus()).resolves.toEqual({ logged_in: false, method: 'none' });
  });

  it('probes Codex login against the dedicated CODEX_HOME', async () => {
    const dataDir = tempDir('xpolar-auth-codex-');
    const adapter = createCodexAdapter({
      dataDir,
      pluginRoot: repoRoot,
      nodePath: process.execPath,
      overridePath: fakeCodex,
      env: { ...process.env, FAKE_AUTH: 'in' },
      home: tempDir('xpolar-auth-home-'),
    });
    await expect(adapter.authStatus()).resolves.toEqual({ logged_in: true, method: 'codex' });
  });
});
