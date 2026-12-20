import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

export type AgentId = 'claude' | 'codex';

export interface DetectedCli {
  id: AgentId;
  found: boolean;
  path: string | null;
  version: string | null;
}

function binaryNames(id: AgentId, platform: string): string[] {
  if (platform === 'win32') return [`${id}.exe`, `${id}.cmd`, `${id}.bat`, id];
  return [id];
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
  if (platform === 'win32') {
    const appData = env.APPDATA?.trim() || join(home, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA?.trim() || join(home, 'AppData', 'Local');
    return [
      join(appData, 'npm'),
      join(local, 'Programs', 'claude'),
      join(local, 'Programs', 'codex'),
      join(local, 'AnthropicClaude'),
      join(home, '.local', 'bin'),
    ];
  }
  return [
    join(home, '.local', 'bin'),
    '/usr/local/bin',
    '/opt/homebrew/bin',
    join(home, '.npm-global', 'bin'),
    join(home, 'n', 'bin'),
    join(home, '.claude', 'local'),
  ];
}

export function rebuildPath(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform | string = process.platform,
  home = homedir(),
): string {
  const current = (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean);
  const extra = wellKnownBinDirs(env, platform, home);
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const dir of [...current, ...extra]) {
    const key = platform === 'win32' ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(dir);
  }
  return merged.join(delimiter);
}

export function findOnPath(
  id: AgentId,
  pathValue: string,
  platform: NodeJS.Platform | string = process.platform,
): string | null {
  for (const dir of pathValue.split(delimiter)) {
    if (!dir) continue;
    for (const name of binaryNames(id, platform)) {
      const candidate = join(dir, name);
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
      const candidate = join(dir, name);
      if (isExecutable(candidate, platform)) return { path: candidate };
    }
  }
  return { path: null };
}
