import { readFileSync } from 'node:fs';
import { settingsFilePath } from './paths.js';

export interface HelperSettings {
  claude_path?: string;
  codex_path?: string;
}

export function readHelperSettings(dataDir: string): HelperSettings {
  try {
    const parsed = JSON.parse(readFileSync(settingsFilePath(dataDir), 'utf8')) as HelperSettings;
    return {
      claude_path: typeof parsed.claude_path === 'string' ? parsed.claude_path : undefined,
      codex_path: typeof parsed.codex_path === 'string' ? parsed.codex_path : undefined,
    };
  } catch {
    return {};
  }
}
