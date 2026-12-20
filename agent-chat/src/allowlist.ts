import { MCP_SERVER_ID } from './version.js';

/** Read-only `ai4s-literature-zotero` tools allowed in MVP chat turns. */
export const READ_ONLY_MCP_TOOLS = [
  'zotero_whoami',
  'zotero_get_item',
  'zotero_fulltext_context',
  'zotero_get_fulltext',
  'close_reading_annotations',
  'close_reading_get',
  'setup_status',
] as const;

export type ReadOnlyMcpTool = (typeof READ_ONLY_MCP_TOOLS)[number];

const ALLOWED = new Set<string>(READ_ONLY_MCP_TOOLS);

const CLAUDE_BUILTIN_DENY = new Set([
  'Bash',
  'Edit',
  'Write',
  'NotebookEdit',
  'WebFetch',
  'WebSearch',
  'Read',
  'Glob',
  'Grep',
  'Agent',
  'Skill',
  'run_shell_command',
  'write_file',
  'replace',
  'read_file',
  'read_many_files',
  'glob',
  'grep_search',
  'search_file_content',
  'list_directory',
  'google_web_search',
  'web_fetch',
  'run_terminal_cmd',
  'search_replace',
  'list_dir',
  'grep',
  'Shell',
]);

export function claudeAllowedToolNames(): string[] {
  return READ_ONLY_MCP_TOOLS.map((tool) => `mcp__${MCP_SERVER_ID}__${tool}`);
}

export function claudeDisallowedToolNames(): string[] {
  return [...CLAUDE_BUILTIN_DENY];
}

export function normalizeToolName(raw: string): { server?: string; tool: string } {
  const trimmed = raw.trim();
  const mcp = /^mcp__([^_]+(?:_[^_]+)*)__(.+)$/.exec(trimmed);
  if (mcp?.[1] && mcp[2]) return { server: mcp[1], tool: mcp[2] };
  const underscored = /^([a-z0-9-]+)__(.+)$/.exec(trimmed);
  if (underscored?.[1] && underscored[2]) return { server: underscored[1], tool: underscored[2] };
  const dotted = /^([a-z0-9-]+)\.([A-Za-z0-9_]+)$/.exec(trimmed);
  if (dotted?.[1] && dotted[2]) return { server: dotted[1], tool: dotted[2] };
  return { tool: trimmed };
}

export function isAllowlistedMcpTool(raw: string, serverHint?: string): boolean {
  const parsed = normalizeToolName(raw);
  const server = serverHint || parsed.server;
  if (server && server !== MCP_SERVER_ID) return false;
  if (CLAUDE_BUILTIN_DENY.has(parsed.tool)) return false;
  return ALLOWED.has(parsed.tool);
}

export function denyReason(raw: string, serverHint?: string): string | null {
  if (isAllowlistedMcpTool(raw, serverHint)) return null;
  const parsed = normalizeToolName(raw);
  if (parsed.server && parsed.server !== MCP_SERVER_ID) {
    return `MCP server ${parsed.server} is not loaded for chat`;
  }
  if (CLAUDE_BUILTIN_DENY.has(parsed.tool) || parsed.tool === 'web_search') {
    return `built-in tool ${parsed.tool} is disabled`;
  }
  return `tool ${parsed.tool} is outside the read-only allowlist`;
}
