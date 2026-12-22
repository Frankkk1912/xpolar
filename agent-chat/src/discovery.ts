import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';
import { guiBinDirs } from './gui-path.js';

export type AgentId = 'claude' | 'codex' | 'agent' | 'gemini';

export const AGENT_IDS: readonly AgentId[] = ['claude', 'codex', 'agent', 'gemini'];

export interface DetectedCli {
  id: AgentId;
  found: boolean;
  path: string | null;
  version: string | null;
}

function pathApi(platform: string) {
  return platform === 'win32' ? win32 : posix;
}

function pathDelimiter(platform: string): string {
  return platform === 'win32' ? ';' : ':';
}

function binaryStems(id: AgentId): string[] {
  if (id === 'agent') return ['agent', 'cursor-agent', 'grok'];
  return [id];
}

function binaryNames(id: AgentId, platform: string): string[] {
  const stems = binaryStems(id);
  if (platform === 'win32') {
    return stems.flatMap((stem) => [`${stem}.exe`, `${stem}.cmd`, `${stem}.bat`, stem]);
  }
  return stems;
}

function isExecutable(path: string, platform: string): boolean {
  try {
    if (!existsSync(path) || !statSync(path).isFile()) return false;
    if (platform === 'win32') return true;
    if (/\.(?:mjs|cjs|js)$/i.test(path)) return true;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function wellKnownBinDirs(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform | string = process.platform,
  home = homedir(),
): string[] {
  const joinPath = pathApi(platform).join;
  const extras = guiBinDirs(env, platform, home);
  if (platform === 'win32') {
    const appData = env.APPDATA?.trim() || joinPath(home, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA?.trim() || joinPath(home, 'AppData', 'Local');
    return uniqueDirs([
      joinPath(appData, 'npm'),
      joinPath(local, 'Programs', 'claude'),
      joinPath(local, 'Programs', 'codex'),
      joinPath(local, 'Programs', 'cursor'),
      joinPath(local, 'AnthropicClaude'),
      joinPath(home, '.local', 'bin'),
      joinPath(home, '.grok', 'bin'),
      ...extras,
    ], platform);
  }
  return uniqueDirs([
    joinPath(home, '.local', 'bin'),
    '/usr/local/bin',
    '/opt/homebrew/bin',
    joinPath(home, '.npm-global', 'bin'),
    joinPath(home, 'n', 'bin'),
    joinPath(home, '.claude', 'local'),
    joinPath(home, '.grok', 'bin'),
    ...extras,
  ], platform);
}

function uniqueDirs(dirs: string[], platform: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const dir of dirs) {
    const key = platform === 'win32' ? dir.toLowerCase() : dir;
    if (!dir || seen.has(key)) continue;
    seen.add(key);
    out.push(dir);
  }
  return out;
}

export function rebuildPath(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform | string = process.platform,
  home = homedir(),
): string {
  const delim = pathDelimiter(platform);
  const current = (env.PATH ?? env.Path ?? '').split(delim).filter(Boolean);
  const extra = wellKnownBinDirs(env, platform, home);
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const dir of [...current, ...extra]) {
    const key = platform === 'win32' ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(dir);
  }
  return merged.join(delim);
}

export function findOnPath(
  id: AgentId,
  pathValue: string,
  platform: NodeJS.Platform | string = process.platform,
): string | null {
  const joinPath = pathApi(platform).join;
  for (const dir of pathValue.split(pathDelimiter(platform))) {
    if (!dir) continue;
    for (const name of binaryNames(id, platform)) {
      const candidate = joinPath(dir, name);
      if (isExecutable(candidate, platform)) return candidate;
    }
  }
  return null;
}

export function discoverCli(options: {
  id: AgentId;
  overridePath?: string;
  env?: NodeJS.ProcessEnv;
  platform?: string;
  home?: string;
}): { path: string | null } {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const home = options.home ?? homedir();
  if (options.overridePath && isExecutable(options.overridePath, platform)) {
    return { path: options.overridePath };
  }
  const pathValue = rebuildPath(env, platform, home);
  const fromPath = findOnPath(options.id, pathValue, platform);
  if (fromPath) return { path: fromPath };
  for (const dir of wellKnownBinDirs(env, platform, home)) {
    for (const name of binaryNames(options.id, platform)) {
      const candidate = pathApi(platform).join(dir, name);
      if (isExecutable(candidate, platform)) return { path: candidate };
    }
  }
  return { path: null };
}
