import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pairingFilePath } from '../src/paths.js';
import { startHelper } from '../src/helper.js';
import { fakeClaude, fakeCodex, repoRoot, tempDir } from './helpers.js';

describe('pairing file', () => {
  it('writes port and token under the existing data dir and never logs the token', async () => {
    const dataDir = tempDir('xpolar-pair-');
    const helper = await startHelper({
      dataDir,
      pluginRoot: repoRoot,
      claudePath: fakeClaude,
      codexPath: fakeCodex,
      env: { ...process.env, LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir },
    });
    try {
      const raw = readFileSync(pairingFilePath(dataDir), 'utf8');
      const parsed = JSON.parse(raw) as { port: number; token: string };
      expect(parsed.port).toBe(helper.port);
      expect(parsed.token).toBe(helper.token);
      expect(parsed.token.length).toBeGreaterThanOrEqual(32);
      if (process.platform !== 'win32') {
        expect(statSync(pairingFilePath(dataDir)).mode & 0o777).toBe(0o600);
      }
      const health = await fetch(`http://127.0.0.1:${helper.port}/v1/health`, {
        headers: { authorization: `Bearer ${helper.token}` },
      });
      const body = await health.text();
      expect(body).not.toContain(helper.token);
    } finally {
      await helper.close();
    }
  });
});
