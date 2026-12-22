#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { ensureHelper } from './ensure.js';
import { startHelper } from './helper.js';
import { helperLog } from './log.js';

function wantsEnsure(argv = process.argv): boolean {
  return argv.includes('--ensure');
}

async function main(): Promise<void> {
  if (wantsEnsure() && process.env.AGENT_CHAT_HELPER_CHILD !== '1') {
    const result = await ensureHelper({ entry: fileURLToPath(import.meta.url) });
    if (!result.ok) {
      helperLog(`ensure failed: ${result.reason ?? 'unknown'}`);
      process.exit(result.reason === 'node_missing' ? 2 : 1);
    }
    process.exit(0);
  }

  let helper;
  try {
    helper = await startHelper();
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'helper_locked' || code === 'helper_stale') {
      helperLog(code === 'helper_stale' ? 'a different helper build is running; exiting' : 'another helper is starting; exiting');
      process.exit(code === 'helper_stale' ? 1 : 0);
    }
    throw error;
  }
  if (helper.alreadyRunning) {
    helperLog('helper already running');
    process.exit(0);
  }
  const shutdown = async () => {
    helperLog('shutting down');
    await helper.close();
    process.exit(0);
  };
  process.on('SIGINT', () => {
    void shutdown();
  });
  process.on('SIGTERM', () => {
    void shutdown();
  });
}

main().catch((error) => {
  helperLog(`FATAL ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  process.exit(1);
});
