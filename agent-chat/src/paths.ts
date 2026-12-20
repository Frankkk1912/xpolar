import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';

/** Same precedence as runtime `defaultDataDir` and the Zotero add-on. */
export function defaultDataDir(
  env: NodeJS.ProcessEnv = process.env,
  platform = process.platform,
  home = homedir(),
): string {
  if (env.LITERATURE_ZOTERO_MCP_DATA_DIR) return env.LITERATURE_ZOTERO_MCP_DATA_DIR;
  if (env.ZOTEUS_DATA_DIR) return env.ZOTEUS_DATA_DIR;
  const platformPath = platform === 'win32' ? win32 : posix;
  if (platform === 'win32') {
    const appData = env.APPDATA?.trim() || platformPath.join(home, 'AppData', 'Roaming');
    return platformPath.join(appData, 'literature-zotero-mcp');
  }
  if (platform === 'darwin') {
    return platformPath.join(home, 'Library', 'Application Support', 'literature-zotero-mcp');
  }
  return platformPath.join(env.XDG_DATA_HOME ?? platformPath.join(home, '.local', 'share'), 'literature-zotero-mcp');
}

export function agentChatDir(dataDir: string, platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(dataDir, 'agent-chat');
}

export function pairingFilePath(dataDir: string, platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), 'helper.json');
}

export function settingsFilePath(dataDir: string, platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), 'settings.json');
}

export function sessionsDir(dataDir: string, platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), 'sessions');
}

export function dedicatedCodexHome(dataDir: string, platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), 'codex-home');
}

export function defaultCodexHome(home = homedir(), platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(home, '.codex');
}

export function dedicatedGrokHome(dataDir: string, platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), 'grok-home');
}

export function defaultGrokHome(home = homedir(), platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(home, '.grok');
}

export function dedicatedCursorConfigDir(dataDir: string, platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), 'cursor-config');
}

export function defaultCursorConfigDir(home = homedir(), platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(home, '.cursor');
}

/** Parent directory passed as GEMINI_CLI_HOME. Settings live in `<this>/.gemini/`. */
export function dedicatedGeminiHome(dataDir: string, platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), 'gemini-home');
}

export function defaultGeminiDir(home = homedir(), platform = process.platform): string {
  const platformPath = platform === 'win32' ? win32 : posix;
  return platformPath.join(home, '.gemini');
}
