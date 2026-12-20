import { redactSecrets } from './redact.js';

export function helperLog(message: string, secrets: string[] = []): void {
  process.stderr.write(`[xpolar-agent-chat] ${redactSecrets(message, secrets)}\n`);
}
