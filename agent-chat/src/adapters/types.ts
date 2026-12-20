import type { ChildProcess } from 'node:child_process';
import type { AgentId } from '../discovery.js';
import type { TurnContext } from '../prompt.js';

export interface AuthStatus {
  logged_in: boolean;
  method: string | null;
}

export interface DetectResult {
  cli_found: boolean;
  path: string | null;
  version: string | null;
}

export type AdapterEvent =
  | { type: 'status'; message: string }
  | { type: 'token'; text: string }
  | { type: 'tool'; name: string; server?: string }
  | { type: 'error'; code: string; message: string }
  | { type: 'final'; text: string; structured?: unknown };

export interface TurnHandle {
  id: string;
  child: ChildProcess | null;
  cancel: () => void;
}

export interface StartTurnOptions {
  turnId: string;
  context: TurnContext;
  sessionDir: string;
  pluginRoot: string;
  nodePath: string;
  timeoutMs: number;
  firstTokenTimeoutMs: number;
  onEvent: (event: AdapterEvent) => void;
}

export interface AgentAdapter {
  id: AgentId;
  detect: () => Promise<DetectResult>;
  authStatus: () => Promise<AuthStatus>;
  startTurn: (options: StartTurnOptions) => Promise<{ finalText: string; structured?: unknown }>;
  cancel: () => void;
}
