import { describe, expect, it } from 'vitest';
import {
  claudeAllowedToolNames,
  denyReason,
  isAllowlistedMcpTool,
  READ_ONLY_MCP_TOOLS,
} from '../src/allowlist.js';

describe('read-only allowlist', () => {
  it('allows only the MVP read-only literature tools', () => {
    expect(READ_ONLY_MCP_TOOLS).toEqual([
      'zotero_whoami',
      'zotero_get_item',
      'zotero_fulltext_context',
      'zotero_get_fulltext',
      'close_reading_annotations',
      'close_reading_get',
      'setup_status',
    ]);
    expect(isAllowlistedMcpTool('zotero_get_fulltext')).toBe(true);
    expect(isAllowlistedMcpTool('mcp__ai4s-literature-zotero__zotero_get_item')).toBe(true);
  });

  it('rejects local writers even when ZOTEUS_READ_ONLY would still expose them', () => {
    expect(isAllowlistedMcpTool('review_evidence_add')).toBe(false);
    expect(isAllowlistedMcpTool('close_reading_prepare')).toBe(false);
    expect(isAllowlistedMcpTool('review_export')).toBe(false);
    expect(denyReason('review_evidence_add')).toMatch(/allowlist/);
  });

  it('rejects built-in web and shell tools and the fulltext MCP server', () => {
    expect(denyReason('WebFetch')).toMatch(/disabled/);
    expect(denyReason('WebSearch')).toMatch(/disabled/);
    expect(denyReason('Bash')).toMatch(/disabled/);
    expect(isAllowlistedMcpTool('fulltext_fetch_submit', 'ai4s-literature-fulltext')).toBe(false);
    expect(claudeAllowedToolNames().every((name) => name.startsWith('mcp__ai4s-literature-zotero__'))).toBe(true);
  });
});
