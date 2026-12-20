import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chmodPrivateFile, ensurePrivateDir } from './fs-private.js';
import { zoteroBundlePath } from './plugin-root.js';
import { MCP_SERVER_ID } from './version.js';

export interface McpLaunch {
  nodePath: string;
  pluginRoot: string;
}

export function mcpServerEnv(): Record<string, string> {
  return {
    LITERATURE_ZOTERO_MCP_TOOL_PROFILE: 'workbench',
    ZOTEUS_LOCAL: 'auto',
    ZOTEUS_EMBEDDINGS: 'off',
    ZOTEUS_READ_ONLY: 'true',
  };
}

export function buildMcpConfig(launch: McpLaunch): {
  mcpServers: Record<string, { command: string; args: string[]; env: Record<string, string> }>;
} {
  return {
    mcpServers: {
      [MCP_SERVER_ID]: {
        command: launch.nodePath,
        args: [zoteroBundlePath(launch.pluginRoot)],
        env: mcpServerEnv(),
      },
    },
  };
}

export function writeSessionMcpConfig(sessionDir: string, launch: McpLaunch): string {
  ensurePrivateDir(sessionDir);
  const path = join(sessionDir, 'mcp.json');
  writeFileSync(path, `${JSON.stringify(buildMcpConfig(launch), null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  chmodPrivateFile(path);
  return path;
}

export function assertNoFulltextServer(config: { mcpServers?: Record<string, unknown> }): void {
  const names = Object.keys(config.mcpServers ?? {});
  if (names.some((name) => name.includes('fulltext'))) {
    throw new Error('ai4s-literature-fulltext must stay unloaded');
  }
  if (names.length !== 1 || names[0] !== MCP_SERVER_ID) {
    throw new Error('chat session MCP config must load only ai4s-literature-zotero');
  }
}
