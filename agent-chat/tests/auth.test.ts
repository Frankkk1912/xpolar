import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createAgentCliAdapter } from '../src/adapters/agent.js';
import { createClaudeAdapter } from '../src/adapters/claude.js';
import { createCodexAdapter } from '../src/adapters/codex.js';
import { createGeminiAdapter } from '../src/adapters/gemini.js';
import { fakeAgent, fakeClaude, fakeCodex, fakeGemini, repoRoot, tempDir } from './helpers.js';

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

  it('probes Grok Build login from whoami without keeping token material', async () => {
    const adapter = createAgentCliAdapter({
      dataDir: tempDir('xpolar-auth-agent-'),
      pluginRoot: repoRoot,
      nodePath: process.execPath,
      overridePath: fakeAgent,
      env: { ...process.env, FAKE_AUTH: 'in' },
      home: tempDir('xpolar-auth-agent-home-'),
    });
    await expect(adapter.authStatus()).resolves.toEqual({ logged_in: true, method: 'login' });
    const signedOut = createAgentCliAdapter({
      dataDir: tempDir('xpolar-auth-agent-out-'),
      pluginRoot: repoRoot,
      nodePath: process.execPath,
      overridePath: fakeAgent,
      env: { ...process.env, FAKE_AUTH: 'out' },
      home: tempDir('xpolar-auth-agent-home-out-'),
    });
    await expect(signedOut.authStatus()).resolves.toEqual({ logged_in: false, method: 'none' });
  });

  it('treats a copied Gemini login file as signed in and never reads token text into the result', async () => {
    const home = tempDir('xpolar-auth-gemini-home-');
    mkdirSync(join(home, '.gemini'), { recursive: true });
    writeFileSync(join(home, '.gemini', 'oauth_creds.json'), '{"access_token":"secret-token"}\n');
    const adapter = createGeminiAdapter({
      dataDir: tempDir('xpolar-auth-gemini-'),
      pluginRoot: repoRoot,
      nodePath: process.execPath,
      overridePath: fakeGemini,
      env: { ...process.env, GEMINI_API_KEY: '', GOOGLE_API_KEY: '' },
      home,
    });
    const status = await adapter.authStatus();
    expect(status).toEqual({ logged_in: true, method: 'gemini' });
    expect(JSON.stringify(status)).not.toContain('secret-token');
  });
});
