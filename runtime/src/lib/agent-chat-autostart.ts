import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

function helperFrom(startDir: string): string | null {
  let dir = startDir;
  for (let i = 0; i < 8; i += 1) {
    const candidate = join(dir, 'agent-chat', 'bundle', 'index.mjs');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** Start the bundled Ask helper in the background. Never throws into MCP startup. */
export function maybeStartAgentChatHelper(
  dataDir: string,
  env: NodeJS.ProcessEnv = process.env,
  startDir = dirname(fileURLToPath(import.meta.url)),
): boolean {
  if (env.AGENT_CHAT_AUTOSTART === '0' || env.VITEST) return false;
  const helper = env.AGENT_CHAT_HELPER_PATH?.trim() || helperFrom(startDir);
  if (!helper || !existsSync(helper)) return false;
  try {
    const child = spawn(process.execPath, [helper, '--ensure'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: {
        ...env,
        LITERATURE_ZOTERO_MCP_DATA_DIR: env.LITERATURE_ZOTERO_MCP_DATA_DIR || dataDir,
      },
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}
