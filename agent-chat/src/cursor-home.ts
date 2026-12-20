import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { assertDedicatedCliHome } from './cli-home.js';
import { chmodPrivateFile, ensurePrivateDir } from './fs-private.js';
import { buildMcpConfig } from './mcp-session.js';
import { dedicatedCursorConfigDir, defaultCursorConfigDir } from './paths.js';

export function assertDedicatedCursorConfigDir(configDir: string, home = homedir()): void {
  assertDedicatedCliHome({
    dedicated: configDir,
    forbidden: [defaultCursorConfigDir(home)],
    label: '~/.cursor',
    home,
  });
}

export function prepareDedicatedCursorConfig(options: {
  dataDir: string;
  nodePath: string;
  pluginRoot: string;
  home?: string;
}): string {
  const home = options.home ?? homedir();
  const configDir = dedicatedCursorConfigDir(options.dataDir);
  ensurePrivateDir(configDir);
  assertDedicatedCursorConfigDir(configDir, home);
  const mcpPath = join(configDir, 'mcp.json');
  writeFileSync(
    mcpPath,
    `${JSON.stringify(buildMcpConfig({ nodePath: options.nodePath, pluginRoot: options.pluginRoot }), null, 2)}\n`,
    { encoding: 'utf8', mode: 0o600 },
  );
  chmodPrivateFile(mcpPath);
  return configDir;
}
