import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertNoFulltextServer, buildMcpConfig, writeSessionMcpConfig } from '../src/mcp-session.js';
import { repoRoot, tempDir } from './helpers.js';

describe('session MCP config', () => {
  it('launches only ai4s-literature-zotero from runtime/bundle/index.mjs', () => {
    const config = buildMcpConfig({ nodePath: process.execPath, pluginRoot: repoRoot });
    assertNoFulltextServer(config);
    expect(config.mcpServers['ai4s-literature-zotero']?.args[0]?.replaceAll('\\', '/')).toContain('runtime/bundle/index.mjs');
    expect(config.mcpServers['ai4s-literature-zotero']?.env.ZOTEUS_READ_ONLY).toBe('true');
    expect(config.mcpServers['ai4s-literature-fulltext']).toBeUndefined();
  });

  it('writes a private session file', () => {
    const dir = tempDir('xpolar-mcp-session-');
    const path = writeSessionMcpConfig(dir, { nodePath: process.execPath, pluginRoot: repoRoot });
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    expect(Object.keys(parsed.mcpServers)).toEqual(['ai4s-literature-zotero']);
  });
});
