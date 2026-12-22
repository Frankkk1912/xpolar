import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function zoteroBundlePath(pluginRoot: string): string {
  return join(pluginRoot, 'runtime', 'bundle', 'index.mjs');
}

export function mcpReady(pluginRoot: string | null): boolean {
  return Boolean(pluginRoot && existsSync(zoteroBundlePath(pluginRoot)));
}

function looksLikePluginRoot(dir: string): boolean {
  return existsSync(zoteroBundlePath(dir));
}

export function discoverPluginRoot(
  env: NodeJS.ProcessEnv = process.env,
  startDir = dirname(fileURLToPath(import.meta.url)),
): string | null {
  const explicit = env.AGENT_CHAT_PLUGIN_ROOT?.trim() || env.XPOLAR_PLUGIN_ROOT?.trim();
  if (explicit && looksLikePluginRoot(explicit)) return resolve(explicit);

  let dir = resolve(startDir);
  for (let i = 0; i < 8; i += 1) {
    if (looksLikePluginRoot(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function helperBundlePath(pluginRoot: string): string {
  return join(pluginRoot, 'agent-chat', 'bundle', 'index.mjs');
}
