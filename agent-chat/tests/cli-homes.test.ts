import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertDedicatedCursorConfigDir, prepareDedicatedCursorConfig } from '../src/cursor-home.js';
import { assertDedicatedGeminiHome, geminiHasLoginMaterial, prepareDedicatedGeminiHome } from '../src/gemini-home.js';
import { assertDedicatedGrokHome, prepareDedicatedGrokHome } from '../src/grok-home.js';
import { dedicatedCursorConfigDir, dedicatedGeminiHome, dedicatedGrokHome } from '../src/paths.js';
import { repoRoot, tempDir } from './helpers.js';

describe('dedicated agent and gemini homes', () => {
  it('writes Grok MCP config under the data dir and copies auth without touching ~/.grok', () => {
    const dataDir = tempDir('xpolar-grok-data-');
    const home = tempDir('xpolar-grok-user-');
    const defaultHome = join(home, '.grok');
    mkdirSync(defaultHome, { recursive: true });
    writeFileSync(join(defaultHome, 'auth.json'), '{"token":"user-secret"}\n');
    writeFileSync(join(defaultHome, 'config.toml'), 'model = "keep-me"\n');

    const prepared = prepareDedicatedGrokHome({
      dataDir,
      nodePath: process.execPath,
      pluginRoot: repoRoot,
      home,
    });
    expect(prepared).toBe(dedicatedGrokHome(dataDir));
    const config = readFileSync(join(prepared, 'config.toml'), 'utf8');
    expect(config).toContain('zotero_get_fulltext');
    expect(config).not.toContain('review_evidence_add');
    expect(config).not.toContain('ai4s-literature-fulltext');
    expect(readFileSync(join(prepared, 'auth.json'), 'utf8')).toContain('user-secret');
    expect(readFileSync(join(defaultHome, 'config.toml'), 'utf8')).toBe('model = "keep-me"\n');
    rmSync(join(defaultHome, 'auth.json'));
    prepareDedicatedGrokHome({
      dataDir,
      nodePath: process.execPath,
      pluginRoot: repoRoot,
      home,
    });
    expect(existsSync(join(prepared, 'auth.json'))).toBe(false);
    expect(() => assertDedicatedGrokHome(defaultHome, home)).toThrow(/default/);
  });

  it('writes Cursor MCP config under the data dir and refuses ~/.cursor', () => {
    const dataDir = tempDir('xpolar-cursor-data-');
    const home = tempDir('xpolar-cursor-user-');
    mkdirSync(join(home, '.cursor'), { recursive: true });
    writeFileSync(join(home, '.cursor', 'mcp.json'), '{"mcpServers":{"keep":{}}}\n');
    const prepared = prepareDedicatedCursorConfig({
      dataDir,
      nodePath: process.execPath,
      pluginRoot: repoRoot,
      home,
    });
    expect(prepared).toBe(dedicatedCursorConfigDir(dataDir));
    const parsed = JSON.parse(readFileSync(join(prepared, 'mcp.json'), 'utf8')) as { mcpServers: Record<string, unknown> };
    expect(Object.keys(parsed.mcpServers)).toEqual(['ai4s-literature-zotero']);
    expect(readFileSync(join(home, '.cursor', 'mcp.json'), 'utf8')).toContain('keep');
    expect(() => assertDedicatedCursorConfigDir(join(home, '.cursor'), home)).toThrow(/default/);
  });

  it('isolates Gemini settings under GEMINI_CLI_HOME and copies login files without writing ~/.gemini', () => {
    const dataDir = tempDir('xpolar-gemini-data-');
    const home = tempDir('xpolar-gemini-user-');
    const userGemini = join(home, '.gemini');
    mkdirSync(userGemini, { recursive: true });
    writeFileSync(join(userGemini, 'oauth_creds.json'), '{"access_token":"keep-login"}\n');
    writeFileSync(join(userGemini, 'settings.json'), '{"mcpServers":{"other":{}},"security":{"auth":{"selectedType":"oauth-personal"}}}\n');

    const prepared = prepareDedicatedGeminiHome({
      dataDir,
      nodePath: process.execPath,
      pluginRoot: repoRoot,
      home,
    });
    expect(prepared).toBe(dedicatedGeminiHome(dataDir));
    const settings = JSON.parse(readFileSync(join(prepared, '.gemini', 'settings.json'), 'utf8')) as {
      mcpServers: Record<string, { includeTools: string[] }>;
      mcp: { allowed: string[]; autoAllowInHeadless: boolean };
    };
    expect(Object.keys(settings.mcpServers)).toEqual(['ai4s-literature-zotero']);
    expect(settings.mcp.allowed).toEqual(['ai4s-literature-zotero']);
    expect(settings.mcp.autoAllowInHeadless).toBe(true);
    expect(settings.mcpServers['ai4s-literature-zotero']?.includeTools).toContain('zotero_get_fulltext');
    expect(settings.mcpServers['ai4s-literature-zotero']?.includeTools).not.toContain('review_evidence_add');
    expect(readFileSync(join(prepared, '.gemini', 'oauth_creds.json'), 'utf8')).toContain('keep-login');
    expect(readFileSync(join(userGemini, 'settings.json'), 'utf8')).toContain('other');
    expect(geminiHasLoginMaterial(prepared, {})).toBe(true);
    rmSync(join(userGemini, 'oauth_creds.json'));
    prepareDedicatedGeminiHome({
      dataDir,
      nodePath: process.execPath,
      pluginRoot: repoRoot,
      home,
    });
    expect(existsSync(join(prepared, '.gemini', 'oauth_creds.json'))).toBe(false);
    expect(geminiHasLoginMaterial(prepared, {})).toBe(false);
    expect(() => assertDedicatedGeminiHome(home, home)).toThrow(/user home|GEMINI_CLI_HOME|default/);
  });
});
