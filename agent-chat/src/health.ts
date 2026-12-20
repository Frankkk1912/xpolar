import type { AgentAdapter } from './adapters/types.js';
import { mcpReady } from './plugin-root.js';
import { HELPER_VERSION } from './version.js';

export const HEALTH_CACHE_TTL_MS = 15_000;

export interface AgentHealth {
  id: 'claude' | 'codex' | 'agent' | 'gemini';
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

export interface HealthSnapshot {
  helper_version: string;
  mcp_ready: boolean;
  agents: AgentHealth[];
}

export function createHealthCache(ttlMs = HEALTH_CACHE_TTL_MS) {
  let cached: { at: number; value: HealthSnapshot } | null = null;
  let inflight: Promise<HealthSnapshot> | null = null;

  return {
    ttlMs,
    async get(
      adapters: AgentAdapter[],
      pluginRoot: string | null,
      options: { refresh?: boolean } = {},
    ): Promise<HealthSnapshot> {
      const refresh = options.refresh === true;
      const now = Date.now();
      if (!refresh && cached && now - cached.at < ttlMs) return cached.value;
      if (!refresh && inflight) return inflight;
      const pending = collectHealth(adapters, pluginRoot).then((value) => {
        cached = { at: Date.now(), value };
        return value;
      }).finally(() => {
        if (inflight === pending) inflight = null;
      });
      inflight = pending;
      return pending;
    },
  };
}
