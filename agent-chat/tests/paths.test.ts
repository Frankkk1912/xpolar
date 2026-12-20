import { describe, expect, it } from 'vitest';
import { agentChatDir, defaultDataDir, dedicatedCodexHome, pairingFilePath } from '../src/paths.js';

describe('data directory layout', () => {
  it('keeps helper state under literature-zotero-mcp', () => {
    expect(defaultDataDir({}, 'linux', '/home/a')).toBe('/home/a/.local/share/literature-zotero-mcp');
    expect(defaultDataDir({ LITERATURE_ZOTERO_MCP_DATA_DIR: '/private/data' }, 'linux', '/home/a')).toBe('/private/data');
    expect(agentChatDir('/private/data', 'linux')).toBe('/private/data/agent-chat');
    expect(pairingFilePath('/private/data', 'linux')).toBe('/private/data/agent-chat/helper.json');
    expect(dedicatedCodexHome('/private/data', 'linux')).toBe('/private/data/agent-chat/codex-home');
  });
});
