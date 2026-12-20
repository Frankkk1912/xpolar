import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertDedicatedCodexHome, prepareDedicatedCodexHome, readDedicatedCodexConfig } from '../src/codex-home.js';
import { dedicatedCodexHome } from '../src/paths.js';
import { repoRoot, tempDir } from './helpers.js';

describe('dedicated CODEX_HOME', () => {
  it('writes MCP allowlist config under the data dir and copies auth without touching ~/.codex', () => {
    const dataDir = tempDir('xpolar-codex-data-');
    const home = tempDir('xpolar-codex-user-');
    const defaultHome = join(home, '.codex');
    mkdirSync(defaultHome, { recursive: true });
    writeFileSync(join(defaultHome, 'auth.json'), '{"token":"user-secret"}\n');
    writeFileSync(join(defaultHome, 'config.toml'), 'model = "keep-me"\n');

    const prepared = prepareDedicatedCodexHome({
      dataDir,
      nodePath: process.execPath,
      pluginRoot: repoRoot,
      home,
    });
    expect(prepared).toBe(dedicatedCodexHome(dataDir));
    const config = readDedicatedCodexConfig(prepared);
    expect(config).toContain('sandbox_mode = "read-only"');
    expect(config).toContain('web_search = "disabled"');
    expect(config).toContain('enabled_tools');
    expect(config).toContain('zotero_get_fulltext');
    expect(config).not.toContain('review_evidence_add');
    expect(config).not.toContain('ai4s-literature-fulltext');
    expect(readFileSync(join(prepared, 'auth.json'), 'utf8')).toContain('user-secret');
    expect(readFileSync(join(defaultHome, 'config.toml'), 'utf8')).toBe('model = "keep-me"\n');
    expect(readFileSync(join(defaultHome, 'auth.json'), 'utf8')).toBe('{"token":"user-secret"}\n');
  });

  it('refuses a missing, symlinked, or default ~/.codex home', () => {
    const home = tempDir('xpolar-codex-refuse-');
    mkdirSync(join(home, '.codex'), { recursive: true });
    expect(() => assertDedicatedCodexHome(join(home, 'missing'), home)).toThrow(/missing/);
    expect(() => assertDedicatedCodexHome(join(home, '.codex'), home)).toThrow(/default/);
    if (process.platform !== 'win32') {
      const link = join(home, 'codex-link');
      symlinkSync(join(home, '.codex'), link);
      expect(() => assertDedicatedCodexHome(link, home)).toThrow(/symlink/);
    }
  });
});
