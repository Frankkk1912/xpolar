import { copyFileSync, existsSync, lstatSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { READ_ONLY_MCP_TOOLS } from './allowlist.js';
import { assertDedicatedCliHome } from './cli-home.js';
import { chmodPrivateFile, ensurePrivateDir } from './fs-private.js';
import { mcpServerEnv } from './mcp-session.js';
import { dedicatedGrokHome, defaultGrokHome } from './paths.js';
import { zoteroBundlePath } from './plugin-root.js';
import { MCP_SERVER_ID } from './version.js';

function tomlString(value: string): string {
  return JSON.stringify(value);
}

function tomlStringArray(values: readonly string[]): string {
  return `[${values.map((value) => tomlString(value)).join(', ')}]`;
}

export function renderGrokConfig(options: { nodePath: string; pluginRoot: string }): string {
  const env = mcpServerEnv();
  const envLines = Object.entries(env)
    .map(([key, value]) => `${key} = ${tomlString(value)}`)
    .join('\n');
  return [
    '[cli]',
    'auto_update = false',
    '',
    `[mcp_servers.${MCP_SERVER_ID}]`,
    `command = ${tomlString(options.nodePath)}`,
    `args = [${tomlString(zoteroBundlePath(options.pluginRoot))}]`,
    'enabled = true',
    'startup_timeout_sec = 30',
    'tool_timeout_sec = 60',
    `enabled_tools = ${tomlStringArray(READ_ONLY_MCP_TOOLS)}`,
    '',
    `[mcp_servers.${MCP_SERVER_ID}.env]`,
    envLines,
    '',
  ].join('\n');
}

export function assertDedicatedGrokHome(grokHome: string, home = homedir()): void {
  assertDedicatedCliHome({
    dedicated: grokHome,
    forbidden: [defaultGrokHome(home)],
    label: '~/.grok',
    home,
  });
}

export function prepareDedicatedGrokHome(options: {
  dataDir: string;
  nodePath: string;
  pluginRoot: string;
  home?: string;
}): string {
  const home = options.home ?? homedir();
  const grokHome = dedicatedGrokHome(options.dataDir);
  ensurePrivateDir(grokHome);
  assertDedicatedGrokHome(grokHome, home);

  const sourceAuth = join(defaultGrokHome(home), 'auth.json');
  const destAuth = join(grokHome, 'auth.json');
  if (existsSync(sourceAuth) && lstatSync(sourceAuth).isFile()) {
    copyFileSync(sourceAuth, destAuth);
    chmodPrivateFile(destAuth);
  } else if (existsSync(destAuth)) {
    unlinkSync(destAuth);
  }

  const configPath = join(grokHome, 'config.toml');
  writeFileSync(configPath, renderGrokConfig({ nodePath: options.nodePath, pluginRoot: options.pluginRoot }), {
    encoding: 'utf8',
    mode: 0o600,
  });
  chmodPrivateFile(configPath);
  return grokHome;
}
