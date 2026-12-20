import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

export class CliHomeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliHomeError';
  }
}

function resolvedOrSelf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

export function assertDedicatedCliHome(options: {
  dedicated: string;
  forbidden: string[];
  label: string;
  home?: string;
}): void {
  const home = options.home ?? homedir();
  if (!existsSync(options.dedicated)) {
    throw new CliHomeError(`dedicated ${options.label} is missing`);
  }
  const stat = lstatSync(options.dedicated);
  if (stat.isSymbolicLink()) {
    throw new CliHomeError(`dedicated ${options.label} must not be a symlink`);
  }
  const dedicated = resolvedOrSelf(options.dedicated);
  for (const forbidden of options.forbidden) {
    if (dedicated === resolvedOrSelf(forbidden)) {
      throw new CliHomeError(`refusing to use the default ${options.label}`);
    }
  }
  if (dedicated === resolvedOrSelf(home)) {
    throw new CliHomeError(`dedicated ${options.label} must not be the user home directory`);
  }
}
