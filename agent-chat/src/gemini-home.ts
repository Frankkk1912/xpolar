import { copyFileSync, existsSync, lstatSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { READ_ONLY_MCP_TOOLS } from './allowlist.js';
import { assertDedicatedCliHome } from './cli-home.js';
import { chmodPrivateFile, ensurePrivateDir } from './fs-private.js';
import { mcpServerEnv } from './mcp-session.js';
import { dedicatedGeminiHome, defaultGeminiDir } from './paths.js';
import { zoteroBundlePath } from './plugin-root.js';
import { MCP_SERVER_ID } from './version.js';

const GEMINI_AUTH_FILES = ['oauth_creds.json', 'google_accounts.json', 'gemini-credentials.json'] as const;

const GEMINI_BUILTIN_EXCLUDE = [
  'run_shell_command',
  'write_file',
  'replace',
  'read_file',
  'read_many_files',
  'glob',
  'grep_search',
  'search_file_content',
  'list_directory',
  'google_web_search',
  'web_fetch',
];

export function geminiSettingsDir(geminiHome: string): string {
  return join(geminiHome, '.gemini');
}

export function buildGeminiSettings(options: { nodePath: string; pluginRoot: string; selectedAuthType?: string }): Record<string, unknown> {
  const settings: Record<string, unknown> = {
    mcp: {
      allowed: [MCP_SERVER_ID],
      autoAllowInHeadless: true,
    },
    mcpServers: {
      [MCP_SERVER_ID]: {
        command: options.nodePath,
        args: [zoteroBundlePath(options.pluginRoot)],
        env: mcpServerEnv(),
        includeTools: [...READ_ONLY_MCP_TOOLS],
        trust: true,
        timeout: 30_000,
      },
    },
    tools: {
      core: [],
      exclude: GEMINI_BUILTIN_EXCLUDE,
    },
  };
  if (options.selectedAuthType) {
    settings.security = { auth: { selectedType: options.selectedAuthType } };
  }
  return settings;
}

function readSelectedAuthType(settingsPath: string): string | undefined {
  try {
    const parsed = JSON.parse(readFileSync(settingsPath, 'utf8')) as {
      security?: { auth?: { selectedType?: unknown } };
    };
    return typeof parsed.security?.auth?.selectedType === 'string' ? parsed.security.auth.selectedType : undefined;
  } catch {
    return undefined;
  }
}

export function assertDedicatedGeminiHome(geminiHome: string, home = homedir()): void {
  assertDedicatedCliHome({
    dedicated: geminiHome,
    forbidden: [home, defaultGeminiDir(home)],
    label: 'GEMINI_CLI_HOME',
    home,
  });
}

export function prepareDedicatedGeminiHome(options: {
  dataDir: string;
  nodePath: string;
  pluginRoot: string;
  home?: string;
}): string {
  const home = options.home ?? homedir();
  const geminiHome = dedicatedGeminiHome(options.dataDir);
  ensurePrivateDir(geminiHome);
  assertDedicatedGeminiHome(geminiHome, home);

  const settingsDir = geminiSettingsDir(geminiHome);
  ensurePrivateDir(settingsDir);

  const userGemini = defaultGeminiDir(home);
  for (const name of GEMINI_AUTH_FILES) {
    const source = join(userGemini, name);
    const dest = join(settingsDir, name);
    if (existsSync(source) && lstatSync(source).isFile()) {
      copyFileSync(source, dest);
      chmodPrivateFile(dest);
    } else if (existsSync(dest)) {
      unlinkSync(dest);
    }
  }

  const selectedAuthType = existsSync(join(userGemini, 'settings.json'))
    ? readSelectedAuthType(join(userGemini, 'settings.json'))
    : undefined;
  const settingsPath = join(settingsDir, 'settings.json');
  writeFileSync(
    settingsPath,
    `${JSON.stringify(buildGeminiSettings({ nodePath: options.nodePath, pluginRoot: options.pluginRoot, selectedAuthType }), null, 2)}\n`,
    { encoding: 'utf8', mode: 0o600 },
  );
  chmodPrivateFile(settingsPath);
  return geminiHome;
}

export function geminiHasLoginMaterial(geminiHome: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim() || env.GOOGLE_GENAI_USE_VERTEXAI === 'true') {
    return true;
  }
  const settingsDir = geminiSettingsDir(geminiHome);
  return GEMINI_AUTH_FILES.some((name) => existsSync(join(settingsDir, name)));
}
