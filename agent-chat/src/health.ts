import type { AgentAdapter } from './adapters/types.js';
import { mcpReady } from './plugin-root.js';
import { HELPER_VERSION } from './version.js';

export interface AgentHealth {
  id: 'claude' | 'codex';
  cli_found: boolean;
  logged_in: boolean;
  version: string | null;
  path: string | null;
}

export async function collectHealth(adapters: AgentAdapter[], pluginRoot: string | null): Promise<{
  helper_version: string;
  mcp_ready: boolean;
  agents: AgentHealth[];
}> {
  const agents: AgentHealth[] = [];
  for (const adapter of adapters) {
    const detected = await adapter.detect();
    const auth = detected.cli_found ? await adapter.authStatus() : { logged_in: false, method: null };
    agents.push({
      id: adapter.id,
      cli_found: detected.cli_found,
      logged_in: auth.logged_in,
      version: detected.version,
      path: detected.path,
    });
  }
  return {
    helper_version: HELPER_VERSION,
    mcp_ready: mcpReady(pluginRoot),
    agents,
  };
}
