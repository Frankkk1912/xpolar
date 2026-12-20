#!/usr/bin/env node
import { startHelper } from './helper.js';
import { helperLog } from './log.js';

async function main(): Promise<void> {
  const helper = await startHelper();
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
