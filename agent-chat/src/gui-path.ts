import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';

export interface GuiPathOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform | string;
  home?: string;
  /** Skip the login-shell / registry probe (tests inject a PATH instead). */
  probeUserPath?: boolean;
  loginPath?: string | null;
  readdir?: (dir: string) => string[];
}

function pathApi(platform: string) {
  return platform === 'win32' ? win32 : posix;
}

function pathDelimiter(platform: string): string {
  return platform === 'win32' ? ';' : ':';
}

function listNames(dir: string, readdir?: (dir: string) => string[]): string[] {
  try {
    return readdir ? readdir(dir) : readdirSync(dir);
  } catch {
    return [];
  }
}

function versionBins(root: string, suffix: string[], platform: string, readdir?: (dir: string) => string[]): string[] {
  const joinPath = pathApi(platform).join;
  const dirs: string[] = [];
  for (const name of listNames(root, readdir)) {
    dirs.push(joinPath(root, name, ...suffix));
  }
  return dirs;
}

/** Directories a GUI app PATH often omits, including version managers. */
export function guiBinDirs(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform | string = process.platform,
  home = homedir(),
  readdir?: (dir: string) => string[],
): string[] {
  const joinPath = pathApi(platform).join;
  if (platform === 'win32') {
    const appData = env.APPDATA?.trim() || joinPath(home, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA?.trim() || joinPath(home, 'AppData', 'Local');
    const programFiles = env.ProgramFiles?.trim() || 'C:\\Program Files';
    const dirs = [
      joinPath(programFiles, 'nodejs'),
      joinPath(local, 'Programs', 'nodejs'),
      joinPath(appData, 'npm'),
      joinPath(local, 'npm'),
      joinPath(home, 'scoop', 'shims'),
      joinPath(local, 'Microsoft', 'WinGet', 'Links'),
      joinPath(home, '.local', 'bin'),
      joinPath(home, '.grok', 'bin'),
      joinPath(local, 'Programs', 'claude'),
      joinPath(local, 'Programs', 'codex'),
      joinPath(local, 'Programs', 'cursor'),
      joinPath(local, 'AnthropicClaude'),
      joinPath(home, '.volta', 'bin'),
      joinPath(local, 'fnm_multishells'),
    ];
    if (env.NVM_SYMLINK?.trim()) dirs.push(env.NVM_SYMLINK.trim());
    if (env.NVM_HOME?.trim()) dirs.push(env.NVM_HOME.trim());
    if (env.FNM_DIR?.trim()) dirs.push(joinPath(env.FNM_DIR.trim(), 'aliases', 'default', 'bin'));
    dirs.push(...versionBins(joinPath(appData, 'nvm'), [], platform, readdir));
    return dirs;
  }
  const dirs = [
    joinPath(home, '.local', 'bin'),
    '/usr/local/bin',
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    joinPath(home, '.npm-global', 'bin'),
    joinPath(home, 'n', 'bin'),
    joinPath(home, '.claude', 'local'),
    joinPath(home, '.grok', 'bin'),
    joinPath(home, '.volta', 'bin'),
    joinPath(home, '.asdf', 'shims'),
    joinPath(home, '.local', 'share', 'mise', 'shims'),
    joinPath(home, '.local', 'share', 'pnpm'),
    joinPath(home, 'Library', 'pnpm'),
    joinPath(home, '.fnm', 'aliases', 'default', 'bin'),
    joinPath(home, '.local', 'share', 'fnm', 'aliases', 'default', 'bin'),
  ];
  dirs.push(...versionBins(joinPath(home, '.nvm', 'versions', 'node'), ['bin'], platform, readdir));
  dirs.push(...versionBins(joinPath(home, '.local', 'share', 'fnm', 'node-versions'), ['installation', 'bin'], platform, readdir));
  dirs.push(...versionBins(joinPath(home, '.fnm', 'node-versions'), ['installation', 'bin'], platform, readdir));
  return dirs;
}

function mergePath(parts: string[], platform: string): string {
  const delim = pathDelimiter(platform);
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const dir of parts) {
    const value = dir.trim();
    if (!value) continue;
    const key = platform === 'win32' ? value.toLowerCase() : value;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(value);
  }
  return merged.join(delim);
}

/** Read the login-shell PATH without treating a hung profile as fatal. */
export function probeLoginShellPath(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform | string = process.platform,
): string | null {
  if (platform === 'win32') return probeWindowsUserPath(env);
  const shell = (env.SHELL && existsSync(env.SHELL) ? env.SHELL : null)
    || (platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  try {
    const result = spawnSync(shell, ['-lc', 'printf %s "$PATH"'], {
      encoding: 'utf8',
      timeout: 2500,
      windowsHide: true,
      env: { ...env, PATH: env.PATH || '/usr/bin:/bin' },
    });
    if (result.status !== 0) return null;
    const value = (result.stdout || '').trim();
    return value || null;
  } catch {
    return null;
  }
}

/** Expand `%VAR%` entries from a Windows user PATH. Unknown names stay unchanged. */
export function expandWindowsPath(value: string, env: NodeJS.ProcessEnv = process.env): string {
  return value.replace(/%([^%]+)%/g, (token, name: string) => {
    const direct = env[name];
    if (direct) return direct;
    const found = Object.keys(env).find((key) => key.toLowerCase() === name.toLowerCase());
    return found && env[found] ? String(env[found]) : token;
  });
}

export function probeWindowsUserPath(env: NodeJS.ProcessEnv = process.env): string | null {
  try {
    const result = spawnSync('reg', ['query', 'HKCU\\Environment', '/v', 'Path'], {
      encoding: 'utf8',
      timeout: 2500,
      windowsHide: true,
    });
    if (result.status !== 0) return null;
    const match = /Path\s+REG_(?:EXPAND_)?SZ\s+(.+)$/im.exec(result.stdout || '');
    const raw = match?.[1]?.trim() || '';
    return raw ? expandWindowsPath(raw, env) : null;
  } catch {
    return null;
  }
}

export function resolveGuiPath(options: GuiPathOptions = {}): string {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const home = options.home ?? homedir();
  const delim = pathDelimiter(platform);
  const current = (env.PATH ?? env.Path ?? '').split(delim).filter(Boolean);
  const probed = options.loginPath !== undefined
    ? options.loginPath
    : (options.probeUserPath === false ? null : probeLoginShellPath(env, platform));
  const login = probed ? probed.split(delim).filter(Boolean) : [];
  return mergePath([...current, ...login, ...guiBinDirs(env, platform, home, options.readdir)], platform);
}

/** Mutate `env.PATH` so CLI discovery and child processes see GUI-missing install locations. */
export function applyGuiPath(env: NodeJS.ProcessEnv = process.env, options: Omit<GuiPathOptions, 'env'> = {}): string {
  const resolved = resolveGuiPath({ ...options, env });
  env.PATH = resolved;
  if ((options.platform ?? process.platform) === 'win32') env.Path = resolved;
  return resolved;
}

export function nodeBinaryNames(platform: string): string[] {
  return platform === 'win32' ? ['node.exe', 'node.cmd', 'node'] : ['node'];
}

export function findNodeBinary(options: GuiPathOptions & { overridePath?: string } = {}): string | null {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const home = options.home ?? homedir();
  const joinPath = pathApi(platform).join;
  if (options.overridePath && existsSync(options.overridePath)) return options.overridePath;
  const explicit = env.AGENT_CHAT_NODE_PATH?.trim();
  if (explicit && existsSync(explicit)) return explicit;
  const pathValue = resolveGuiPath({ ...options, env, platform, home });
  for (const dir of pathValue.split(pathDelimiter(platform))) {
    if (!dir) continue;
    for (const name of nodeBinaryNames(platform)) {
      const candidate = joinPath(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}
