import { copyFileSync, existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { READ_ONLY_MCP_TOOLS } from './allowlist.js';
import { chmodPrivateFile, ensurePrivateDir } from './fs-private.js';
import { mcpServerEnv } from './mcp-session.js';
import { dedicatedCodexHome, defaultCodexHome } from './paths.js';
import { zoteroBundlePath } from './plugin-root.js';
import { MCP_SERVER_ID } from './version.js';

export class CodexHomeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CodexHomeError';
  }
}

function tomlString(value: string): string {
  return JSON.stringify(value);
}

function tomlStringArray(values: readonly string[]): string {
  return `[${values.map((value) => tomlString(value)).join(', ')}]`;
}

export function renderCodexConfig(options: { nodePath: string; pluginRoot: string }): string {
  const env = mcpServerEnv();
  const envLines = Object.entries(env)
    .map(([key, value]) => `${key} = ${tomlString(value)}`)
    .join('\n');
  return [
    'sandbox_mode = "read-only"',
    'approval_policy = "never"',
    'web_search = "disabled"',
    '',
    `[mcp_servers.${MCP_SERVER_ID}]`,
    `command = ${tomlString(options.nodePath)}`,
    `args = [${tomlString(zoteroBundlePath(options.pluginRoot))}]`,
    'required = true',
    'startup_timeout_sec = 30',
    'tool_timeout_sec = 60',
    `enabled_tools = ${tomlStringArray(READ_ONLY_MCP_TOOLS)}`,
    'default_tools_approval_mode = "approve"',
    '',
    `[mcp_servers.${MCP_SERVER_ID}.env]`,
    envLines,
    '',
  ].join('\n');
}

function resolvedOrSelf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

export function assertDedicatedCodexHome(codexHome: string, home = homedir()): void {
  if (!existsSync(codexHome)) {
    throw new CodexHomeError('dedicated CODEX_HOME is missing');
  }
  const stat = lstatSync(codexHome);
  if (stat.isSymbolicLink()) {
    throw new CodexHomeError('dedicated CODEX_HOME must not be a symlink');
  }
  const dedicated = resolvedOrSelf(codexHome);
  const fallback = resolvedOrSelf(defaultCodexHome(home));
  if (dedicated === fallback) {
    throw new CodexHomeError('refusing to use the default ~/.codex as CODEX_HOME');
  }
}

export function prepareDedicatedCodexHome(options: {
  dataDir: string;
  nodePath: string;
  pluginRoot: string;
  home?: string;
}): string {
  const home = options.home ?? homedir();
  const codexHome = dedicatedCodexHome(options.dataDir);
  ensurePrivateDir(codexHome);
  assertDedicatedCodexHome(codexHome, home);

  const defaultHome = defaultCodexHome(home);
  const sourceAuth = join(defaultHome, 'auth.json');
  const destAuth = join(codexHome, 'auth.json');
  if (existsSync(sourceAuth) && lstatSync(sourceAuth).isFile()) {
    copyFileSync(sourceAuth, destAuth);
    chmodPrivateFile(destAuth);
  }

  const configPath = join(codexHome, 'config.toml');
  writeFileSync(configPath, renderCodexConfig({ nodePath: options.nodePath, pluginRoot: options.pluginRoot }), {
    encoding: 'utf8',
    mode: 0o600,
  });
  chmodPrivateFile(configPath);
  return codexHome;
}

export function readDedicatedCodexConfig(codexHome: string): string {
  return readFileSync(join(codexHome, 'config.toml'), 'utf8');
}
