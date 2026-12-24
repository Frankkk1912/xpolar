#!/usr/bin/env node
import {createRequire as __ai4sCreateRequire} from 'node:module'; const require = __ai4sCreateRequire(import.meta.url);
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/index.ts
import { fileURLToPath as fileURLToPath3 } from "node:url";

// src/ensure.ts
import { spawn } from "node:child_process";
import { existsSync as existsSync4, readFileSync as readFileSync4 } from "node:fs";
import { fileURLToPath } from "node:url";

// src/helper-build.ts
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
function hashHelperSource(contents) {
  return createHash("sha256").update(contents).digest("hex");
}
function helperBuildIdFromArgv(argv = process.argv, cwd = process.cwd()) {
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith("-")) continue;
    const path = resolve(cwd, arg);
    try {
      if (existsSync(path) && statSync(path).isFile()) return hashHelperSource(readFileSync(path));
    } catch {
    }
  }
  return "";
}
function helperBuildIdForEntry(entry) {
  try {
    return hashHelperSource(readFileSync(entry));
  } catch {
    return helperBuildIdFromArgv();
  }
}

// src/redact.ts
var TOKENISH = /(bearer\s+)[a-z0-9._\-]+/gi;
var HEX_TOKEN = /\b[a-f0-9]{32,}\b/gi;
function redactSecrets(value, extra = []) {
  let out = value.replace(TOKENISH, "$1[redacted]").replace(HEX_TOKEN, "[redacted]");
  for (const secret of extra) {
    if (secret && secret.length >= 8) out = out.split(secret).join("[redacted]");
  }
  return out;
}

// src/log.ts
function helperLog(message, secrets = []) {
  process.stderr.write(`[xpolar-agent-chat] ${redactSecrets(message, secrets)}
`);
}

// src/paths.ts
import { homedir } from "node:os";
import { posix, win32 } from "node:path";
function defaultDataDir(env = process.env, platform = process.platform, home = homedir()) {
  if (env.LITERATURE_ZOTERO_MCP_DATA_DIR) return env.LITERATURE_ZOTERO_MCP_DATA_DIR;
  if (env.ZOTEUS_DATA_DIR) return env.ZOTEUS_DATA_DIR;
  const platformPath = platform === "win32" ? win32 : posix;
  if (platform === "win32") {
    const appData = env.APPDATA?.trim() || platformPath.join(home, "AppData", "Roaming");
    return platformPath.join(appData, "literature-zotero-mcp");
  }
  if (platform === "darwin") {
    return platformPath.join(home, "Library", "Application Support", "literature-zotero-mcp");
  }
  return platformPath.join(env.XDG_DATA_HOME ?? platformPath.join(home, ".local", "share"), "literature-zotero-mcp");
}
function agentChatDir(dataDir, platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(dataDir, "agent-chat");
}
function pairingFilePath(dataDir, platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), "helper.json");
}
function settingsFilePath(dataDir, platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), "settings.json");
}
function sessionsDir(dataDir, platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), "sessions");
}
function dedicatedCodexHome(dataDir, platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), "codex-home");
}
function defaultCodexHome(home = homedir(), platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(home, ".codex");
}
function dedicatedGrokHome(dataDir, platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), "grok-home");
}
function defaultGrokHome(home = homedir(), platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(home, ".grok");
}
function dedicatedCursorConfigDir(dataDir, platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), "cursor-config");
}
function defaultCursorConfigDir(home = homedir(), platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(home, ".cursor");
}
function dedicatedGeminiHome(dataDir, platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(agentChatDir(dataDir, platform), "gemini-home");
}
function defaultGeminiDir(home = homedir(), platform = process.platform) {
  const platformPath = platform === "win32" ? win32 : posix;
  return platformPath.join(home, ".gemini");
}

// src/pairing.ts
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync as readFileSync2, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// src/fs-private.ts
import { chmodSync, mkdirSync } from "node:fs";
function ensurePrivateDir(path) {
  mkdirSync(path, { recursive: true, mode: 448 });
  try {
    chmodSync(path, 448);
  } catch {
  }
}
function chmodPrivateFile(path) {
  try {
    chmodSync(path, 384);
  } catch {
  }
}

// src/version.ts
var HELPER_VERSION = "0.14.1";
var MCP_SERVER_ID = "ai4s-literature-zotero";

// src/pairing.ts
function createPairingToken() {
  return randomBytes(32).toString("hex");
}
function writePairingFile(dataDir, record) {
  const path = pairingFilePath(dataDir);
  ensurePrivateDir(dirname(path));
  writeFileSync(path, `${JSON.stringify(record, null, 2)}
`, { encoding: "utf8", mode: 384 });
  chmodPrivateFile(path);
  return path;
}
function readPairingFile(dataDir) {
  try {
    const parsed = JSON.parse(readFileSync2(pairingFilePath(dataDir), "utf8"));
    if (typeof parsed.port !== "number" || typeof parsed.token !== "string" || !parsed.token) return null;
    return {
      port: parsed.port,
      token: parsed.token,
      pid: typeof parsed.pid === "number" ? parsed.pid : 0,
      helper_version: typeof parsed.helper_version === "string" ? parsed.helper_version : HELPER_VERSION,
      helper_build: typeof parsed.helper_build === "string" ? parsed.helper_build : ""
    };
  } catch {
    return null;
  }
}
function tokensEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
function extractBearer(header) {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

// src/instance-lock.ts
import { closeSync, existsSync as existsSync2, openSync, readFileSync as readFileSync3, renameSync, unlinkSync, writeFileSync as writeFileSync2 } from "node:fs";
import { join } from "node:path";
function lockFilePath(dataDir, platform = process.platform) {
  return join(agentChatDir(dataDir, platform), "helper.lock");
}
function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
function readLockRaw(path) {
  try {
    return readFileSync3(path, "utf8");
  } catch {
    return null;
  }
}
function readLockPid(path) {
  const raw = readLockRaw(path);
  if (raw == null) return null;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed.pid === "number" ? parsed.pid : null;
  } catch {
    return null;
  }
}
function removeStaleLock(path, expectedRaw) {
  const current = readLockRaw(path);
  if (current == null || current !== expectedRaw) return false;
  const tomb = `${path}.${process.pid}.${Date.now()}.stale`;
  try {
    renameSync(path, tomb);
  } catch {
    return false;
  }
  const moved = readLockRaw(tomb);
  if (moved !== expectedRaw) {
    try {
      if (!existsSync2(path)) renameSync(tomb, path);
    } catch {
    }
    return false;
  }
  try {
    unlinkSync(tomb);
  } catch {
  }
  return true;
}
function acquireInstanceLock(dataDir) {
  const dir = agentChatDir(dataDir);
  ensurePrivateDir(dir);
  const path = lockFilePath(dataDir);
  const release = () => {
    try {
      const current = readLockPid(path);
      if (current === process.pid) unlinkSync(path);
    } catch {
    }
  };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const fd = openSync(path, "wx");
      try {
        writeFileSync2(fd, `${JSON.stringify({ pid: process.pid, started_at: (/* @__PURE__ */ new Date()).toISOString() })}
`);
      } finally {
        closeSync(fd);
      }
      chmodPrivateFile(path);
      return { acquired: true, path, pid: process.pid, release };
    } catch (error) {
      const code = error.code;
      if (code !== "EEXIST") throw error;
      const raw = readLockRaw(path);
      const holder2 = raw == null ? null : readLockPid(path);
      if (holder2 && pidAlive(holder2)) {
        return { acquired: false, path, pid: holder2, release: () => {
        } };
      }
      if (raw == null) continue;
      removeStaleLock(path, raw);
    }
  }
  const holder = existsSync2(path) ? readLockPid(path) : null;
  return { acquired: false, path, pid: holder, release: () => {
  } };
}
async function stopHelperProcess(pid, timeoutMs = 5e3) {
  if (!pidAlive(pid)) return;
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return;
  }
  const started = Date.now();
  while (pidAlive(pid) && Date.now() - started < timeoutMs) {
    await new Promise((resolve6) => setTimeout(resolve6, 50));
  }
  if (pidAlive(pid)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
    }
  }
}
async function helperHealthOk(dataDir, fetchFn = fetch) {
  const pairing = readPairingFile(dataDir);
  if (!pairing) return false;
  if (pairing.pid && !pidAlive(pairing.pid)) return false;
  try {
    const response = await fetchFn(`http://127.0.0.1:${pairing.port}/v1/health`, {
      method: "GET",
      headers: {
        authorization: `Bearer ${pairing.token}`,
        "x-xpolar-helper-token": pairing.token
      }
    });
    return response.ok;
  } catch {
    return false;
  }
}

// src/gui-path.ts
import { spawnSync } from "node:child_process";
import { existsSync as existsSync3, readdirSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { posix as posix2, win32 as win322 } from "node:path";
function pathApi(platform) {
  return platform === "win32" ? win322 : posix2;
}
function pathDelimiter(platform) {
  return platform === "win32" ? ";" : ":";
}
function listNames(dir, readdir2) {
  try {
    return readdir2 ? readdir2(dir) : readdirSync(dir);
  } catch {
    return [];
  }
}
function versionBins(root, suffix, platform, readdir2) {
  const joinPath = pathApi(platform).join;
  const dirs = [];
  for (const name of listNames(root, readdir2)) {
    dirs.push(joinPath(root, name, ...suffix));
  }
  return dirs;
}
function guiBinDirs(env = process.env, platform = process.platform, home = homedir2(), readdir2) {
  const joinPath = pathApi(platform).join;
  if (platform === "win32") {
    const appData = env.APPDATA?.trim() || joinPath(home, "AppData", "Roaming");
    const local = env.LOCALAPPDATA?.trim() || joinPath(home, "AppData", "Local");
    const programFiles = env.ProgramFiles?.trim() || "C:\\Program Files";
    const dirs2 = [
      joinPath(programFiles, "nodejs"),
      joinPath(local, "Programs", "nodejs"),
      joinPath(appData, "npm"),
      joinPath(local, "npm"),
      joinPath(home, "scoop", "shims"),
      joinPath(local, "Microsoft", "WinGet", "Links"),
      joinPath(home, ".local", "bin"),
      joinPath(home, ".grok", "bin"),
      joinPath(local, "Programs", "claude"),
      joinPath(local, "Programs", "codex"),
      joinPath(local, "Programs", "cursor"),
      joinPath(local, "AnthropicClaude"),
      joinPath(home, ".volta", "bin"),
      joinPath(local, "fnm_multishells")
    ];
    if (env.NVM_SYMLINK?.trim()) dirs2.push(env.NVM_SYMLINK.trim());
    if (env.NVM_HOME?.trim()) dirs2.push(env.NVM_HOME.trim());
    if (env.FNM_DIR?.trim()) dirs2.push(joinPath(env.FNM_DIR.trim(), "aliases", "default", "bin"));
    dirs2.push(...versionBins(joinPath(appData, "nvm"), [], platform, readdir2));
    return dirs2;
  }
  const dirs = [
    joinPath(home, ".local", "bin"),
    "/usr/local/bin",
    "/opt/homebrew/bin",
    "/opt/homebrew/sbin",
    joinPath(home, ".npm-global", "bin"),
    joinPath(home, "n", "bin"),
    joinPath(home, ".claude", "local"),
    joinPath(home, ".grok", "bin"),
    joinPath(home, ".volta", "bin"),
    joinPath(home, ".asdf", "shims"),
    joinPath(home, ".local", "share", "mise", "shims"),
    joinPath(home, ".local", "share", "pnpm"),
    joinPath(home, "Library", "pnpm"),
    joinPath(home, ".fnm", "aliases", "default", "bin"),
    joinPath(home, ".local", "share", "fnm", "aliases", "default", "bin")
  ];
  dirs.push(...versionBins(joinPath(home, ".nvm", "versions", "node"), ["bin"], platform, readdir2));
  dirs.push(...versionBins(joinPath(home, ".local", "share", "fnm", "node-versions"), ["installation", "bin"], platform, readdir2));
  dirs.push(...versionBins(joinPath(home, ".fnm", "node-versions"), ["installation", "bin"], platform, readdir2));
  return dirs;
}
function mergePath(parts, platform) {
  const delim = pathDelimiter(platform);
  const seen = /* @__PURE__ */ new Set();
  const merged = [];
  for (const dir of parts) {
    const value = dir.trim();
    if (!value) continue;
    const key = platform === "win32" ? value.toLowerCase() : value;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(value);
  }
  return merged.join(delim);
}
function probeLoginShellPath(env = process.env, platform = process.platform) {
  if (platform === "win32") return probeWindowsUserPath(env);
  const shell = (env.SHELL && existsSync3(env.SHELL) ? env.SHELL : null) || (platform === "darwin" ? "/bin/zsh" : "/bin/bash");
  try {
    const result = spawnSync(shell, ["-lc", 'printf %s "$PATH"'], {
      encoding: "utf8",
      timeout: 2500,
      windowsHide: true,
      env: { ...env, PATH: env.PATH || "/usr/bin:/bin" }
    });
    if (result.status !== 0) return null;
    const value = (result.stdout || "").trim();
    return value || null;
  } catch {
    return null;
  }
}
function expandWindowsPath(value, env = process.env) {
  return value.replace(/%([^%]+)%/g, (token, name) => {
    const direct = env[name];
    if (direct) return direct;
    const found = Object.keys(env).find((key) => key.toLowerCase() === name.toLowerCase());
    return found && env[found] ? String(env[found]) : token;
  });
}
function probeWindowsUserPath(env = process.env) {
  try {
    const result = spawnSync("reg", ["query", "HKCU\\Environment", "/v", "Path"], {
      encoding: "utf8",
      timeout: 2500,
      windowsHide: true
    });
    if (result.status !== 0) return null;
    const match = /Path\s+REG_(?:EXPAND_)?SZ\s+(.+)$/im.exec(result.stdout || "");
    const raw = match?.[1]?.trim() || "";
    return raw ? expandWindowsPath(raw, env) : null;
  } catch {
    return null;
  }
}
function resolveGuiPath(options = {}) {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const home = options.home ?? homedir2();
  const delim = pathDelimiter(platform);
  const current = (env.PATH ?? env.Path ?? "").split(delim).filter(Boolean);
  const probed = options.loginPath !== void 0 ? options.loginPath : options.probeUserPath === false ? null : probeLoginShellPath(env, platform);
  const login = probed ? probed.split(delim).filter(Boolean) : [];
  return mergePath([...current, ...login, ...guiBinDirs(env, platform, home, options.readdir)], platform);
}
function applyGuiPath(env = process.env, options = {}) {
  const resolved = resolveGuiPath({ ...options, env });
  env.PATH = resolved;
  if ((options.platform ?? process.platform) === "win32") env.Path = resolved;
  return resolved;
}

// src/ensure.ts
var ENSURE_TIMEOUT_MS = 15e3;
async function waitForHelper(dataDir, timeoutMs = ENSURE_TIMEOUT_MS, expectedBuild = "") {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await helperHealthOk(dataDir) && (!expectedBuild || runningHelperMatches(dataDir, expectedBuild))) return true;
    await new Promise((resolve6) => setTimeout(resolve6, 150));
  }
  return await helperHealthOk(dataDir) && (!expectedBuild || runningHelperMatches(dataDir, expectedBuild));
}
function helperLockHeld(dataDir) {
  const path = lockFilePath(dataDir);
  if (!existsSync4(path)) return false;
  try {
    const parsed = JSON.parse(readFileSync4(path, "utf8"));
    return typeof parsed.pid === "number" && pidAlive(parsed.pid);
  } catch {
    return existsSync4(path);
  }
}
async function waitUntilHelperReleased(dataDir, pid, timeoutMs = 8e3) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const pidGone2 = !pid || !pidAlive(pid);
    if (pidGone2 && !helperLockHeld(dataDir) && !await helperHealthOk(dataDir)) return true;
    await new Promise((resolve6) => setTimeout(resolve6, 50));
  }
  const pidGone = !pid || !pidAlive(pid);
  return pidGone && !helperLockHeld(dataDir) && !await helperHealthOk(dataDir);
}
function runningHelperMatches(dataDir, expectedBuild) {
  const pairing = readPairingFile(dataDir);
  if (!pairing) return false;
  if (pairing.helper_version !== HELPER_VERSION) return false;
  if (!expectedBuild || pairing.helper_build !== expectedBuild) return false;
  return true;
}
async function replaceStaleHelper(dataDir, expectedBuild) {
  if (!await helperHealthOk(dataDir)) return false;
  if (runningHelperMatches(dataDir, expectedBuild)) return true;
  const pairing = readPairingFile(dataDir);
  helperLog("running helper does not match this bundle; replacing it");
  if (pairing?.pid && pidAlive(pairing.pid)) await stopHelperProcess(pairing.pid);
  await waitUntilHelperReleased(dataDir, pairing?.pid ?? null);
  return false;
}
async function ensureHelper(options = {}) {
  const env = options.env ?? process.env;
  applyGuiPath(env, { probeUserPath: env.AGENT_CHAT_SKIP_LOGIN_PATH !== "1" });
  const dataDir = options.dataDir ?? defaultDataDir(env);
  const entry = options.entry ?? fileURLToPath(import.meta.url);
  const expectedBuild = helperBuildIdForEntry(entry);
  if (await replaceStaleHelper(dataDir, expectedBuild)) {
    return { ok: true, alreadyRunning: true };
  }
  const nodePath = process.execPath;
  if (!nodePath || !existsSync4(nodePath)) {
    return { ok: false, alreadyRunning: false, reason: "node_missing", nodePath: null };
  }
  if (options.spawnDetached !== false && env.AGENT_CHAT_HELPER_CHILD !== "1") {
    const child = spawn(nodePath, [...process.execArgv, entry], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: {
        ...env,
        AGENT_CHAT_HELPER_CHILD: "1",
        AGENT_CHAT_NODE_PATH: nodePath,
        LITERATURE_ZOTERO_MCP_DATA_DIR: env.LITERATURE_ZOTERO_MCP_DATA_DIR || dataDir
      }
    });
    child.unref();
    helperLog(`ensure spawned helper pid ${child.pid ?? "unknown"}`);
  }
  const ready = await waitForHelper(dataDir, options.timeoutMs ?? ENSURE_TIMEOUT_MS, expectedBuild);
  if (ready) return { ok: true, alreadyRunning: false, nodePath };
  if (helperLockHeld(dataDir)) {
    await waitUntilHelperReleased(dataDir, readPairingFile(dataDir)?.pid ?? null);
    if (options.spawnDetached !== false && env.AGENT_CHAT_HELPER_CHILD !== "1" && !await helperHealthOk(dataDir)) {
      const child = spawn(nodePath, [...process.execArgv, entry], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env: {
          ...env,
          AGENT_CHAT_HELPER_CHILD: "1",
          AGENT_CHAT_NODE_PATH: nodePath,
          LITERATURE_ZOTERO_MCP_DATA_DIR: env.LITERATURE_ZOTERO_MCP_DATA_DIR || dataDir
        }
      });
      child.unref();
    }
    const retried = await waitForHelper(dataDir, options.timeoutMs ?? ENSURE_TIMEOUT_MS, expectedBuild);
    if (retried) return { ok: true, alreadyRunning: false, nodePath };
  }
  return { ok: false, alreadyRunning: false, reason: "start_timeout", nodePath };
}

// src/helper.ts
import { unlinkSync as unlinkSync4 } from "node:fs";

// src/adapters/agent.ts
import { writeFileSync as writeFileSync6 } from "node:fs";
import { join as join6 } from "node:path";

// node_modules/zod/v3/external.js
var external_exports = {};
__export(external_exports, {
  BRAND: () => BRAND,
  DIRTY: () => DIRTY,
  EMPTY_PATH: () => EMPTY_PATH,
  INVALID: () => INVALID,
  NEVER: () => NEVER,
  OK: () => OK,
  ParseStatus: () => ParseStatus,
  Schema: () => ZodType,
  ZodAny: () => ZodAny,
  ZodArray: () => ZodArray,
  ZodBigInt: () => ZodBigInt,
  ZodBoolean: () => ZodBoolean,
  ZodBranded: () => ZodBranded,
  ZodCatch: () => ZodCatch,
  ZodDate: () => ZodDate,
  ZodDefault: () => ZodDefault,
  ZodDiscriminatedUnion: () => ZodDiscriminatedUnion,
  ZodEffects: () => ZodEffects,
  ZodEnum: () => ZodEnum,
  ZodError: () => ZodError,
  ZodFirstPartyTypeKind: () => ZodFirstPartyTypeKind,
  ZodFunction: () => ZodFunction,
  ZodIntersection: () => ZodIntersection,
  ZodIssueCode: () => ZodIssueCode,
  ZodLazy: () => ZodLazy,
  ZodLiteral: () => ZodLiteral,
  ZodMap: () => ZodMap,
  ZodNaN: () => ZodNaN,
  ZodNativeEnum: () => ZodNativeEnum,
  ZodNever: () => ZodNever,
  ZodNull: () => ZodNull,
  ZodNullable: () => ZodNullable,
  ZodNumber: () => ZodNumber,
  ZodObject: () => ZodObject,
  ZodOptional: () => ZodOptional,
  ZodParsedType: () => ZodParsedType,
  ZodPipeline: () => ZodPipeline,
  ZodPromise: () => ZodPromise,
  ZodReadonly: () => ZodReadonly,
  ZodRecord: () => ZodRecord,
  ZodSchema: () => ZodType,
  ZodSet: () => ZodSet,
  ZodString: () => ZodString,
  ZodSymbol: () => ZodSymbol,
  ZodTransformer: () => ZodEffects,
  ZodTuple: () => ZodTuple,
  ZodType: () => ZodType,
  ZodUndefined: () => ZodUndefined,
  ZodUnion: () => ZodUnion,
  ZodUnknown: () => ZodUnknown,
  ZodVoid: () => ZodVoid,
  addIssueToContext: () => addIssueToContext,
  any: () => anyType,
  array: () => arrayType,
  bigint: () => bigIntType,
  boolean: () => booleanType,
  coerce: () => coerce,
  custom: () => custom,
  date: () => dateType,
  datetimeRegex: () => datetimeRegex,
  defaultErrorMap: () => en_default,
  discriminatedUnion: () => discriminatedUnionType,
  effect: () => effectsType,
  enum: () => enumType,
  function: () => functionType,
  getErrorMap: () => getErrorMap,
  getParsedType: () => getParsedType,
  instanceof: () => instanceOfType,
  intersection: () => intersectionType,
  isAborted: () => isAborted,
  isAsync: () => isAsync,
  isDirty: () => isDirty,
  isValid: () => isValid,
  late: () => late,
  lazy: () => lazyType,
  literal: () => literalType,
  makeIssue: () => makeIssue,
  map: () => mapType,
  nan: () => nanType,
  nativeEnum: () => nativeEnumType,
  never: () => neverType,
  null: () => nullType,
  nullable: () => nullableType,
  number: () => numberType,
  object: () => objectType,
  objectUtil: () => objectUtil,
  oboolean: () => oboolean,
  onumber: () => onumber,
  optional: () => optionalType,
  ostring: () => ostring,
  pipeline: () => pipelineType,
  preprocess: () => preprocessType,
  promise: () => promiseType,
  quotelessJson: () => quotelessJson,
  record: () => recordType,
  set: () => setType,
  setErrorMap: () => setErrorMap,
  strictObject: () => strictObjectType,
  string: () => stringType,
  symbol: () => symbolType,
  transformer: () => effectsType,
  tuple: () => tupleType,
  undefined: () => undefinedType,
  union: () => unionType,
  unknown: () => unknownType,
  util: () => util,
  void: () => voidType
});

// node_modules/zod/v3/helpers/util.js
var util;
(function(util2) {
  util2.assertEqual = (_) => {
  };
  function assertIs(_arg) {
  }
  util2.assertIs = assertIs;
  function assertNever(_x) {
    throw new Error();
  }
  util2.assertNever = assertNever;
  util2.arrayToEnum = (items) => {
    const obj = {};
    for (const item of items) {
      obj[item] = item;
    }
    return obj;
  };
  util2.getValidEnumValues = (obj) => {
    const validKeys = util2.objectKeys(obj).filter((k) => typeof obj[obj[k]] !== "number");
    const filtered = {};
    for (const k of validKeys) {
      filtered[k] = obj[k];
    }
    return util2.objectValues(filtered);
  };
  util2.objectValues = (obj) => {
    return util2.objectKeys(obj).map(function(e) {
      return obj[e];
    });
  };
  util2.objectKeys = typeof Object.keys === "function" ? (obj) => Object.keys(obj) : (object) => {
    const keys = [];
    for (const key in object) {
      if (Object.prototype.hasOwnProperty.call(object, key)) {
        keys.push(key);
      }
    }
    return keys;
  };
  util2.find = (arr, checker) => {
    for (const item of arr) {
      if (checker(item))
        return item;
    }
    return void 0;
  };
  util2.isInteger = typeof Number.isInteger === "function" ? (val) => Number.isInteger(val) : (val) => typeof val === "number" && Number.isFinite(val) && Math.floor(val) === val;
  function joinValues(array, separator = " | ") {
    return array.map((val) => typeof val === "string" ? `'${val}'` : val).join(separator);
  }
  util2.joinValues = joinValues;
  util2.jsonStringifyReplacer = (_, value) => {
    if (typeof value === "bigint") {
      return value.toString();
    }
    return value;
  };
})(util || (util = {}));
var objectUtil;
(function(objectUtil2) {
  objectUtil2.mergeShapes = (first, second) => {
    return {
      ...first,
      ...second
      // second overwrites first
    };
  };
})(objectUtil || (objectUtil = {}));
var ZodParsedType = util.arrayToEnum([
  "string",
  "nan",
  "number",
  "integer",
  "float",
  "boolean",
  "date",
  "bigint",
  "symbol",
  "function",
  "undefined",
  "null",
  "array",
  "object",
  "unknown",
  "promise",
  "void",
  "never",
  "map",
  "set"
]);
var getParsedType = (data) => {
  const t = typeof data;
  switch (t) {
    case "undefined":
      return ZodParsedType.undefined;
    case "string":
      return ZodParsedType.string;
    case "number":
      return Number.isNaN(data) ? ZodParsedType.nan : ZodParsedType.number;
    case "boolean":
      return ZodParsedType.boolean;
    case "function":
      return ZodParsedType.function;
    case "bigint":
      return ZodParsedType.bigint;
    case "symbol":
      return ZodParsedType.symbol;
    case "object":
      if (Array.isArray(data)) {
        return ZodParsedType.array;
      }
      if (data === null) {
        return ZodParsedType.null;
      }
      if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
        return ZodParsedType.promise;
      }
      if (typeof Map !== "undefined" && data instanceof Map) {
        return ZodParsedType.map;
      }
      if (typeof Set !== "undefined" && data instanceof Set) {
        return ZodParsedType.set;
      }
      if (typeof Date !== "undefined" && data instanceof Date) {
        return ZodParsedType.date;
      }
      return ZodParsedType.object;
    default:
      return ZodParsedType.unknown;
  }
};

// node_modules/zod/v3/ZodError.js
var ZodIssueCode = util.arrayToEnum([
  "invalid_type",
  "invalid_literal",
  "custom",
  "invalid_union",
  "invalid_union_discriminator",
  "invalid_enum_value",
  "unrecognized_keys",
  "invalid_arguments",
  "invalid_return_type",
  "invalid_date",
  "invalid_string",
  "too_small",
  "too_big",
  "invalid_intersection_types",
  "not_multiple_of",
  "not_finite"
]);
var quotelessJson = (obj) => {
  const json = JSON.stringify(obj, null, 2);
  return json.replace(/"([^"]+)":/g, "$1:");
};
var ZodError = class _ZodError extends Error {
  get errors() {
    return this.issues;
  }
  constructor(issues) {
    super();
    this.issues = [];
    this.addIssue = (sub) => {
      this.issues = [...this.issues, sub];
    };
    this.addIssues = (subs = []) => {
      this.issues = [...this.issues, ...subs];
    };
    const actualProto = new.target.prototype;
    if (Object.setPrototypeOf) {
      Object.setPrototypeOf(this, actualProto);
    } else {
      this.__proto__ = actualProto;
    }
    this.name = "ZodError";
    this.issues = issues;
  }
  format(_mapper) {
    const mapper = _mapper || function(issue) {
      return issue.message;
    };
    const fieldErrors = { _errors: [] };
    const processError = (error) => {
      for (const issue of error.issues) {
        if (issue.code === "invalid_union") {
          issue.unionErrors.map(processError);
        } else if (issue.code === "invalid_return_type") {
          processError(issue.returnTypeError);
        } else if (issue.code === "invalid_arguments") {
          processError(issue.argumentsError);
        } else if (issue.path.length === 0) {
          fieldErrors._errors.push(mapper(issue));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < issue.path.length) {
            const el = issue.path[i];
            const terminal = i === issue.path.length - 1;
            if (!terminal) {
              curr[el] = curr[el] || { _errors: [] };
            } else {
              curr[el] = curr[el] || { _errors: [] };
              curr[el]._errors.push(mapper(issue));
            }
            curr = curr[el];
            i++;
          }
        }
      }
    };
    processError(this);
    return fieldErrors;
  }
  static assert(value) {
    if (!(value instanceof _ZodError)) {
      throw new Error(`Not a ZodError: ${value}`);
    }
  }
  toString() {
    return this.message;
  }
  get message() {
    return JSON.stringify(this.issues, util.jsonStringifyReplacer, 2);
  }
  get isEmpty() {
    return this.issues.length === 0;
  }
  flatten(mapper = (issue) => issue.message) {
    const fieldErrors = {};
    const formErrors = [];
    for (const sub of this.issues) {
      if (sub.path.length > 0) {
        const firstEl = sub.path[0];
        fieldErrors[firstEl] = fieldErrors[firstEl] || [];
        fieldErrors[firstEl].push(mapper(sub));
      } else {
        formErrors.push(mapper(sub));
      }
    }
    return { formErrors, fieldErrors };
  }
  get formErrors() {
    return this.flatten();
  }
};
ZodError.create = (issues) => {
  const error = new ZodError(issues);
  return error;
};

// node_modules/zod/v3/locales/en.js
var errorMap = (issue, _ctx) => {
  let message;
  switch (issue.code) {
    case ZodIssueCode.invalid_type:
      if (issue.received === ZodParsedType.undefined) {
        message = "Required";
      } else {
        message = `Expected ${issue.expected}, received ${issue.received}`;
      }
      break;
    case ZodIssueCode.invalid_literal:
      message = `Invalid literal value, expected ${JSON.stringify(issue.expected, util.jsonStringifyReplacer)}`;
      break;
    case ZodIssueCode.unrecognized_keys:
      message = `Unrecognized key(s) in object: ${util.joinValues(issue.keys, ", ")}`;
      break;
    case ZodIssueCode.invalid_union:
      message = `Invalid input`;
      break;
    case ZodIssueCode.invalid_union_discriminator:
      message = `Invalid discriminator value. Expected ${util.joinValues(issue.options)}`;
      break;
    case ZodIssueCode.invalid_enum_value:
      message = `Invalid enum value. Expected ${util.joinValues(issue.options)}, received '${issue.received}'`;
      break;
    case ZodIssueCode.invalid_arguments:
      message = `Invalid function arguments`;
      break;
    case ZodIssueCode.invalid_return_type:
      message = `Invalid function return type`;
      break;
    case ZodIssueCode.invalid_date:
      message = `Invalid date`;
      break;
    case ZodIssueCode.invalid_string:
      if (typeof issue.validation === "object") {
        if ("includes" in issue.validation) {
          message = `Invalid input: must include "${issue.validation.includes}"`;
          if (typeof issue.validation.position === "number") {
            message = `${message} at one or more positions greater than or equal to ${issue.validation.position}`;
          }
        } else if ("startsWith" in issue.validation) {
          message = `Invalid input: must start with "${issue.validation.startsWith}"`;
        } else if ("endsWith" in issue.validation) {
          message = `Invalid input: must end with "${issue.validation.endsWith}"`;
        } else {
          util.assertNever(issue.validation);
        }
      } else if (issue.validation !== "regex") {
        message = `Invalid ${issue.validation}`;
      } else {
        message = "Invalid";
      }
      break;
    case ZodIssueCode.too_small:
      if (issue.type === "array")
        message = `Array must contain ${issue.exact ? "exactly" : issue.inclusive ? `at least` : `more than`} ${issue.minimum} element(s)`;
      else if (issue.type === "string")
        message = `String must contain ${issue.exact ? "exactly" : issue.inclusive ? `at least` : `over`} ${issue.minimum} character(s)`;
      else if (issue.type === "number")
        message = `Number must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${issue.minimum}`;
      else if (issue.type === "bigint")
        message = `Number must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${issue.minimum}`;
      else if (issue.type === "date")
        message = `Date must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${new Date(Number(issue.minimum))}`;
      else
        message = "Invalid input";
      break;
    case ZodIssueCode.too_big:
      if (issue.type === "array")
        message = `Array must contain ${issue.exact ? `exactly` : issue.inclusive ? `at most` : `less than`} ${issue.maximum} element(s)`;
      else if (issue.type === "string")
        message = `String must contain ${issue.exact ? `exactly` : issue.inclusive ? `at most` : `under`} ${issue.maximum} character(s)`;
      else if (issue.type === "number")
        message = `Number must be ${issue.exact ? `exactly` : issue.inclusive ? `less than or equal to` : `less than`} ${issue.maximum}`;
      else if (issue.type === "bigint")
        message = `BigInt must be ${issue.exact ? `exactly` : issue.inclusive ? `less than or equal to` : `less than`} ${issue.maximum}`;
      else if (issue.type === "date")
        message = `Date must be ${issue.exact ? `exactly` : issue.inclusive ? `smaller than or equal to` : `smaller than`} ${new Date(Number(issue.maximum))}`;
      else
        message = "Invalid input";
      break;
    case ZodIssueCode.custom:
      message = `Invalid input`;
      break;
    case ZodIssueCode.invalid_intersection_types:
      message = `Intersection results could not be merged`;
      break;
    case ZodIssueCode.not_multiple_of:
      message = `Number must be a multiple of ${issue.multipleOf}`;
      break;
    case ZodIssueCode.not_finite:
      message = "Number must be finite";
      break;
    default:
      message = _ctx.defaultError;
      util.assertNever(issue);
  }
  return { message };
};
var en_default = errorMap;

// node_modules/zod/v3/errors.js
var overrideErrorMap = en_default;
function setErrorMap(map) {
  overrideErrorMap = map;
}
function getErrorMap() {
  return overrideErrorMap;
}

// node_modules/zod/v3/helpers/parseUtil.js
var makeIssue = (params) => {
  const { data, path, errorMaps, issueData } = params;
  const fullPath = [...path, ...issueData.path || []];
  const fullIssue = {
    ...issueData,
    path: fullPath
  };
  if (issueData.message !== void 0) {
    return {
      ...issueData,
      path: fullPath,
      message: issueData.message
    };
  }
  let errorMessage = "";
  const maps = errorMaps.filter((m) => !!m).slice().reverse();
  for (const map of maps) {
    errorMessage = map(fullIssue, { data, defaultError: errorMessage }).message;
  }
  return {
    ...issueData,
    path: fullPath,
    message: errorMessage
  };
};
var EMPTY_PATH = [];
function addIssueToContext(ctx, issueData) {
  const overrideMap = getErrorMap();
  const issue = makeIssue({
    issueData,
    data: ctx.data,
    path: ctx.path,
    errorMaps: [
      ctx.common.contextualErrorMap,
      // contextual error map is first priority
      ctx.schemaErrorMap,
      // then schema-bound map if available
      overrideMap,
      // then global override map
      overrideMap === en_default ? void 0 : en_default
      // then global default map
    ].filter((x) => !!x)
  });
  ctx.common.issues.push(issue);
}
var ParseStatus = class _ParseStatus {
  constructor() {
    this.value = "valid";
  }
  dirty() {
    if (this.value === "valid")
      this.value = "dirty";
  }
  abort() {
    if (this.value !== "aborted")
      this.value = "aborted";
  }
  static mergeArray(status, results) {
    const arrayValue = [];
    for (const s of results) {
      if (s.status === "aborted")
        return INVALID;
      if (s.status === "dirty")
        status.dirty();
      arrayValue.push(s.value);
    }
    return { status: status.value, value: arrayValue };
  }
  static async mergeObjectAsync(status, pairs) {
    const syncPairs = [];
    for (const pair of pairs) {
      const key = await pair.key;
      const value = await pair.value;
      syncPairs.push({
        key,
        value
      });
    }
    return _ParseStatus.mergeObjectSync(status, syncPairs);
  }
  static mergeObjectSync(status, pairs) {
    const finalObject = {};
    for (const pair of pairs) {
      const { key, value } = pair;
      if (key.status === "aborted")
        return INVALID;
      if (value.status === "aborted")
        return INVALID;
      if (key.status === "dirty")
        status.dirty();
      if (value.status === "dirty")
        status.dirty();
      if (key.value !== "__proto__" && (typeof value.value !== "undefined" || pair.alwaysSet)) {
        finalObject[key.value] = value.value;
      }
    }
    return { status: status.value, value: finalObject };
  }
};
var INVALID = Object.freeze({
  status: "aborted"
});
var DIRTY = (value) => ({ status: "dirty", value });
var OK = (value) => ({ status: "valid", value });
var isAborted = (x) => x.status === "aborted";
var isDirty = (x) => x.status === "dirty";
var isValid = (x) => x.status === "valid";
var isAsync = (x) => typeof Promise !== "undefined" && x instanceof Promise;

// node_modules/zod/v3/helpers/errorUtil.js
var errorUtil;
(function(errorUtil2) {
  errorUtil2.errToObj = (message) => typeof message === "string" ? { message } : message || {};
  errorUtil2.toString = (message) => typeof message === "string" ? message : message?.message;
})(errorUtil || (errorUtil = {}));

// node_modules/zod/v3/types.js
var ParseInputLazyPath = class {
  constructor(parent, value, path, key) {
    this._cachedPath = [];
    this.parent = parent;
    this.data = value;
    this._path = path;
    this._key = key;
  }
  get path() {
    if (!this._cachedPath.length) {
      if (Array.isArray(this._key)) {
        this._cachedPath.push(...this._path, ...this._key);
      } else {
        this._cachedPath.push(...this._path, this._key);
      }
    }
    return this._cachedPath;
  }
};
var handleResult = (ctx, result) => {
  if (isValid(result)) {
    return { success: true, data: result.value };
  } else {
    if (!ctx.common.issues.length) {
      throw new Error("Validation failed but no issues detected.");
    }
    return {
      success: false,
      get error() {
        if (this._error)
          return this._error;
        const error = new ZodError(ctx.common.issues);
        this._error = error;
        return this._error;
      }
    };
  }
};
function processCreateParams(params) {
  if (!params)
    return {};
  const { errorMap: errorMap2, invalid_type_error, required_error, description } = params;
  if (errorMap2 && (invalid_type_error || required_error)) {
    throw new Error(`Can't use "invalid_type_error" or "required_error" in conjunction with custom error map.`);
  }
  if (errorMap2)
    return { errorMap: errorMap2, description };
  const customMap = (iss, ctx) => {
    const { message } = params;
    if (iss.code === "invalid_enum_value") {
      return { message: message ?? ctx.defaultError };
    }
    if (typeof ctx.data === "undefined") {
      return { message: message ?? required_error ?? ctx.defaultError };
    }
    if (iss.code !== "invalid_type")
      return { message: ctx.defaultError };
    return { message: message ?? invalid_type_error ?? ctx.defaultError };
  };
  return { errorMap: customMap, description };
}
var ZodType = class {
  get description() {
    return this._def.description;
  }
  _getType(input) {
    return getParsedType(input.data);
  }
  _getOrReturnCtx(input, ctx) {
    return ctx || {
      common: input.parent.common,
      data: input.data,
      parsedType: getParsedType(input.data),
      schemaErrorMap: this._def.errorMap,
      path: input.path,
      parent: input.parent
    };
  }
  _processInputParams(input) {
    return {
      status: new ParseStatus(),
      ctx: {
        common: input.parent.common,
        data: input.data,
        parsedType: getParsedType(input.data),
        schemaErrorMap: this._def.errorMap,
        path: input.path,
        parent: input.parent
      }
    };
  }
  _parseSync(input) {
    const result = this._parse(input);
    if (isAsync(result)) {
      throw new Error("Synchronous parse encountered promise.");
    }
    return result;
  }
  _parseAsync(input) {
    const result = this._parse(input);
    return Promise.resolve(result);
  }
  parse(data, params) {
    const result = this.safeParse(data, params);
    if (result.success)
      return result.data;
    throw result.error;
  }
  safeParse(data, params) {
    const ctx = {
      common: {
        issues: [],
        async: params?.async ?? false,
        contextualErrorMap: params?.errorMap
      },
      path: params?.path || [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    const result = this._parseSync({ data, path: ctx.path, parent: ctx });
    return handleResult(ctx, result);
  }
  "~validate"(data) {
    const ctx = {
      common: {
        issues: [],
        async: !!this["~standard"].async
      },
      path: [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    if (!this["~standard"].async) {
      try {
        const result = this._parseSync({ data, path: [], parent: ctx });
        return isValid(result) ? {
          value: result.value
        } : {
          issues: ctx.common.issues
        };
      } catch (err) {
        if (err?.message?.toLowerCase()?.includes("encountered")) {
          this["~standard"].async = true;
        }
        ctx.common = {
          issues: [],
          async: true
        };
      }
    }
    return this._parseAsync({ data, path: [], parent: ctx }).then((result) => isValid(result) ? {
      value: result.value
    } : {
      issues: ctx.common.issues
    });
  }
  async parseAsync(data, params) {
    const result = await this.safeParseAsync(data, params);
    if (result.success)
      return result.data;
    throw result.error;
  }
  async safeParseAsync(data, params) {
    const ctx = {
      common: {
        issues: [],
        contextualErrorMap: params?.errorMap,
        async: true
      },
      path: params?.path || [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    const maybeAsyncResult = this._parse({ data, path: ctx.path, parent: ctx });
    const result = await (isAsync(maybeAsyncResult) ? maybeAsyncResult : Promise.resolve(maybeAsyncResult));
    return handleResult(ctx, result);
  }
  refine(check, message) {
    const getIssueProperties = (val) => {
      if (typeof message === "string" || typeof message === "undefined") {
        return { message };
      } else if (typeof message === "function") {
        return message(val);
      } else {
        return message;
      }
    };
    return this._refinement((val, ctx) => {
      const result = check(val);
      const setError = () => ctx.addIssue({
        code: ZodIssueCode.custom,
        ...getIssueProperties(val)
      });
      if (typeof Promise !== "undefined" && result instanceof Promise) {
        return result.then((data) => {
          if (!data) {
            setError();
            return false;
          } else {
            return true;
          }
        });
      }
      if (!result) {
        setError();
        return false;
      } else {
        return true;
      }
    });
  }
  refinement(check, refinementData) {
    return this._refinement((val, ctx) => {
      if (!check(val)) {
        ctx.addIssue(typeof refinementData === "function" ? refinementData(val, ctx) : refinementData);
        return false;
      } else {
        return true;
      }
    });
  }
  _refinement(refinement) {
    return new ZodEffects({
      schema: this,
      typeName: ZodFirstPartyTypeKind.ZodEffects,
      effect: { type: "refinement", refinement }
    });
  }
  superRefine(refinement) {
    return this._refinement(refinement);
  }
  constructor(def) {
    this.spa = this.safeParseAsync;
    this._def = def;
    this.parse = this.parse.bind(this);
    this.safeParse = this.safeParse.bind(this);
    this.parseAsync = this.parseAsync.bind(this);
    this.safeParseAsync = this.safeParseAsync.bind(this);
    this.spa = this.spa.bind(this);
    this.refine = this.refine.bind(this);
    this.refinement = this.refinement.bind(this);
    this.superRefine = this.superRefine.bind(this);
    this.optional = this.optional.bind(this);
    this.nullable = this.nullable.bind(this);
    this.nullish = this.nullish.bind(this);
    this.array = this.array.bind(this);
    this.promise = this.promise.bind(this);
    this.or = this.or.bind(this);
    this.and = this.and.bind(this);
    this.transform = this.transform.bind(this);
    this.brand = this.brand.bind(this);
    this.default = this.default.bind(this);
    this.catch = this.catch.bind(this);
    this.describe = this.describe.bind(this);
    this.pipe = this.pipe.bind(this);
    this.readonly = this.readonly.bind(this);
    this.isNullable = this.isNullable.bind(this);
    this.isOptional = this.isOptional.bind(this);
    this["~standard"] = {
      version: 1,
      vendor: "zod",
      validate: (data) => this["~validate"](data)
    };
  }
  optional() {
    return ZodOptional.create(this, this._def);
  }
  nullable() {
    return ZodNullable.create(this, this._def);
  }
  nullish() {
    return this.nullable().optional();
  }
  array() {
    return ZodArray.create(this);
  }
  promise() {
    return ZodPromise.create(this, this._def);
  }
  or(option) {
    return ZodUnion.create([this, option], this._def);
  }
  and(incoming) {
    return ZodIntersection.create(this, incoming, this._def);
  }
  transform(transform) {
    return new ZodEffects({
      ...processCreateParams(this._def),
      schema: this,
      typeName: ZodFirstPartyTypeKind.ZodEffects,
      effect: { type: "transform", transform }
    });
  }
  default(def) {
    const defaultValueFunc = typeof def === "function" ? def : () => def;
    return new ZodDefault({
      ...processCreateParams(this._def),
      innerType: this,
      defaultValue: defaultValueFunc,
      typeName: ZodFirstPartyTypeKind.ZodDefault
    });
  }
  brand() {
    return new ZodBranded({
      typeName: ZodFirstPartyTypeKind.ZodBranded,
      type: this,
      ...processCreateParams(this._def)
    });
  }
  catch(def) {
    const catchValueFunc = typeof def === "function" ? def : () => def;
    return new ZodCatch({
      ...processCreateParams(this._def),
      innerType: this,
      catchValue: catchValueFunc,
      typeName: ZodFirstPartyTypeKind.ZodCatch
    });
  }
  describe(description) {
    const This = this.constructor;
    return new This({
      ...this._def,
      description
    });
  }
  pipe(target) {
    return ZodPipeline.create(this, target);
  }
  readonly() {
    return ZodReadonly.create(this);
  }
  isOptional() {
    return this.safeParse(void 0).success;
  }
  isNullable() {
    return this.safeParse(null).success;
  }
};
var cuidRegex = /^c[^\s-]{8,}$/i;
var cuid2Regex = /^[0-9a-z]+$/;
var ulidRegex = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
var uuidRegex = /^[0-9a-fA-F]{8}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{12}$/i;
var nanoidRegex = /^[a-z0-9_-]{21}$/i;
var jwtRegex = /^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]*$/;
var durationRegex = /^[-+]?P(?!$)(?:(?:[-+]?\d+Y)|(?:[-+]?\d+[.,]\d+Y$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:(?:[-+]?\d+W)|(?:[-+]?\d+[.,]\d+W$))?(?:(?:[-+]?\d+D)|(?:[-+]?\d+[.,]\d+D$))?(?:T(?=[\d+-])(?:(?:[-+]?\d+H)|(?:[-+]?\d+[.,]\d+H$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:[-+]?\d+(?:[.,]\d+)?S)?)??$/;
var emailRegex = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-\.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$/i;
var _emojiRegex = `^(\\p{Extended_Pictographic}|\\p{Emoji_Component})+$`;
var emojiRegex;
var ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv4CidrRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/(3[0-2]|[12]?[0-9])$/;
var ipv6Regex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/;
var ipv6CidrRegex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64Regex = /^([0-9a-zA-Z+/]{4})*(([0-9a-zA-Z+/]{2}==)|([0-9a-zA-Z+/]{3}=))?$/;
var base64urlRegex = /^([0-9a-zA-Z-_]{4})*(([0-9a-zA-Z-_]{2}(==)?)|([0-9a-zA-Z-_]{3}(=)?))?$/;
var dateRegexSource = `((\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\\d|3[01])|(0[469]|11)-(0[1-9]|[12]\\d|30)|(02)-(0[1-9]|1\\d|2[0-8])))`;
var dateRegex = new RegExp(`^${dateRegexSource}$`);
function timeRegexSource(args) {
  let secondsRegexSource = `[0-5]\\d`;
  if (args.precision) {
    secondsRegexSource = `${secondsRegexSource}\\.\\d{${args.precision}}`;
  } else if (args.precision == null) {
    secondsRegexSource = `${secondsRegexSource}(\\.\\d+)?`;
  }
  const secondsQuantifier = args.precision ? "+" : "?";
  return `([01]\\d|2[0-3]):[0-5]\\d(:${secondsRegexSource})${secondsQuantifier}`;
}
function timeRegex(args) {
  return new RegExp(`^${timeRegexSource(args)}$`);
}
function datetimeRegex(args) {
  let regex = `${dateRegexSource}T${timeRegexSource(args)}`;
  const opts = [];
  opts.push(args.local ? `Z?` : `Z`);
  if (args.offset)
    opts.push(`([+-]\\d{2}:?\\d{2})`);
  regex = `${regex}(${opts.join("|")})`;
  return new RegExp(`^${regex}$`);
}
function isValidIP(ip, version) {
  if ((version === "v4" || !version) && ipv4Regex.test(ip)) {
    return true;
  }
  if ((version === "v6" || !version) && ipv6Regex.test(ip)) {
    return true;
  }
  return false;
}
function isValidJWT(jwt, alg) {
  if (!jwtRegex.test(jwt))
    return false;
  try {
    const [header] = jwt.split(".");
    if (!header)
      return false;
    const base64 = header.replace(/-/g, "+").replace(/_/g, "/").padEnd(header.length + (4 - header.length % 4) % 4, "=");
    const decoded = JSON.parse(atob(base64));
    if (typeof decoded !== "object" || decoded === null)
      return false;
    if ("typ" in decoded && decoded?.typ !== "JWT")
      return false;
    if (!decoded.alg)
      return false;
    if (alg && decoded.alg !== alg)
      return false;
    return true;
  } catch {
    return false;
  }
}
function isValidCidr(ip, version) {
  if ((version === "v4" || !version) && ipv4CidrRegex.test(ip)) {
    return true;
  }
  if ((version === "v6" || !version) && ipv6CidrRegex.test(ip)) {
    return true;
  }
  return false;
}
var ZodString = class _ZodString extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = String(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.string) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.string,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    const status = new ParseStatus();
    let ctx = void 0;
    for (const check of this._def.checks) {
      if (check.kind === "min") {
        if (input.data.length < check.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            minimum: check.value,
            type: "string",
            inclusive: true,
            exact: false,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "max") {
        if (input.data.length > check.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            maximum: check.value,
            type: "string",
            inclusive: true,
            exact: false,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "length") {
        const tooBig = input.data.length > check.value;
        const tooSmall = input.data.length < check.value;
        if (tooBig || tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          if (tooBig) {
            addIssueToContext(ctx, {
              code: ZodIssueCode.too_big,
              maximum: check.value,
              type: "string",
              inclusive: true,
              exact: true,
              message: check.message
            });
          } else if (tooSmall) {
            addIssueToContext(ctx, {
              code: ZodIssueCode.too_small,
              minimum: check.value,
              type: "string",
              inclusive: true,
              exact: true,
              message: check.message
            });
          }
          status.dirty();
        }
      } else if (check.kind === "email") {
        if (!emailRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "email",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "emoji") {
        if (!emojiRegex) {
          emojiRegex = new RegExp(_emojiRegex, "u");
        }
        if (!emojiRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "emoji",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "uuid") {
        if (!uuidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "uuid",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "nanoid") {
        if (!nanoidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "nanoid",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "cuid") {
        if (!cuidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cuid",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "cuid2") {
        if (!cuid2Regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cuid2",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "ulid") {
        if (!ulidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "ulid",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "url") {
        try {
          new URL(input.data);
        } catch {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "url",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "regex") {
        check.regex.lastIndex = 0;
        const testResult = check.regex.test(input.data);
        if (!testResult) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "regex",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "trim") {
        input.data = input.data.trim();
      } else if (check.kind === "includes") {
        if (!input.data.includes(check.value, check.position)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { includes: check.value, position: check.position },
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "toLowerCase") {
        input.data = input.data.toLowerCase();
      } else if (check.kind === "toUpperCase") {
        input.data = input.data.toUpperCase();
      } else if (check.kind === "startsWith") {
        if (!input.data.startsWith(check.value)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { startsWith: check.value },
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "endsWith") {
        if (!input.data.endsWith(check.value)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { endsWith: check.value },
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "datetime") {
        const regex = datetimeRegex(check);
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "datetime",
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "date") {
        const regex = dateRegex;
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "date",
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "time") {
        const regex = timeRegex(check);
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "time",
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "duration") {
        if (!durationRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "duration",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "ip") {
        if (!isValidIP(input.data, check.version)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "ip",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "jwt") {
        if (!isValidJWT(input.data, check.alg)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "jwt",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "cidr") {
        if (!isValidCidr(input.data, check.version)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cidr",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "base64") {
        if (!base64Regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "base64",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "base64url") {
        if (!base64urlRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "base64url",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check);
      }
    }
    return { status: status.value, value: input.data };
  }
  _regex(regex, validation, message) {
    return this.refinement((data) => regex.test(data), {
      validation,
      code: ZodIssueCode.invalid_string,
      ...errorUtil.errToObj(message)
    });
  }
  _addCheck(check) {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, check]
    });
  }
  email(message) {
    return this._addCheck({ kind: "email", ...errorUtil.errToObj(message) });
  }
  url(message) {
    return this._addCheck({ kind: "url", ...errorUtil.errToObj(message) });
  }
  emoji(message) {
    return this._addCheck({ kind: "emoji", ...errorUtil.errToObj(message) });
  }
  uuid(message) {
    return this._addCheck({ kind: "uuid", ...errorUtil.errToObj(message) });
  }
  nanoid(message) {
    return this._addCheck({ kind: "nanoid", ...errorUtil.errToObj(message) });
  }
  cuid(message) {
    return this._addCheck({ kind: "cuid", ...errorUtil.errToObj(message) });
  }
  cuid2(message) {
    return this._addCheck({ kind: "cuid2", ...errorUtil.errToObj(message) });
  }
  ulid(message) {
    return this._addCheck({ kind: "ulid", ...errorUtil.errToObj(message) });
  }
  base64(message) {
    return this._addCheck({ kind: "base64", ...errorUtil.errToObj(message) });
  }
  base64url(message) {
    return this._addCheck({
      kind: "base64url",
      ...errorUtil.errToObj(message)
    });
  }
  jwt(options) {
    return this._addCheck({ kind: "jwt", ...errorUtil.errToObj(options) });
  }
  ip(options) {
    return this._addCheck({ kind: "ip", ...errorUtil.errToObj(options) });
  }
  cidr(options) {
    return this._addCheck({ kind: "cidr", ...errorUtil.errToObj(options) });
  }
  datetime(options) {
    if (typeof options === "string") {
      return this._addCheck({
        kind: "datetime",
        precision: null,
        offset: false,
        local: false,
        message: options
      });
    }
    return this._addCheck({
      kind: "datetime",
      precision: typeof options?.precision === "undefined" ? null : options?.precision,
      offset: options?.offset ?? false,
      local: options?.local ?? false,
      ...errorUtil.errToObj(options?.message)
    });
  }
  date(message) {
    return this._addCheck({ kind: "date", message });
  }
  time(options) {
    if (typeof options === "string") {
      return this._addCheck({
        kind: "time",
        precision: null,
        message: options
      });
    }
    return this._addCheck({
      kind: "time",
      precision: typeof options?.precision === "undefined" ? null : options?.precision,
      ...errorUtil.errToObj(options?.message)
    });
  }
  duration(message) {
    return this._addCheck({ kind: "duration", ...errorUtil.errToObj(message) });
  }
  regex(regex, message) {
    return this._addCheck({
      kind: "regex",
      regex,
      ...errorUtil.errToObj(message)
    });
  }
  includes(value, options) {
    return this._addCheck({
      kind: "includes",
      value,
      position: options?.position,
      ...errorUtil.errToObj(options?.message)
    });
  }
  startsWith(value, message) {
    return this._addCheck({
      kind: "startsWith",
      value,
      ...errorUtil.errToObj(message)
    });
  }
  endsWith(value, message) {
    return this._addCheck({
      kind: "endsWith",
      value,
      ...errorUtil.errToObj(message)
    });
  }
  min(minLength, message) {
    return this._addCheck({
      kind: "min",
      value: minLength,
      ...errorUtil.errToObj(message)
    });
  }
  max(maxLength, message) {
    return this._addCheck({
      kind: "max",
      value: maxLength,
      ...errorUtil.errToObj(message)
    });
  }
  length(len, message) {
    return this._addCheck({
      kind: "length",
      value: len,
      ...errorUtil.errToObj(message)
    });
  }
  /**
   * Equivalent to `.min(1)`
   */
  nonempty(message) {
    return this.min(1, errorUtil.errToObj(message));
  }
  trim() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "trim" }]
    });
  }
  toLowerCase() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "toLowerCase" }]
    });
  }
  toUpperCase() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "toUpperCase" }]
    });
  }
  get isDatetime() {
    return !!this._def.checks.find((ch) => ch.kind === "datetime");
  }
  get isDate() {
    return !!this._def.checks.find((ch) => ch.kind === "date");
  }
  get isTime() {
    return !!this._def.checks.find((ch) => ch.kind === "time");
  }
  get isDuration() {
    return !!this._def.checks.find((ch) => ch.kind === "duration");
  }
  get isEmail() {
    return !!this._def.checks.find((ch) => ch.kind === "email");
  }
  get isURL() {
    return !!this._def.checks.find((ch) => ch.kind === "url");
  }
  get isEmoji() {
    return !!this._def.checks.find((ch) => ch.kind === "emoji");
  }
  get isUUID() {
    return !!this._def.checks.find((ch) => ch.kind === "uuid");
  }
  get isNANOID() {
    return !!this._def.checks.find((ch) => ch.kind === "nanoid");
  }
  get isCUID() {
    return !!this._def.checks.find((ch) => ch.kind === "cuid");
  }
  get isCUID2() {
    return !!this._def.checks.find((ch) => ch.kind === "cuid2");
  }
  get isULID() {
    return !!this._def.checks.find((ch) => ch.kind === "ulid");
  }
  get isIP() {
    return !!this._def.checks.find((ch) => ch.kind === "ip");
  }
  get isCIDR() {
    return !!this._def.checks.find((ch) => ch.kind === "cidr");
  }
  get isBase64() {
    return !!this._def.checks.find((ch) => ch.kind === "base64");
  }
  get isBase64url() {
    return !!this._def.checks.find((ch) => ch.kind === "base64url");
  }
  get minLength() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxLength() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
};
ZodString.create = (params) => {
  return new ZodString({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodString,
    coerce: params?.coerce ?? false,
    ...processCreateParams(params)
  });
};
function floatSafeRemainder(val, step) {
  const valDecCount = (val.toString().split(".")[1] || "").length;
  const stepDecCount = (step.toString().split(".")[1] || "").length;
  const decCount = valDecCount > stepDecCount ? valDecCount : stepDecCount;
  const valInt = Number.parseInt(val.toFixed(decCount).replace(".", ""));
  const stepInt = Number.parseInt(step.toFixed(decCount).replace(".", ""));
  return valInt % stepInt / 10 ** decCount;
}
var ZodNumber = class _ZodNumber extends ZodType {
  constructor() {
    super(...arguments);
    this.min = this.gte;
    this.max = this.lte;
    this.step = this.multipleOf;
  }
  _parse(input) {
    if (this._def.coerce) {
      input.data = Number(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.number) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.number,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    let ctx = void 0;
    const status = new ParseStatus();
    for (const check of this._def.checks) {
      if (check.kind === "int") {
        if (!util.isInteger(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_type,
            expected: "integer",
            received: "float",
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "min") {
        const tooSmall = check.inclusive ? input.data < check.value : input.data <= check.value;
        if (tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            minimum: check.value,
            type: "number",
            inclusive: check.inclusive,
            exact: false,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "max") {
        const tooBig = check.inclusive ? input.data > check.value : input.data >= check.value;
        if (tooBig) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            maximum: check.value,
            type: "number",
            inclusive: check.inclusive,
            exact: false,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "multipleOf") {
        if (floatSafeRemainder(input.data, check.value) !== 0) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_multiple_of,
            multipleOf: check.value,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "finite") {
        if (!Number.isFinite(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_finite,
            message: check.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check);
      }
    }
    return { status: status.value, value: input.data };
  }
  gte(value, message) {
    return this.setLimit("min", value, true, errorUtil.toString(message));
  }
  gt(value, message) {
    return this.setLimit("min", value, false, errorUtil.toString(message));
  }
  lte(value, message) {
    return this.setLimit("max", value, true, errorUtil.toString(message));
  }
  lt(value, message) {
    return this.setLimit("max", value, false, errorUtil.toString(message));
  }
  setLimit(kind, value, inclusive, message) {
    return new _ZodNumber({
      ...this._def,
      checks: [
        ...this._def.checks,
        {
          kind,
          value,
          inclusive,
          message: errorUtil.toString(message)
        }
      ]
    });
  }
  _addCheck(check) {
    return new _ZodNumber({
      ...this._def,
      checks: [...this._def.checks, check]
    });
  }
  int(message) {
    return this._addCheck({
      kind: "int",
      message: errorUtil.toString(message)
    });
  }
  positive(message) {
    return this._addCheck({
      kind: "min",
      value: 0,
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  negative(message) {
    return this._addCheck({
      kind: "max",
      value: 0,
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  nonpositive(message) {
    return this._addCheck({
      kind: "max",
      value: 0,
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  nonnegative(message) {
    return this._addCheck({
      kind: "min",
      value: 0,
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  multipleOf(value, message) {
    return this._addCheck({
      kind: "multipleOf",
      value,
      message: errorUtil.toString(message)
    });
  }
  finite(message) {
    return this._addCheck({
      kind: "finite",
      message: errorUtil.toString(message)
    });
  }
  safe(message) {
    return this._addCheck({
      kind: "min",
      inclusive: true,
      value: Number.MIN_SAFE_INTEGER,
      message: errorUtil.toString(message)
    })._addCheck({
      kind: "max",
      inclusive: true,
      value: Number.MAX_SAFE_INTEGER,
      message: errorUtil.toString(message)
    });
  }
  get minValue() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxValue() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
  get isInt() {
    return !!this._def.checks.find((ch) => ch.kind === "int" || ch.kind === "multipleOf" && util.isInteger(ch.value));
  }
  get isFinite() {
    let max = null;
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "finite" || ch.kind === "int" || ch.kind === "multipleOf") {
        return true;
      } else if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      } else if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return Number.isFinite(min) && Number.isFinite(max);
  }
};
ZodNumber.create = (params) => {
  return new ZodNumber({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodNumber,
    coerce: params?.coerce || false,
    ...processCreateParams(params)
  });
};
var ZodBigInt = class _ZodBigInt extends ZodType {
  constructor() {
    super(...arguments);
    this.min = this.gte;
    this.max = this.lte;
  }
  _parse(input) {
    if (this._def.coerce) {
      try {
        input.data = BigInt(input.data);
      } catch {
        return this._getInvalidInput(input);
      }
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.bigint) {
      return this._getInvalidInput(input);
    }
    let ctx = void 0;
    const status = new ParseStatus();
    for (const check of this._def.checks) {
      if (check.kind === "min") {
        const tooSmall = check.inclusive ? input.data < check.value : input.data <= check.value;
        if (tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            type: "bigint",
            minimum: check.value,
            inclusive: check.inclusive,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "max") {
        const tooBig = check.inclusive ? input.data > check.value : input.data >= check.value;
        if (tooBig) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            type: "bigint",
            maximum: check.value,
            inclusive: check.inclusive,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "multipleOf") {
        if (input.data % check.value !== BigInt(0)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_multiple_of,
            multipleOf: check.value,
            message: check.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check);
      }
    }
    return { status: status.value, value: input.data };
  }
  _getInvalidInput(input) {
    const ctx = this._getOrReturnCtx(input);
    addIssueToContext(ctx, {
      code: ZodIssueCode.invalid_type,
      expected: ZodParsedType.bigint,
      received: ctx.parsedType
    });
    return INVALID;
  }
  gte(value, message) {
    return this.setLimit("min", value, true, errorUtil.toString(message));
  }
  gt(value, message) {
    return this.setLimit("min", value, false, errorUtil.toString(message));
  }
  lte(value, message) {
    return this.setLimit("max", value, true, errorUtil.toString(message));
  }
  lt(value, message) {
    return this.setLimit("max", value, false, errorUtil.toString(message));
  }
  setLimit(kind, value, inclusive, message) {
    return new _ZodBigInt({
      ...this._def,
      checks: [
        ...this._def.checks,
        {
          kind,
          value,
          inclusive,
          message: errorUtil.toString(message)
        }
      ]
    });
  }
  _addCheck(check) {
    return new _ZodBigInt({
      ...this._def,
      checks: [...this._def.checks, check]
    });
  }
  positive(message) {
    return this._addCheck({
      kind: "min",
      value: BigInt(0),
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  negative(message) {
    return this._addCheck({
      kind: "max",
      value: BigInt(0),
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  nonpositive(message) {
    return this._addCheck({
      kind: "max",
      value: BigInt(0),
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  nonnegative(message) {
    return this._addCheck({
      kind: "min",
      value: BigInt(0),
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  multipleOf(value, message) {
    return this._addCheck({
      kind: "multipleOf",
      value,
      message: errorUtil.toString(message)
    });
  }
  get minValue() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxValue() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
};
ZodBigInt.create = (params) => {
  return new ZodBigInt({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodBigInt,
    coerce: params?.coerce ?? false,
    ...processCreateParams(params)
  });
};
var ZodBoolean = class extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = Boolean(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.boolean) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.boolean,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodBoolean.create = (params) => {
  return new ZodBoolean({
    typeName: ZodFirstPartyTypeKind.ZodBoolean,
    coerce: params?.coerce || false,
    ...processCreateParams(params)
  });
};
var ZodDate = class _ZodDate extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = new Date(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.date) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.date,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    if (Number.isNaN(input.data.getTime())) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_date
      });
      return INVALID;
    }
    const status = new ParseStatus();
    let ctx = void 0;
    for (const check of this._def.checks) {
      if (check.kind === "min") {
        if (input.data.getTime() < check.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            message: check.message,
            inclusive: true,
            exact: false,
            minimum: check.value,
            type: "date"
          });
          status.dirty();
        }
      } else if (check.kind === "max") {
        if (input.data.getTime() > check.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            message: check.message,
            inclusive: true,
            exact: false,
            maximum: check.value,
            type: "date"
          });
          status.dirty();
        }
      } else {
        util.assertNever(check);
      }
    }
    return {
      status: status.value,
      value: new Date(input.data.getTime())
    };
  }
  _addCheck(check) {
    return new _ZodDate({
      ...this._def,
      checks: [...this._def.checks, check]
    });
  }
  min(minDate, message) {
    return this._addCheck({
      kind: "min",
      value: minDate.getTime(),
      message: errorUtil.toString(message)
    });
  }
  max(maxDate, message) {
    return this._addCheck({
      kind: "max",
      value: maxDate.getTime(),
      message: errorUtil.toString(message)
    });
  }
  get minDate() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min != null ? new Date(min) : null;
  }
  get maxDate() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max != null ? new Date(max) : null;
  }
};
ZodDate.create = (params) => {
  return new ZodDate({
    checks: [],
    coerce: params?.coerce || false,
    typeName: ZodFirstPartyTypeKind.ZodDate,
    ...processCreateParams(params)
  });
};
var ZodSymbol = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.symbol) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.symbol,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodSymbol.create = (params) => {
  return new ZodSymbol({
    typeName: ZodFirstPartyTypeKind.ZodSymbol,
    ...processCreateParams(params)
  });
};
var ZodUndefined = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.undefined) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.undefined,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodUndefined.create = (params) => {
  return new ZodUndefined({
    typeName: ZodFirstPartyTypeKind.ZodUndefined,
    ...processCreateParams(params)
  });
};
var ZodNull = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.null) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.null,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodNull.create = (params) => {
  return new ZodNull({
    typeName: ZodFirstPartyTypeKind.ZodNull,
    ...processCreateParams(params)
  });
};
var ZodAny = class extends ZodType {
  constructor() {
    super(...arguments);
    this._any = true;
  }
  _parse(input) {
    return OK(input.data);
  }
};
ZodAny.create = (params) => {
  return new ZodAny({
    typeName: ZodFirstPartyTypeKind.ZodAny,
    ...processCreateParams(params)
  });
};
var ZodUnknown = class extends ZodType {
  constructor() {
    super(...arguments);
    this._unknown = true;
  }
  _parse(input) {
    return OK(input.data);
  }
};
ZodUnknown.create = (params) => {
  return new ZodUnknown({
    typeName: ZodFirstPartyTypeKind.ZodUnknown,
    ...processCreateParams(params)
  });
};
var ZodNever = class extends ZodType {
  _parse(input) {
    const ctx = this._getOrReturnCtx(input);
    addIssueToContext(ctx, {
      code: ZodIssueCode.invalid_type,
      expected: ZodParsedType.never,
      received: ctx.parsedType
    });
    return INVALID;
  }
};
ZodNever.create = (params) => {
  return new ZodNever({
    typeName: ZodFirstPartyTypeKind.ZodNever,
    ...processCreateParams(params)
  });
};
var ZodVoid = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.undefined) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.void,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodVoid.create = (params) => {
  return new ZodVoid({
    typeName: ZodFirstPartyTypeKind.ZodVoid,
    ...processCreateParams(params)
  });
};
var ZodArray = class _ZodArray extends ZodType {
  _parse(input) {
    const { ctx, status } = this._processInputParams(input);
    const def = this._def;
    if (ctx.parsedType !== ZodParsedType.array) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.array,
        received: ctx.parsedType
      });
      return INVALID;
    }
    if (def.exactLength !== null) {
      const tooBig = ctx.data.length > def.exactLength.value;
      const tooSmall = ctx.data.length < def.exactLength.value;
      if (tooBig || tooSmall) {
        addIssueToContext(ctx, {
          code: tooBig ? ZodIssueCode.too_big : ZodIssueCode.too_small,
          minimum: tooSmall ? def.exactLength.value : void 0,
          maximum: tooBig ? def.exactLength.value : void 0,
          type: "array",
          inclusive: true,
          exact: true,
          message: def.exactLength.message
        });
        status.dirty();
      }
    }
    if (def.minLength !== null) {
      if (ctx.data.length < def.minLength.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_small,
          minimum: def.minLength.value,
          type: "array",
          inclusive: true,
          exact: false,
          message: def.minLength.message
        });
        status.dirty();
      }
    }
    if (def.maxLength !== null) {
      if (ctx.data.length > def.maxLength.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_big,
          maximum: def.maxLength.value,
          type: "array",
          inclusive: true,
          exact: false,
          message: def.maxLength.message
        });
        status.dirty();
      }
    }
    if (ctx.common.async) {
      return Promise.all([...ctx.data].map((item, i) => {
        return def.type._parseAsync(new ParseInputLazyPath(ctx, item, ctx.path, i));
      })).then((result2) => {
        return ParseStatus.mergeArray(status, result2);
      });
    }
    const result = [...ctx.data].map((item, i) => {
      return def.type._parseSync(new ParseInputLazyPath(ctx, item, ctx.path, i));
    });
    return ParseStatus.mergeArray(status, result);
  }
  get element() {
    return this._def.type;
  }
  min(minLength, message) {
    return new _ZodArray({
      ...this._def,
      minLength: { value: minLength, message: errorUtil.toString(message) }
    });
  }
  max(maxLength, message) {
    return new _ZodArray({
      ...this._def,
      maxLength: { value: maxLength, message: errorUtil.toString(message) }
    });
  }
  length(len, message) {
    return new _ZodArray({
      ...this._def,
      exactLength: { value: len, message: errorUtil.toString(message) }
    });
  }
  nonempty(message) {
    return this.min(1, message);
  }
};
ZodArray.create = (schema, params) => {
  return new ZodArray({
    type: schema,
    minLength: null,
    maxLength: null,
    exactLength: null,
    typeName: ZodFirstPartyTypeKind.ZodArray,
    ...processCreateParams(params)
  });
};
function deepPartialify(schema) {
  if (schema instanceof ZodObject) {
    const newShape = {};
    for (const key in schema.shape) {
      const fieldSchema = schema.shape[key];
      newShape[key] = ZodOptional.create(deepPartialify(fieldSchema));
    }
    return new ZodObject({
      ...schema._def,
      shape: () => newShape
    });
  } else if (schema instanceof ZodArray) {
    return new ZodArray({
      ...schema._def,
      type: deepPartialify(schema.element)
    });
  } else if (schema instanceof ZodOptional) {
    return ZodOptional.create(deepPartialify(schema.unwrap()));
  } else if (schema instanceof ZodNullable) {
    return ZodNullable.create(deepPartialify(schema.unwrap()));
  } else if (schema instanceof ZodTuple) {
    return ZodTuple.create(schema.items.map((item) => deepPartialify(item)));
  } else {
    return schema;
  }
}
var ZodObject = class _ZodObject extends ZodType {
  constructor() {
    super(...arguments);
    this._cached = null;
    this.nonstrict = this.passthrough;
    this.augment = this.extend;
  }
  _getCached() {
    if (this._cached !== null)
      return this._cached;
    const shape = this._def.shape();
    const keys = util.objectKeys(shape);
    this._cached = { shape, keys };
    return this._cached;
  }
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.object) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    const { status, ctx } = this._processInputParams(input);
    const { shape, keys: shapeKeys } = this._getCached();
    const extraKeys = [];
    if (!(this._def.catchall instanceof ZodNever && this._def.unknownKeys === "strip")) {
      for (const key in ctx.data) {
        if (!shapeKeys.includes(key)) {
          extraKeys.push(key);
        }
      }
    }
    const pairs = [];
    for (const key of shapeKeys) {
      const keyValidator = shape[key];
      const value = ctx.data[key];
      pairs.push({
        key: { status: "valid", value: key },
        value: keyValidator._parse(new ParseInputLazyPath(ctx, value, ctx.path, key)),
        alwaysSet: key in ctx.data
      });
    }
    if (this._def.catchall instanceof ZodNever) {
      const unknownKeys = this._def.unknownKeys;
      if (unknownKeys === "passthrough") {
        for (const key of extraKeys) {
          pairs.push({
            key: { status: "valid", value: key },
            value: { status: "valid", value: ctx.data[key] }
          });
        }
      } else if (unknownKeys === "strict") {
        if (extraKeys.length > 0) {
          addIssueToContext(ctx, {
            code: ZodIssueCode.unrecognized_keys,
            keys: extraKeys
          });
          status.dirty();
        }
      } else if (unknownKeys === "strip") {
      } else {
        throw new Error(`Internal ZodObject error: invalid unknownKeys value.`);
      }
    } else {
      const catchall = this._def.catchall;
      for (const key of extraKeys) {
        const value = ctx.data[key];
        pairs.push({
          key: { status: "valid", value: key },
          value: catchall._parse(
            new ParseInputLazyPath(ctx, value, ctx.path, key)
            //, ctx.child(key), value, getParsedType(value)
          ),
          alwaysSet: key in ctx.data
        });
      }
    }
    if (ctx.common.async) {
      return Promise.resolve().then(async () => {
        const syncPairs = [];
        for (const pair of pairs) {
          const key = await pair.key;
          const value = await pair.value;
          syncPairs.push({
            key,
            value,
            alwaysSet: pair.alwaysSet
          });
        }
        return syncPairs;
      }).then((syncPairs) => {
        return ParseStatus.mergeObjectSync(status, syncPairs);
      });
    } else {
      return ParseStatus.mergeObjectSync(status, pairs);
    }
  }
  get shape() {
    return this._def.shape();
  }
  strict(message) {
    errorUtil.errToObj;
    return new _ZodObject({
      ...this._def,
      unknownKeys: "strict",
      ...message !== void 0 ? {
        errorMap: (issue, ctx) => {
          const defaultError = this._def.errorMap?.(issue, ctx).message ?? ctx.defaultError;
          if (issue.code === "unrecognized_keys")
            return {
              message: errorUtil.errToObj(message).message ?? defaultError
            };
          return {
            message: defaultError
          };
        }
      } : {}
    });
  }
  strip() {
    return new _ZodObject({
      ...this._def,
      unknownKeys: "strip"
    });
  }
  passthrough() {
    return new _ZodObject({
      ...this._def,
      unknownKeys: "passthrough"
    });
  }
  // const AugmentFactory =
  //   <Def extends ZodObjectDef>(def: Def) =>
  //   <Augmentation extends ZodRawShape>(
  //     augmentation: Augmentation
  //   ): ZodObject<
  //     extendShape<ReturnType<Def["shape"]>, Augmentation>,
  //     Def["unknownKeys"],
  //     Def["catchall"]
  //   > => {
  //     return new ZodObject({
  //       ...def,
  //       shape: () => ({
  //         ...def.shape(),
  //         ...augmentation,
  //       }),
  //     }) as any;
  //   };
  extend(augmentation) {
    return new _ZodObject({
      ...this._def,
      shape: () => ({
        ...this._def.shape(),
        ...augmentation
      })
    });
  }
  /**
   * Prior to zod@1.0.12 there was a bug in the
   * inferred type of merged objects. Please
   * upgrade if you are experiencing issues.
   */
  merge(merging) {
    const merged = new _ZodObject({
      unknownKeys: merging._def.unknownKeys,
      catchall: merging._def.catchall,
      shape: () => ({
        ...this._def.shape(),
        ...merging._def.shape()
      }),
      typeName: ZodFirstPartyTypeKind.ZodObject
    });
    return merged;
  }
  // merge<
  //   Incoming extends AnyZodObject,
  //   Augmentation extends Incoming["shape"],
  //   NewOutput extends {
  //     [k in keyof Augmentation | keyof Output]: k extends keyof Augmentation
  //       ? Augmentation[k]["_output"]
  //       : k extends keyof Output
  //       ? Output[k]
  //       : never;
  //   },
  //   NewInput extends {
  //     [k in keyof Augmentation | keyof Input]: k extends keyof Augmentation
  //       ? Augmentation[k]["_input"]
  //       : k extends keyof Input
  //       ? Input[k]
  //       : never;
  //   }
  // >(
  //   merging: Incoming
  // ): ZodObject<
  //   extendShape<T, ReturnType<Incoming["_def"]["shape"]>>,
  //   Incoming["_def"]["unknownKeys"],
  //   Incoming["_def"]["catchall"],
  //   NewOutput,
  //   NewInput
  // > {
  //   const merged: any = new ZodObject({
  //     unknownKeys: merging._def.unknownKeys,
  //     catchall: merging._def.catchall,
  //     shape: () =>
  //       objectUtil.mergeShapes(this._def.shape(), merging._def.shape()),
  //     typeName: ZodFirstPartyTypeKind.ZodObject,
  //   }) as any;
  //   return merged;
  // }
  setKey(key, schema) {
    return this.augment({ [key]: schema });
  }
  // merge<Incoming extends AnyZodObject>(
  //   merging: Incoming
  // ): //ZodObject<T & Incoming["_shape"], UnknownKeys, Catchall> = (merging) => {
  // ZodObject<
  //   extendShape<T, ReturnType<Incoming["_def"]["shape"]>>,
  //   Incoming["_def"]["unknownKeys"],
  //   Incoming["_def"]["catchall"]
  // > {
  //   // const mergedShape = objectUtil.mergeShapes(
  //   //   this._def.shape(),
  //   //   merging._def.shape()
  //   // );
  //   const merged: any = new ZodObject({
  //     unknownKeys: merging._def.unknownKeys,
  //     catchall: merging._def.catchall,
  //     shape: () =>
  //       objectUtil.mergeShapes(this._def.shape(), merging._def.shape()),
  //     typeName: ZodFirstPartyTypeKind.ZodObject,
  //   }) as any;
  //   return merged;
  // }
  catchall(index) {
    return new _ZodObject({
      ...this._def,
      catchall: index
    });
  }
  pick(mask) {
    const shape = {};
    for (const key of util.objectKeys(mask)) {
      if (mask[key] && this.shape[key]) {
        shape[key] = this.shape[key];
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => shape
    });
  }
  omit(mask) {
    const shape = {};
    for (const key of util.objectKeys(this.shape)) {
      if (!mask[key]) {
        shape[key] = this.shape[key];
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => shape
    });
  }
  /**
   * @deprecated
   */
  deepPartial() {
    return deepPartialify(this);
  }
  partial(mask) {
    const newShape = {};
    for (const key of util.objectKeys(this.shape)) {
      const fieldSchema = this.shape[key];
      if (mask && !mask[key]) {
        newShape[key] = fieldSchema;
      } else {
        newShape[key] = fieldSchema.optional();
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => newShape
    });
  }
  required(mask) {
    const newShape = {};
    for (const key of util.objectKeys(this.shape)) {
      if (mask && !mask[key]) {
        newShape[key] = this.shape[key];
      } else {
        const fieldSchema = this.shape[key];
        let newField = fieldSchema;
        while (newField instanceof ZodOptional) {
          newField = newField._def.innerType;
        }
        newShape[key] = newField;
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => newShape
    });
  }
  keyof() {
    return createZodEnum(util.objectKeys(this.shape));
  }
};
ZodObject.create = (shape, params) => {
  return new ZodObject({
    shape: () => shape,
    unknownKeys: "strip",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
ZodObject.strictCreate = (shape, params) => {
  return new ZodObject({
    shape: () => shape,
    unknownKeys: "strict",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
ZodObject.lazycreate = (shape, params) => {
  return new ZodObject({
    shape,
    unknownKeys: "strip",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
var ZodUnion = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const options = this._def.options;
    function handleResults(results) {
      for (const result of results) {
        if (result.result.status === "valid") {
          return result.result;
        }
      }
      for (const result of results) {
        if (result.result.status === "dirty") {
          ctx.common.issues.push(...result.ctx.common.issues);
          return result.result;
        }
      }
      const unionErrors = results.map((result) => new ZodError(result.ctx.common.issues));
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union,
        unionErrors
      });
      return INVALID;
    }
    if (ctx.common.async) {
      return Promise.all(options.map(async (option) => {
        const childCtx = {
          ...ctx,
          common: {
            ...ctx.common,
            issues: []
          },
          parent: null
        };
        return {
          result: await option._parseAsync({
            data: ctx.data,
            path: ctx.path,
            parent: childCtx
          }),
          ctx: childCtx
        };
      })).then(handleResults);
    } else {
      let dirty = void 0;
      const issues = [];
      for (const option of options) {
        const childCtx = {
          ...ctx,
          common: {
            ...ctx.common,
            issues: []
          },
          parent: null
        };
        const result = option._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: childCtx
        });
        if (result.status === "valid") {
          return result;
        } else if (result.status === "dirty" && !dirty) {
          dirty = { result, ctx: childCtx };
        }
        if (childCtx.common.issues.length) {
          issues.push(childCtx.common.issues);
        }
      }
      if (dirty) {
        ctx.common.issues.push(...dirty.ctx.common.issues);
        return dirty.result;
      }
      const unionErrors = issues.map((issues2) => new ZodError(issues2));
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union,
        unionErrors
      });
      return INVALID;
    }
  }
  get options() {
    return this._def.options;
  }
};
ZodUnion.create = (types, params) => {
  return new ZodUnion({
    options: types,
    typeName: ZodFirstPartyTypeKind.ZodUnion,
    ...processCreateParams(params)
  });
};
var getDiscriminator = (type) => {
  if (type instanceof ZodLazy) {
    return getDiscriminator(type.schema);
  } else if (type instanceof ZodEffects) {
    return getDiscriminator(type.innerType());
  } else if (type instanceof ZodLiteral) {
    return [type.value];
  } else if (type instanceof ZodEnum) {
    return type.options;
  } else if (type instanceof ZodNativeEnum) {
    return util.objectValues(type.enum);
  } else if (type instanceof ZodDefault) {
    return getDiscriminator(type._def.innerType);
  } else if (type instanceof ZodUndefined) {
    return [void 0];
  } else if (type instanceof ZodNull) {
    return [null];
  } else if (type instanceof ZodOptional) {
    return [void 0, ...getDiscriminator(type.unwrap())];
  } else if (type instanceof ZodNullable) {
    return [null, ...getDiscriminator(type.unwrap())];
  } else if (type instanceof ZodBranded) {
    return getDiscriminator(type.unwrap());
  } else if (type instanceof ZodReadonly) {
    return getDiscriminator(type.unwrap());
  } else if (type instanceof ZodCatch) {
    return getDiscriminator(type._def.innerType);
  } else {
    return [];
  }
};
var ZodDiscriminatedUnion = class _ZodDiscriminatedUnion extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.object) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const discriminator = this.discriminator;
    const discriminatorValue = ctx.data[discriminator];
    const option = this.optionsMap.get(discriminatorValue);
    if (!option) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union_discriminator,
        options: Array.from(this.optionsMap.keys()),
        path: [discriminator]
      });
      return INVALID;
    }
    if (ctx.common.async) {
      return option._parseAsync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
    } else {
      return option._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
    }
  }
  get discriminator() {
    return this._def.discriminator;
  }
  get options() {
    return this._def.options;
  }
  get optionsMap() {
    return this._def.optionsMap;
  }
  /**
   * The constructor of the discriminated union schema. Its behaviour is very similar to that of the normal z.union() constructor.
   * However, it only allows a union of objects, all of which need to share a discriminator property. This property must
   * have a different value for each object in the union.
   * @param discriminator the name of the discriminator property
   * @param types an array of object schemas
   * @param params
   */
  static create(discriminator, options, params) {
    const optionsMap = /* @__PURE__ */ new Map();
    for (const type of options) {
      const discriminatorValues = getDiscriminator(type.shape[discriminator]);
      if (!discriminatorValues.length) {
        throw new Error(`A discriminator value for key \`${discriminator}\` could not be extracted from all schema options`);
      }
      for (const value of discriminatorValues) {
        if (optionsMap.has(value)) {
          throw new Error(`Discriminator property ${String(discriminator)} has duplicate value ${String(value)}`);
        }
        optionsMap.set(value, type);
      }
    }
    return new _ZodDiscriminatedUnion({
      typeName: ZodFirstPartyTypeKind.ZodDiscriminatedUnion,
      discriminator,
      options,
      optionsMap,
      ...processCreateParams(params)
    });
  }
};
function mergeValues(a, b) {
  const aType = getParsedType(a);
  const bType = getParsedType(b);
  if (a === b) {
    return { valid: true, data: a };
  } else if (aType === ZodParsedType.object && bType === ZodParsedType.object) {
    const bKeys = util.objectKeys(b);
    const sharedKeys = util.objectKeys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    for (const key of sharedKeys) {
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return { valid: false };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  } else if (aType === ZodParsedType.array && bType === ZodParsedType.array) {
    if (a.length !== b.length) {
      return { valid: false };
    }
    const newArray = [];
    for (let index = 0; index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return { valid: false };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  } else if (aType === ZodParsedType.date && bType === ZodParsedType.date && +a === +b) {
    return { valid: true, data: a };
  } else {
    return { valid: false };
  }
}
var ZodIntersection = class extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    const handleParsed = (parsedLeft, parsedRight) => {
      if (isAborted(parsedLeft) || isAborted(parsedRight)) {
        return INVALID;
      }
      const merged = mergeValues(parsedLeft.value, parsedRight.value);
      if (!merged.valid) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.invalid_intersection_types
        });
        return INVALID;
      }
      if (isDirty(parsedLeft) || isDirty(parsedRight)) {
        status.dirty();
      }
      return { status: status.value, value: merged.data };
    };
    if (ctx.common.async) {
      return Promise.all([
        this._def.left._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        }),
        this._def.right._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        })
      ]).then(([left, right]) => handleParsed(left, right));
    } else {
      return handleParsed(this._def.left._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      }), this._def.right._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      }));
    }
  }
};
ZodIntersection.create = (left, right, params) => {
  return new ZodIntersection({
    left,
    right,
    typeName: ZodFirstPartyTypeKind.ZodIntersection,
    ...processCreateParams(params)
  });
};
var ZodTuple = class _ZodTuple extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.array) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.array,
        received: ctx.parsedType
      });
      return INVALID;
    }
    if (ctx.data.length < this._def.items.length) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.too_small,
        minimum: this._def.items.length,
        inclusive: true,
        exact: false,
        type: "array"
      });
      return INVALID;
    }
    const rest = this._def.rest;
    if (!rest && ctx.data.length > this._def.items.length) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.too_big,
        maximum: this._def.items.length,
        inclusive: true,
        exact: false,
        type: "array"
      });
      status.dirty();
    }
    const items = [...ctx.data].map((item, itemIndex) => {
      const schema = this._def.items[itemIndex] || this._def.rest;
      if (!schema)
        return null;
      return schema._parse(new ParseInputLazyPath(ctx, item, ctx.path, itemIndex));
    }).filter((x) => !!x);
    if (ctx.common.async) {
      return Promise.all(items).then((results) => {
        return ParseStatus.mergeArray(status, results);
      });
    } else {
      return ParseStatus.mergeArray(status, items);
    }
  }
  get items() {
    return this._def.items;
  }
  rest(rest) {
    return new _ZodTuple({
      ...this._def,
      rest
    });
  }
};
ZodTuple.create = (schemas, params) => {
  if (!Array.isArray(schemas)) {
    throw new Error("You must pass an array of schemas to z.tuple([ ... ])");
  }
  return new ZodTuple({
    items: schemas,
    typeName: ZodFirstPartyTypeKind.ZodTuple,
    rest: null,
    ...processCreateParams(params)
  });
};
var ZodRecord = class _ZodRecord extends ZodType {
  get keySchema() {
    return this._def.keyType;
  }
  get valueSchema() {
    return this._def.valueType;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.object) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const pairs = [];
    const keyType = this._def.keyType;
    const valueType = this._def.valueType;
    for (const key in ctx.data) {
      pairs.push({
        key: keyType._parse(new ParseInputLazyPath(ctx, key, ctx.path, key)),
        value: valueType._parse(new ParseInputLazyPath(ctx, ctx.data[key], ctx.path, key)),
        alwaysSet: key in ctx.data
      });
    }
    if (ctx.common.async) {
      return ParseStatus.mergeObjectAsync(status, pairs);
    } else {
      return ParseStatus.mergeObjectSync(status, pairs);
    }
  }
  get element() {
    return this._def.valueType;
  }
  static create(first, second, third) {
    if (second instanceof ZodType) {
      return new _ZodRecord({
        keyType: first,
        valueType: second,
        typeName: ZodFirstPartyTypeKind.ZodRecord,
        ...processCreateParams(third)
      });
    }
    return new _ZodRecord({
      keyType: ZodString.create(),
      valueType: first,
      typeName: ZodFirstPartyTypeKind.ZodRecord,
      ...processCreateParams(second)
    });
  }
};
var ZodMap = class extends ZodType {
  get keySchema() {
    return this._def.keyType;
  }
  get valueSchema() {
    return this._def.valueType;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.map) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.map,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const keyType = this._def.keyType;
    const valueType = this._def.valueType;
    const pairs = [...ctx.data.entries()].map(([key, value], index) => {
      return {
        key: keyType._parse(new ParseInputLazyPath(ctx, key, ctx.path, [index, "key"])),
        value: valueType._parse(new ParseInputLazyPath(ctx, value, ctx.path, [index, "value"]))
      };
    });
    if (ctx.common.async) {
      const finalMap = /* @__PURE__ */ new Map();
      return Promise.resolve().then(async () => {
        for (const pair of pairs) {
          const key = await pair.key;
          const value = await pair.value;
          if (key.status === "aborted" || value.status === "aborted") {
            return INVALID;
          }
          if (key.status === "dirty" || value.status === "dirty") {
            status.dirty();
          }
          finalMap.set(key.value, value.value);
        }
        return { status: status.value, value: finalMap };
      });
    } else {
      const finalMap = /* @__PURE__ */ new Map();
      for (const pair of pairs) {
        const key = pair.key;
        const value = pair.value;
        if (key.status === "aborted" || value.status === "aborted") {
          return INVALID;
        }
        if (key.status === "dirty" || value.status === "dirty") {
          status.dirty();
        }
        finalMap.set(key.value, value.value);
      }
      return { status: status.value, value: finalMap };
    }
  }
};
ZodMap.create = (keyType, valueType, params) => {
  return new ZodMap({
    valueType,
    keyType,
    typeName: ZodFirstPartyTypeKind.ZodMap,
    ...processCreateParams(params)
  });
};
var ZodSet = class _ZodSet extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.set) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.set,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const def = this._def;
    if (def.minSize !== null) {
      if (ctx.data.size < def.minSize.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_small,
          minimum: def.minSize.value,
          type: "set",
          inclusive: true,
          exact: false,
          message: def.minSize.message
        });
        status.dirty();
      }
    }
    if (def.maxSize !== null) {
      if (ctx.data.size > def.maxSize.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_big,
          maximum: def.maxSize.value,
          type: "set",
          inclusive: true,
          exact: false,
          message: def.maxSize.message
        });
        status.dirty();
      }
    }
    const valueType = this._def.valueType;
    function finalizeSet(elements2) {
      const parsedSet = /* @__PURE__ */ new Set();
      for (const element of elements2) {
        if (element.status === "aborted")
          return INVALID;
        if (element.status === "dirty")
          status.dirty();
        parsedSet.add(element.value);
      }
      return { status: status.value, value: parsedSet };
    }
    const elements = [...ctx.data.values()].map((item, i) => valueType._parse(new ParseInputLazyPath(ctx, item, ctx.path, i)));
    if (ctx.common.async) {
      return Promise.all(elements).then((elements2) => finalizeSet(elements2));
    } else {
      return finalizeSet(elements);
    }
  }
  min(minSize, message) {
    return new _ZodSet({
      ...this._def,
      minSize: { value: minSize, message: errorUtil.toString(message) }
    });
  }
  max(maxSize, message) {
    return new _ZodSet({
      ...this._def,
      maxSize: { value: maxSize, message: errorUtil.toString(message) }
    });
  }
  size(size, message) {
    return this.min(size, message).max(size, message);
  }
  nonempty(message) {
    return this.min(1, message);
  }
};
ZodSet.create = (valueType, params) => {
  return new ZodSet({
    valueType,
    minSize: null,
    maxSize: null,
    typeName: ZodFirstPartyTypeKind.ZodSet,
    ...processCreateParams(params)
  });
};
var ZodFunction = class _ZodFunction extends ZodType {
  constructor() {
    super(...arguments);
    this.validate = this.implement;
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.function) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.function,
        received: ctx.parsedType
      });
      return INVALID;
    }
    function makeArgsIssue(args, error) {
      return makeIssue({
        data: args,
        path: ctx.path,
        errorMaps: [ctx.common.contextualErrorMap, ctx.schemaErrorMap, getErrorMap(), en_default].filter((x) => !!x),
        issueData: {
          code: ZodIssueCode.invalid_arguments,
          argumentsError: error
        }
      });
    }
    function makeReturnsIssue(returns, error) {
      return makeIssue({
        data: returns,
        path: ctx.path,
        errorMaps: [ctx.common.contextualErrorMap, ctx.schemaErrorMap, getErrorMap(), en_default].filter((x) => !!x),
        issueData: {
          code: ZodIssueCode.invalid_return_type,
          returnTypeError: error
        }
      });
    }
    const params = { errorMap: ctx.common.contextualErrorMap };
    const fn = ctx.data;
    if (this._def.returns instanceof ZodPromise) {
      const me = this;
      return OK(async function(...args) {
        const error = new ZodError([]);
        const parsedArgs = await me._def.args.parseAsync(args, params).catch((e) => {
          error.addIssue(makeArgsIssue(args, e));
          throw error;
        });
        const result = await Reflect.apply(fn, this, parsedArgs);
        const parsedReturns = await me._def.returns._def.type.parseAsync(result, params).catch((e) => {
          error.addIssue(makeReturnsIssue(result, e));
          throw error;
        });
        return parsedReturns;
      });
    } else {
      const me = this;
      return OK(function(...args) {
        const parsedArgs = me._def.args.safeParse(args, params);
        if (!parsedArgs.success) {
          throw new ZodError([makeArgsIssue(args, parsedArgs.error)]);
        }
        const result = Reflect.apply(fn, this, parsedArgs.data);
        const parsedReturns = me._def.returns.safeParse(result, params);
        if (!parsedReturns.success) {
          throw new ZodError([makeReturnsIssue(result, parsedReturns.error)]);
        }
        return parsedReturns.data;
      });
    }
  }
  parameters() {
    return this._def.args;
  }
  returnType() {
    return this._def.returns;
  }
  args(...items) {
    return new _ZodFunction({
      ...this._def,
      args: ZodTuple.create(items).rest(ZodUnknown.create())
    });
  }
  returns(returnType) {
    return new _ZodFunction({
      ...this._def,
      returns: returnType
    });
  }
  implement(func) {
    const validatedFunc = this.parse(func);
    return validatedFunc;
  }
  strictImplement(func) {
    const validatedFunc = this.parse(func);
    return validatedFunc;
  }
  static create(args, returns, params) {
    return new _ZodFunction({
      args: args ? args : ZodTuple.create([]).rest(ZodUnknown.create()),
      returns: returns || ZodUnknown.create(),
      typeName: ZodFirstPartyTypeKind.ZodFunction,
      ...processCreateParams(params)
    });
  }
};
var ZodLazy = class extends ZodType {
  get schema() {
    return this._def.getter();
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const lazySchema = this._def.getter();
    return lazySchema._parse({ data: ctx.data, path: ctx.path, parent: ctx });
  }
};
ZodLazy.create = (getter, params) => {
  return new ZodLazy({
    getter,
    typeName: ZodFirstPartyTypeKind.ZodLazy,
    ...processCreateParams(params)
  });
};
var ZodLiteral = class extends ZodType {
  _parse(input) {
    if (input.data !== this._def.value) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_literal,
        expected: this._def.value
      });
      return INVALID;
    }
    return { status: "valid", value: input.data };
  }
  get value() {
    return this._def.value;
  }
};
ZodLiteral.create = (value, params) => {
  return new ZodLiteral({
    value,
    typeName: ZodFirstPartyTypeKind.ZodLiteral,
    ...processCreateParams(params)
  });
};
function createZodEnum(values, params) {
  return new ZodEnum({
    values,
    typeName: ZodFirstPartyTypeKind.ZodEnum,
    ...processCreateParams(params)
  });
}
var ZodEnum = class _ZodEnum extends ZodType {
  _parse(input) {
    if (typeof input.data !== "string") {
      const ctx = this._getOrReturnCtx(input);
      const expectedValues = this._def.values;
      addIssueToContext(ctx, {
        expected: util.joinValues(expectedValues),
        received: ctx.parsedType,
        code: ZodIssueCode.invalid_type
      });
      return INVALID;
    }
    if (!this._cache) {
      this._cache = new Set(this._def.values);
    }
    if (!this._cache.has(input.data)) {
      const ctx = this._getOrReturnCtx(input);
      const expectedValues = this._def.values;
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_enum_value,
        options: expectedValues
      });
      return INVALID;
    }
    return OK(input.data);
  }
  get options() {
    return this._def.values;
  }
  get enum() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  get Values() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  get Enum() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  extract(values, newDef = this._def) {
    return _ZodEnum.create(values, {
      ...this._def,
      ...newDef
    });
  }
  exclude(values, newDef = this._def) {
    return _ZodEnum.create(this.options.filter((opt) => !values.includes(opt)), {
      ...this._def,
      ...newDef
    });
  }
};
ZodEnum.create = createZodEnum;
var ZodNativeEnum = class extends ZodType {
  _parse(input) {
    const nativeEnumValues = util.getValidEnumValues(this._def.values);
    const ctx = this._getOrReturnCtx(input);
    if (ctx.parsedType !== ZodParsedType.string && ctx.parsedType !== ZodParsedType.number) {
      const expectedValues = util.objectValues(nativeEnumValues);
      addIssueToContext(ctx, {
        expected: util.joinValues(expectedValues),
        received: ctx.parsedType,
        code: ZodIssueCode.invalid_type
      });
      return INVALID;
    }
    if (!this._cache) {
      this._cache = new Set(util.getValidEnumValues(this._def.values));
    }
    if (!this._cache.has(input.data)) {
      const expectedValues = util.objectValues(nativeEnumValues);
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_enum_value,
        options: expectedValues
      });
      return INVALID;
    }
    return OK(input.data);
  }
  get enum() {
    return this._def.values;
  }
};
ZodNativeEnum.create = (values, params) => {
  return new ZodNativeEnum({
    values,
    typeName: ZodFirstPartyTypeKind.ZodNativeEnum,
    ...processCreateParams(params)
  });
};
var ZodPromise = class extends ZodType {
  unwrap() {
    return this._def.type;
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.promise && ctx.common.async === false) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.promise,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const promisified = ctx.parsedType === ZodParsedType.promise ? ctx.data : Promise.resolve(ctx.data);
    return OK(promisified.then((data) => {
      return this._def.type.parseAsync(data, {
        path: ctx.path,
        errorMap: ctx.common.contextualErrorMap
      });
    }));
  }
};
ZodPromise.create = (schema, params) => {
  return new ZodPromise({
    type: schema,
    typeName: ZodFirstPartyTypeKind.ZodPromise,
    ...processCreateParams(params)
  });
};
var ZodEffects = class extends ZodType {
  innerType() {
    return this._def.schema;
  }
  sourceType() {
    return this._def.schema._def.typeName === ZodFirstPartyTypeKind.ZodEffects ? this._def.schema.sourceType() : this._def.schema;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    const effect = this._def.effect || null;
    const checkCtx = {
      addIssue: (arg) => {
        addIssueToContext(ctx, arg);
        if (arg.fatal) {
          status.abort();
        } else {
          status.dirty();
        }
      },
      get path() {
        return ctx.path;
      }
    };
    checkCtx.addIssue = checkCtx.addIssue.bind(checkCtx);
    if (effect.type === "preprocess") {
      const processed = effect.transform(ctx.data, checkCtx);
      if (ctx.common.async) {
        return Promise.resolve(processed).then(async (processed2) => {
          if (status.value === "aborted")
            return INVALID;
          const result = await this._def.schema._parseAsync({
            data: processed2,
            path: ctx.path,
            parent: ctx
          });
          if (result.status === "aborted")
            return INVALID;
          if (result.status === "dirty")
            return DIRTY(result.value);
          if (status.value === "dirty")
            return DIRTY(result.value);
          return result;
        });
      } else {
        if (status.value === "aborted")
          return INVALID;
        const result = this._def.schema._parseSync({
          data: processed,
          path: ctx.path,
          parent: ctx
        });
        if (result.status === "aborted")
          return INVALID;
        if (result.status === "dirty")
          return DIRTY(result.value);
        if (status.value === "dirty")
          return DIRTY(result.value);
        return result;
      }
    }
    if (effect.type === "refinement") {
      const executeRefinement = (acc) => {
        const result = effect.refinement(acc, checkCtx);
        if (ctx.common.async) {
          return Promise.resolve(result);
        }
        if (result instanceof Promise) {
          throw new Error("Async refinement encountered during synchronous parse operation. Use .parseAsync instead.");
        }
        return acc;
      };
      if (ctx.common.async === false) {
        const inner = this._def.schema._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (inner.status === "aborted")
          return INVALID;
        if (inner.status === "dirty")
          status.dirty();
        executeRefinement(inner.value);
        return { status: status.value, value: inner.value };
      } else {
        return this._def.schema._parseAsync({ data: ctx.data, path: ctx.path, parent: ctx }).then((inner) => {
          if (inner.status === "aborted")
            return INVALID;
          if (inner.status === "dirty")
            status.dirty();
          return executeRefinement(inner.value).then(() => {
            return { status: status.value, value: inner.value };
          });
        });
      }
    }
    if (effect.type === "transform") {
      if (ctx.common.async === false) {
        const base = this._def.schema._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (!isValid(base))
          return INVALID;
        const result = effect.transform(base.value, checkCtx);
        if (result instanceof Promise) {
          throw new Error(`Asynchronous transform encountered during synchronous parse operation. Use .parseAsync instead.`);
        }
        return { status: status.value, value: result };
      } else {
        return this._def.schema._parseAsync({ data: ctx.data, path: ctx.path, parent: ctx }).then((base) => {
          if (!isValid(base))
            return INVALID;
          return Promise.resolve(effect.transform(base.value, checkCtx)).then((result) => ({
            status: status.value,
            value: result
          }));
        });
      }
    }
    util.assertNever(effect);
  }
};
ZodEffects.create = (schema, effect, params) => {
  return new ZodEffects({
    schema,
    typeName: ZodFirstPartyTypeKind.ZodEffects,
    effect,
    ...processCreateParams(params)
  });
};
ZodEffects.createWithPreprocess = (preprocess, schema, params) => {
  return new ZodEffects({
    schema,
    effect: { type: "preprocess", transform: preprocess },
    typeName: ZodFirstPartyTypeKind.ZodEffects,
    ...processCreateParams(params)
  });
};
var ZodOptional = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType === ZodParsedType.undefined) {
      return OK(void 0);
    }
    return this._def.innerType._parse(input);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodOptional.create = (type, params) => {
  return new ZodOptional({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodOptional,
    ...processCreateParams(params)
  });
};
var ZodNullable = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType === ZodParsedType.null) {
      return OK(null);
    }
    return this._def.innerType._parse(input);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodNullable.create = (type, params) => {
  return new ZodNullable({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodNullable,
    ...processCreateParams(params)
  });
};
var ZodDefault = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    let data = ctx.data;
    if (ctx.parsedType === ZodParsedType.undefined) {
      data = this._def.defaultValue();
    }
    return this._def.innerType._parse({
      data,
      path: ctx.path,
      parent: ctx
    });
  }
  removeDefault() {
    return this._def.innerType;
  }
};
ZodDefault.create = (type, params) => {
  return new ZodDefault({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodDefault,
    defaultValue: typeof params.default === "function" ? params.default : () => params.default,
    ...processCreateParams(params)
  });
};
var ZodCatch = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const newCtx = {
      ...ctx,
      common: {
        ...ctx.common,
        issues: []
      }
    };
    const result = this._def.innerType._parse({
      data: newCtx.data,
      path: newCtx.path,
      parent: {
        ...newCtx
      }
    });
    if (isAsync(result)) {
      return result.then((result2) => {
        return {
          status: "valid",
          value: result2.status === "valid" ? result2.value : this._def.catchValue({
            get error() {
              return new ZodError(newCtx.common.issues);
            },
            input: newCtx.data
          })
        };
      });
    } else {
      return {
        status: "valid",
        value: result.status === "valid" ? result.value : this._def.catchValue({
          get error() {
            return new ZodError(newCtx.common.issues);
          },
          input: newCtx.data
        })
      };
    }
  }
  removeCatch() {
    return this._def.innerType;
  }
};
ZodCatch.create = (type, params) => {
  return new ZodCatch({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodCatch,
    catchValue: typeof params.catch === "function" ? params.catch : () => params.catch,
    ...processCreateParams(params)
  });
};
var ZodNaN = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.nan) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.nan,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return { status: "valid", value: input.data };
  }
};
ZodNaN.create = (params) => {
  return new ZodNaN({
    typeName: ZodFirstPartyTypeKind.ZodNaN,
    ...processCreateParams(params)
  });
};
var BRAND = /* @__PURE__ */ Symbol("zod_brand");
var ZodBranded = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const data = ctx.data;
    return this._def.type._parse({
      data,
      path: ctx.path,
      parent: ctx
    });
  }
  unwrap() {
    return this._def.type;
  }
};
var ZodPipeline = class _ZodPipeline extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.common.async) {
      const handleAsync = async () => {
        const inResult = await this._def.in._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (inResult.status === "aborted")
          return INVALID;
        if (inResult.status === "dirty") {
          status.dirty();
          return DIRTY(inResult.value);
        } else {
          return this._def.out._parseAsync({
            data: inResult.value,
            path: ctx.path,
            parent: ctx
          });
        }
      };
      return handleAsync();
    } else {
      const inResult = this._def.in._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
      if (inResult.status === "aborted")
        return INVALID;
      if (inResult.status === "dirty") {
        status.dirty();
        return {
          status: "dirty",
          value: inResult.value
        };
      } else {
        return this._def.out._parseSync({
          data: inResult.value,
          path: ctx.path,
          parent: ctx
        });
      }
    }
  }
  static create(a, b) {
    return new _ZodPipeline({
      in: a,
      out: b,
      typeName: ZodFirstPartyTypeKind.ZodPipeline
    });
  }
};
var ZodReadonly = class extends ZodType {
  _parse(input) {
    const result = this._def.innerType._parse(input);
    const freeze = (data) => {
      if (isValid(data)) {
        data.value = Object.freeze(data.value);
      }
      return data;
    };
    return isAsync(result) ? result.then((data) => freeze(data)) : freeze(result);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodReadonly.create = (type, params) => {
  return new ZodReadonly({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodReadonly,
    ...processCreateParams(params)
  });
};
function cleanParams(params, data) {
  const p = typeof params === "function" ? params(data) : typeof params === "string" ? { message: params } : params;
  const p2 = typeof p === "string" ? { message: p } : p;
  return p2;
}
function custom(check, _params = {}, fatal) {
  if (check)
    return ZodAny.create().superRefine((data, ctx) => {
      const r = check(data);
      if (r instanceof Promise) {
        return r.then((r2) => {
          if (!r2) {
            const params = cleanParams(_params, data);
            const _fatal = params.fatal ?? fatal ?? true;
            ctx.addIssue({ code: "custom", ...params, fatal: _fatal });
          }
        });
      }
      if (!r) {
        const params = cleanParams(_params, data);
        const _fatal = params.fatal ?? fatal ?? true;
        ctx.addIssue({ code: "custom", ...params, fatal: _fatal });
      }
      return;
    });
  return ZodAny.create();
}
var late = {
  object: ZodObject.lazycreate
};
var ZodFirstPartyTypeKind;
(function(ZodFirstPartyTypeKind2) {
  ZodFirstPartyTypeKind2["ZodString"] = "ZodString";
  ZodFirstPartyTypeKind2["ZodNumber"] = "ZodNumber";
  ZodFirstPartyTypeKind2["ZodNaN"] = "ZodNaN";
  ZodFirstPartyTypeKind2["ZodBigInt"] = "ZodBigInt";
  ZodFirstPartyTypeKind2["ZodBoolean"] = "ZodBoolean";
  ZodFirstPartyTypeKind2["ZodDate"] = "ZodDate";
  ZodFirstPartyTypeKind2["ZodSymbol"] = "ZodSymbol";
  ZodFirstPartyTypeKind2["ZodUndefined"] = "ZodUndefined";
  ZodFirstPartyTypeKind2["ZodNull"] = "ZodNull";
  ZodFirstPartyTypeKind2["ZodAny"] = "ZodAny";
  ZodFirstPartyTypeKind2["ZodUnknown"] = "ZodUnknown";
  ZodFirstPartyTypeKind2["ZodNever"] = "ZodNever";
  ZodFirstPartyTypeKind2["ZodVoid"] = "ZodVoid";
  ZodFirstPartyTypeKind2["ZodArray"] = "ZodArray";
  ZodFirstPartyTypeKind2["ZodObject"] = "ZodObject";
  ZodFirstPartyTypeKind2["ZodUnion"] = "ZodUnion";
  ZodFirstPartyTypeKind2["ZodDiscriminatedUnion"] = "ZodDiscriminatedUnion";
  ZodFirstPartyTypeKind2["ZodIntersection"] = "ZodIntersection";
  ZodFirstPartyTypeKind2["ZodTuple"] = "ZodTuple";
  ZodFirstPartyTypeKind2["ZodRecord"] = "ZodRecord";
  ZodFirstPartyTypeKind2["ZodMap"] = "ZodMap";
  ZodFirstPartyTypeKind2["ZodSet"] = "ZodSet";
  ZodFirstPartyTypeKind2["ZodFunction"] = "ZodFunction";
  ZodFirstPartyTypeKind2["ZodLazy"] = "ZodLazy";
  ZodFirstPartyTypeKind2["ZodLiteral"] = "ZodLiteral";
  ZodFirstPartyTypeKind2["ZodEnum"] = "ZodEnum";
  ZodFirstPartyTypeKind2["ZodEffects"] = "ZodEffects";
  ZodFirstPartyTypeKind2["ZodNativeEnum"] = "ZodNativeEnum";
  ZodFirstPartyTypeKind2["ZodOptional"] = "ZodOptional";
  ZodFirstPartyTypeKind2["ZodNullable"] = "ZodNullable";
  ZodFirstPartyTypeKind2["ZodDefault"] = "ZodDefault";
  ZodFirstPartyTypeKind2["ZodCatch"] = "ZodCatch";
  ZodFirstPartyTypeKind2["ZodPromise"] = "ZodPromise";
  ZodFirstPartyTypeKind2["ZodBranded"] = "ZodBranded";
  ZodFirstPartyTypeKind2["ZodPipeline"] = "ZodPipeline";
  ZodFirstPartyTypeKind2["ZodReadonly"] = "ZodReadonly";
})(ZodFirstPartyTypeKind || (ZodFirstPartyTypeKind = {}));
var instanceOfType = (cls, params = {
  message: `Input not instance of ${cls.name}`
}) => custom((data) => data instanceof cls, params);
var stringType = ZodString.create;
var numberType = ZodNumber.create;
var nanType = ZodNaN.create;
var bigIntType = ZodBigInt.create;
var booleanType = ZodBoolean.create;
var dateType = ZodDate.create;
var symbolType = ZodSymbol.create;
var undefinedType = ZodUndefined.create;
var nullType = ZodNull.create;
var anyType = ZodAny.create;
var unknownType = ZodUnknown.create;
var neverType = ZodNever.create;
var voidType = ZodVoid.create;
var arrayType = ZodArray.create;
var objectType = ZodObject.create;
var strictObjectType = ZodObject.strictCreate;
var unionType = ZodUnion.create;
var discriminatedUnionType = ZodDiscriminatedUnion.create;
var intersectionType = ZodIntersection.create;
var tupleType = ZodTuple.create;
var recordType = ZodRecord.create;
var mapType = ZodMap.create;
var setType = ZodSet.create;
var functionType = ZodFunction.create;
var lazyType = ZodLazy.create;
var literalType = ZodLiteral.create;
var enumType = ZodEnum.create;
var nativeEnumType = ZodNativeEnum.create;
var promiseType = ZodPromise.create;
var effectsType = ZodEffects.create;
var optionalType = ZodOptional.create;
var nullableType = ZodNullable.create;
var preprocessType = ZodEffects.createWithPreprocess;
var pipelineType = ZodPipeline.create;
var ostring = () => stringType().optional();
var onumber = () => numberType().optional();
var oboolean = () => booleanType().optional();
var coerce = {
  string: ((arg) => ZodString.create({ ...arg, coerce: true })),
  number: ((arg) => ZodNumber.create({ ...arg, coerce: true })),
  boolean: ((arg) => ZodBoolean.create({
    ...arg,
    coerce: true
  })),
  bigint: ((arg) => ZodBigInt.create({ ...arg, coerce: true })),
  date: ((arg) => ZodDate.create({ ...arg, coerce: true }))
};
var NEVER = INVALID;

// src/answer-schema.ts
var ANSWER_SCHEMA_VERSION = "1.0";
var ITEM_KEY = /^[A-Z0-9]{1,16}$/;
var ATTACHMENT_KEY = /^[A-Z0-9]{1,16}$/;
var SAVED_CARD_ID = /^EC-[A-Z0-9]+-\d{4}$/;
var CHAT_CARD_ID = /^CHAT-[A-Z0-9][A-Z0-9_-]{0,62}$/;
var pageSourceSchema = external_exports.enum(["exact", "approximate", "none"]);
var supportTierSchema = external_exports.enum(["full_text", "abstract"]);
var chatCardSchema = external_exports.object({
  card_id: external_exports.string().min(1),
  item_key: external_exports.string().regex(ITEM_KEY),
  attachment_key: external_exports.string().regex(ATTACHMENT_KEY).nullable().optional(),
  quote: external_exports.string(),
  claim: external_exports.string().optional().nullable(),
  page: external_exports.number().int().nullable().optional(),
  page_label: external_exports.string().nullable().optional(),
  page_source: pageSourceSchema,
  support_tier: supportTierSchema.optional(),
  quote_verified: external_exports.boolean().optional(),
  verification: external_exports.enum(["schema_only", "unverified", "quote_match"]).optional()
}).strict();
var chatAnswerSchema = external_exports.object({
  schema_version: external_exports.literal(ANSWER_SCHEMA_VERSION),
  answer_markdown: external_exports.string(),
  cards: external_exports.array(chatCardSchema),
  handoff: external_exports.object({
    item_key: external_exports.string().regex(ITEM_KEY),
    question: external_exports.string(),
    next_step: external_exports.literal("host_agent_draft")
  }).strict().optional()
}).strict();
var ANSWER_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["schema_version", "answer_markdown", "cards"],
  properties: {
    schema_version: { type: "string", const: "1.0" },
    answer_markdown: { type: "string" },
    cards: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["card_id", "item_key", "quote", "page_source"],
        properties: {
          card_id: { type: "string" },
          item_key: { type: "string" },
          attachment_key: { type: ["string", "null"] },
          quote: { type: "string" },
          claim: { type: ["string", "null"] },
          page: { type: ["integer", "null"] },
          page_label: { type: ["string", "null"] },
          page_source: { type: "string", enum: ["exact", "approximate", "none"] },
          support_tier: { type: "string", enum: ["full_text", "abstract"] }
        }
      }
    },
    handoff: {
      type: "object",
      additionalProperties: false,
      required: ["item_key", "question", "next_step"],
      properties: {
        item_key: { type: "string" },
        question: { type: "string" },
        next_step: { type: "string", const: "host_agent_draft" }
      }
    }
  }
};
function pageLabel(value) {
  if (value == null) return null;
  return value.trim() ? value : null;
}
function attachmentKey(value) {
  if (value == null) return null;
  return ATTACHMENT_KEY.test(value) ? value : null;
}
function extractJsonObject(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}
function cardPageRules(card) {
  const page = card.page === void 0 ? null : card.page;
  const label = pageLabel(card.page_label ?? null);
  if (page !== null && (!Number.isInteger(page) || page < 1)) return "page must be a positive integer or null";
  if (card.page_source === "none" && (page !== null || label !== null)) {
    return "page_source none cannot carry a page or label";
  }
  if (card.page_source === "exact" && (page === null || attachmentKey(card.attachment_key ?? null) === null)) {
    return "page_source exact requires a physical page and PDF attachment_key";
  }
  return null;
}
function validateChatAnswer(raw, scopeItemKey) {
  const parsed = chatAnswerSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues[0]?.message ?? "answer failed schema validation", raw: stringifyRaw(raw) };
  }
  if (!/\S/.test(parsed.data.answer_markdown)) {
    return { ok: false, reason: "answer_markdown is empty", raw: stringifyRaw(raw) };
  }
  const kept = [];
  let dropped = 0;
  for (const card of parsed.data.cards) {
    if (card.item_key !== scopeItemKey) {
      dropped += 1;
      continue;
    }
    if (!CHAT_CARD_ID.test(card.card_id) || SAVED_CARD_ID.test(card.card_id)) {
      dropped += 1;
      continue;
    }
    if (!/\S/.test(card.quote)) {
      dropped += 1;
      continue;
    }
    if (cardPageRules(card)) {
      dropped += 1;
      continue;
    }
    kept.push({
      ...card,
      attachment_key: attachmentKey(card.attachment_key ?? null),
      page: card.page ?? null,
      page_label: pageLabel(card.page_label ?? null),
      claim: card.claim && /\S/.test(card.claim) ? card.claim : null,
      quote_verified: false,
      verification: "schema_only"
    });
  }
  return {
    ok: true,
    dropped_cards: dropped,
    answer: {
      ...parsed.data,
      cards: kept,
      handoff: parsed.data.handoff ?? {
        item_key: scopeItemKey,
        question: "",
        next_step: "host_agent_draft"
      }
    }
  };
}
function validateChatAnswerText(text, scopeItemKey) {
  const extracted = extractJsonObject(text);
  if (extracted == null) {
    return { ok: false, reason: "final message is not JSON for the chat answer schema", raw: text };
  }
  return validateChatAnswer(extracted, scopeItemKey);
}
function stringifyRaw(raw) {
  if (typeof raw === "string") return raw;
  try {
    return JSON.stringify(raw);
  } catch {
    return String(raw);
  }
}

// src/cursor-home.ts
import { writeFileSync as writeFileSync4 } from "node:fs";
import { homedir as homedir4 } from "node:os";
import { join as join4 } from "node:path";

// src/cli-home.ts
import { existsSync as existsSync5, lstatSync, realpathSync } from "node:fs";
import { homedir as homedir3 } from "node:os";
import { resolve as resolve2 } from "node:path";
var CliHomeError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "CliHomeError";
  }
};
function resolvedOrSelf(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve2(path);
  }
}
function assertDedicatedCliHome(options) {
  const home = options.home ?? homedir3();
  if (!existsSync5(options.dedicated)) {
    throw new CliHomeError(`dedicated ${options.label} is missing`);
  }
  const stat2 = lstatSync(options.dedicated);
  if (stat2.isSymbolicLink()) {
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

// src/mcp-session.ts
import { writeFileSync as writeFileSync3 } from "node:fs";
import { join as join3 } from "node:path";

// src/plugin-root.ts
import { existsSync as existsSync6 } from "node:fs";
import { dirname as dirname2, join as join2, resolve as resolve3 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
function zoteroBundlePath(pluginRoot) {
  return join2(pluginRoot, "runtime", "bundle", "index.mjs");
}
function mcpReady(pluginRoot) {
  return Boolean(pluginRoot && existsSync6(zoteroBundlePath(pluginRoot)));
}
function looksLikePluginRoot(dir) {
  return existsSync6(zoteroBundlePath(dir));
}
function discoverPluginRoot(env = process.env, startDir = dirname2(fileURLToPath2(import.meta.url))) {
  const explicit = env.AGENT_CHAT_PLUGIN_ROOT?.trim() || env.XPOLAR_PLUGIN_ROOT?.trim();
  if (explicit && looksLikePluginRoot(explicit)) return resolve3(explicit);
  let dir = resolve3(startDir);
  for (let i = 0; i < 8; i += 1) {
    if (looksLikePluginRoot(dir)) return dir;
    const parent = dirname2(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

// src/mcp-session.ts
function mcpServerEnv() {
  return {
    LITERATURE_ZOTERO_MCP_TOOL_PROFILE: "workbench",
    ZOTEUS_LOCAL: "auto",
    ZOTEUS_EMBEDDINGS: "off",
    ZOTEUS_READ_ONLY: "true"
  };
}
function buildMcpConfig(launch) {
  return {
    mcpServers: {
      [MCP_SERVER_ID]: {
        command: launch.nodePath,
        args: [zoteroBundlePath(launch.pluginRoot)],
        env: mcpServerEnv()
      }
    }
  };
}
function writeSessionMcpConfig(sessionDir, launch) {
  ensurePrivateDir(sessionDir);
  const path = join3(sessionDir, "mcp.json");
  writeFileSync3(path, `${JSON.stringify(buildMcpConfig(launch), null, 2)}
`, { encoding: "utf8", mode: 384 });
  chmodPrivateFile(path);
  return path;
}

// src/cursor-home.ts
function assertDedicatedCursorConfigDir(configDir, home = homedir4()) {
  assertDedicatedCliHome({
    dedicated: configDir,
    forbidden: [defaultCursorConfigDir(home)],
    label: "~/.cursor",
    home
  });
}
function prepareDedicatedCursorConfig(options) {
  const home = options.home ?? homedir4();
  const configDir = dedicatedCursorConfigDir(options.dataDir);
  ensurePrivateDir(configDir);
  assertDedicatedCursorConfigDir(configDir, home);
  const mcpPath = join4(configDir, "mcp.json");
  writeFileSync4(
    mcpPath,
    `${JSON.stringify(buildMcpConfig({ nodePath: options.nodePath, pluginRoot: options.pluginRoot }), null, 2)}
`,
    { encoding: "utf8", mode: 384 }
  );
  chmodPrivateFile(mcpPath);
  return configDir;
}

// src/discovery.ts
import { accessSync, constants, existsSync as existsSync7, statSync as statSync2 } from "node:fs";
import { homedir as homedir5 } from "node:os";
import { posix as posix3, win32 as win323 } from "node:path";
function pathApi2(platform) {
  return platform === "win32" ? win323 : posix3;
}
function pathDelimiter2(platform) {
  return platform === "win32" ? ";" : ":";
}
function binaryStems(id) {
  if (id === "agent") return ["agent", "cursor-agent", "grok"];
  return [id];
}
function binaryNames(id, platform) {
  const stems = binaryStems(id);
  if (platform === "win32") {
    return stems.flatMap((stem) => [`${stem}.exe`, `${stem}.cmd`, `${stem}.bat`, stem]);
  }
  return stems;
}
function isExecutable(path, platform) {
  try {
    if (!existsSync7(path) || !statSync2(path).isFile()) return false;
    if (platform === "win32") return true;
    if (/\.(?:mjs|cjs|js)$/i.test(path)) return true;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
function wellKnownBinDirs(env = process.env, platform = process.platform, home = homedir5()) {
  const joinPath = pathApi2(platform).join;
  const extras = guiBinDirs(env, platform, home);
  if (platform === "win32") {
    const appData = env.APPDATA?.trim() || joinPath(home, "AppData", "Roaming");
    const local = env.LOCALAPPDATA?.trim() || joinPath(home, "AppData", "Local");
    return uniqueDirs([
      joinPath(appData, "npm"),
      joinPath(local, "Programs", "claude"),
      joinPath(local, "Programs", "codex"),
      joinPath(local, "Programs", "cursor"),
      joinPath(local, "AnthropicClaude"),
      joinPath(home, ".local", "bin"),
      joinPath(home, ".grok", "bin"),
      ...extras
    ], platform);
  }
  return uniqueDirs([
    joinPath(home, ".local", "bin"),
    "/usr/local/bin",
    "/opt/homebrew/bin",
    joinPath(home, ".npm-global", "bin"),
    joinPath(home, "n", "bin"),
    joinPath(home, ".claude", "local"),
    joinPath(home, ".grok", "bin"),
    ...extras
  ], platform);
}
function uniqueDirs(dirs, platform) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const dir of dirs) {
    const key = platform === "win32" ? dir.toLowerCase() : dir;
    if (!dir || seen.has(key)) continue;
    seen.add(key);
    out.push(dir);
  }
  return out;
}
function rebuildPath(env = process.env, platform = process.platform, home = homedir5()) {
  const delim = pathDelimiter2(platform);
  const current = (env.PATH ?? env.Path ?? "").split(delim).filter(Boolean);
  const extra = wellKnownBinDirs(env, platform, home);
  const seen = /* @__PURE__ */ new Set();
  const merged = [];
  for (const dir of [...current, ...extra]) {
    const key = platform === "win32" ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(dir);
  }
  return merged.join(delim);
}
function findOnPath(id, pathValue, platform = process.platform) {
  const joinPath = pathApi2(platform).join;
  for (const dir of pathValue.split(pathDelimiter2(platform))) {
    if (!dir) continue;
    for (const name of binaryNames(id, platform)) {
      const candidate = joinPath(dir, name);
      if (isExecutable(candidate, platform)) return candidate;
    }
  }
  return null;
}
function discoverCli(options) {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const home = options.home ?? homedir5();
  if (options.overridePath && isExecutable(options.overridePath, platform)) {
    return { path: options.overridePath };
  }
  const pathValue = rebuildPath(env, platform, home);
  const fromPath = findOnPath(options.id, pathValue, platform);
  if (fromPath) return { path: fromPath };
  for (const dir of wellKnownBinDirs(env, platform, home)) {
    for (const name of binaryNames(options.id, platform)) {
      const candidate = pathApi2(platform).join(dir, name);
      if (isExecutable(candidate, platform)) return { path: candidate };
    }
  }
  return { path: null };
}

// src/grok-home.ts
import { copyFileSync, existsSync as existsSync8, lstatSync as lstatSync2, unlinkSync as unlinkSync2, writeFileSync as writeFileSync5 } from "node:fs";
import { homedir as homedir6 } from "node:os";
import { join as join5 } from "node:path";

// src/allowlist.ts
var READ_ONLY_MCP_TOOLS = [
  "zotero_whoami",
  "zotero_get_item",
  "zotero_fulltext_context",
  "zotero_get_fulltext",
  "close_reading_annotations",
  "close_reading_get",
  "setup_status"
];
var ALLOWED = new Set(READ_ONLY_MCP_TOOLS);
var CLAUDE_BUILTIN_DENY = /* @__PURE__ */ new Set([
  "Bash",
  "Edit",
  "Write",
  "NotebookEdit",
  "WebFetch",
  "WebSearch",
  "Read",
  "Glob",
  "Grep",
  "Agent",
  "Skill",
  "run_shell_command",
  "write_file",
  "replace",
  "read_file",
  "read_many_files",
  "glob",
  "grep_search",
  "search_file_content",
  "list_directory",
  "google_web_search",
  "web_fetch",
  "run_terminal_cmd",
  "search_replace",
  "list_dir",
  "grep",
  "Shell"
]);
function claudeAllowedToolNames() {
  return READ_ONLY_MCP_TOOLS.map((tool) => `mcp__${MCP_SERVER_ID}__${tool}`);
}
function claudeDisallowedToolNames() {
  return [...CLAUDE_BUILTIN_DENY];
}
function normalizeToolName(raw) {
  const trimmed = raw.trim();
  const mcp = /^mcp__([^_]+(?:_[^_]+)*)__(.+)$/.exec(trimmed);
  if (mcp?.[1] && mcp[2]) return { server: mcp[1], tool: mcp[2] };
  const underscored = /^([a-z0-9-]+)__(.+)$/.exec(trimmed);
  if (underscored?.[1] && underscored[2]) return { server: underscored[1], tool: underscored[2] };
  const dotted = /^([a-z0-9-]+)\.([A-Za-z0-9_]+)$/.exec(trimmed);
  if (dotted?.[1] && dotted[2]) return { server: dotted[1], tool: dotted[2] };
  return { tool: trimmed };
}
function isAllowlistedMcpTool(raw, serverHint) {
  const parsed = normalizeToolName(raw);
  const server = serverHint || parsed.server;
  if (server && server !== MCP_SERVER_ID) return false;
  if (CLAUDE_BUILTIN_DENY.has(parsed.tool)) return false;
  return ALLOWED.has(parsed.tool);
}
function denyReason(raw, serverHint) {
  if (isAllowlistedMcpTool(raw, serverHint)) return null;
  const parsed = normalizeToolName(raw);
  if (parsed.server && parsed.server !== MCP_SERVER_ID) {
    return `MCP server ${parsed.server} is not loaded for chat`;
  }
  if (CLAUDE_BUILTIN_DENY.has(parsed.tool) || parsed.tool === "web_search") {
    return `built-in tool ${parsed.tool} is disabled`;
  }
  return `tool ${parsed.tool} is outside the read-only allowlist`;
}

// src/grok-home.ts
function tomlString(value) {
  return JSON.stringify(value);
}
function tomlStringArray(values) {
  return `[${values.map((value) => tomlString(value)).join(", ")}]`;
}
function renderGrokConfig(options) {
  const env = mcpServerEnv();
  const envLines = Object.entries(env).map(([key, value]) => `${key} = ${tomlString(value)}`).join("\n");
  return [
    "[cli]",
    "auto_update = false",
    "",
    `[mcp_servers.${MCP_SERVER_ID}]`,
    `command = ${tomlString(options.nodePath)}`,
    `args = [${tomlString(zoteroBundlePath(options.pluginRoot))}]`,
    "enabled = true",
    "startup_timeout_sec = 30",
    "tool_timeout_sec = 60",
    `enabled_tools = ${tomlStringArray(READ_ONLY_MCP_TOOLS)}`,
    "",
    `[mcp_servers.${MCP_SERVER_ID}.env]`,
    envLines,
    ""
  ].join("\n");
}
function assertDedicatedGrokHome(grokHome, home = homedir6()) {
  assertDedicatedCliHome({
    dedicated: grokHome,
    forbidden: [defaultGrokHome(home)],
    label: "~/.grok",
    home
  });
}
function prepareDedicatedGrokHome(options) {
  const home = options.home ?? homedir6();
  const grokHome = dedicatedGrokHome(options.dataDir);
  ensurePrivateDir(grokHome);
  assertDedicatedGrokHome(grokHome, home);
  const sourceAuth = join5(defaultGrokHome(home), "auth.json");
  const destAuth = join5(grokHome, "auth.json");
  if (existsSync8(sourceAuth) && lstatSync2(sourceAuth).isFile()) {
    copyFileSync(sourceAuth, destAuth);
    chmodPrivateFile(destAuth);
  } else if (existsSync8(destAuth)) {
    unlinkSync2(destAuth);
  }
  const configPath = join5(grokHome, "config.toml");
  writeFileSync5(configPath, renderGrokConfig({ nodePath: options.nodePath, pluginRoot: options.pluginRoot }), {
    encoding: "utf8",
    mode: 384
  });
  chmodPrivateFile(configPath);
  return grokHome;
}

// src/prompt.ts
var SELECTION_CAP = 4e3;
var QUESTION_CAP = 8e3;
function capText(value, max) {
  if (!value) return void 0;
  return value.length > max ? value.slice(0, max) : value;
}
function buildTurnPrompt(ctx) {
  const zh = ctx.locale === "zh";
  const lines = [
    zh ? "\u4F60\u662F XPOLAR \u7684\u53EA\u8BFB\u6587\u732E\u52A9\u624B\u3002\u53EA\u6839\u636E\u5F53\u524D\u8FD9\u4E00\u7BC7\u6587\u732E\u56DE\u7B54\uFF0C\u4E0D\u8981\u6539\u56FE\u4E66\u9986\uFF0C\u4E0D\u8981\u5BFC\u51FA\uFF0C\u4E0D\u8981\u8BBF\u95EE Sci-Hub \u6216\u5176\u4ED6\u5F71\u5B50\u56FE\u4E66\u9986\u3002" : "You are the XPOLAR read-only literature assistant. Answer only from the current item. Do not mutate the library, export files, or fetch from Sci-Hub or any other shadow library.",
    zh ? "\u5148\u8C03\u7528 zotero_get_item \u548C zotero_get_fulltext\uFF08precise_pages: true\uFF09\u3002\u53EA\u80FD\u4F7F\u7528\u5141\u8BB8\u7684\u53EA\u8BFB MCP \u5DE5\u5177\u3002" : "Call zotero_get_item and zotero_get_fulltext with precise_pages: true. Use only the allowlisted read-only MCP tools.",
    zh ? "\u5982\u679C\u53EA\u6709\u6458\u8981\uFF0C\u660E\u786E\u8BF4\u300C\u4EC5\u6709\u6458\u8981\u300D\u3002\u4E0D\u8981\u7F16\u9020\u9875\u7801\u3002\u5F15\u8BED\u5FC5\u987B\u6765\u81EA\u5DE5\u5177\u7ED3\u679C\u3002" : 'If the item is abstract-only, say "abstract only". Never invent a page. Quotes must come from tool results.',
    zh ? "\u6700\u540E\u53EA\u8F93\u51FA\u4E00\u4E2A JSON \u5BF9\u8C61\uFF0C\u5B57\u6BB5\u4E3A schema_version\u3001answer_markdown\u3001cards\u3001handoff\u3002\u5361\u7247 card_id \u4F7F\u7528 CHAT- \u524D\u7F00\uFF0C\u4E0D\u8981\u4F7F\u7528 EC- \u4FDD\u5B58\u5361\u7F16\u53F7\u3002" : "Finally output only one JSON object with schema_version, answer_markdown, cards, and handoff. Use CHAT- card ids, never saved EC- ids.",
    "",
    `item_key: ${ctx.item_key}`
  ];
  if (ctx.title) lines.push(`title: ${ctx.title}`);
  if (ctx.library_type) lines.push(`library_type: ${ctx.library_type}`);
  if (ctx.library_id !== void 0) lines.push(`library_id: ${ctx.library_id}`);
  if (ctx.attachment_key) lines.push(`attachment_key: ${ctx.attachment_key}`);
  if (ctx.pdf_path) lines.push(`pdf_path: ${ctx.pdf_path}`);
  if (ctx.page) lines.push(`page: ${ctx.page}`);
  const selection = capText(ctx.selection, SELECTION_CAP);
  if (selection) lines.push(`selection: ${selection}`);
  lines.push("", zh ? "\u95EE\u9898\uFF1A" : "Question:", capText(ctx.question, QUESTION_CAP) ?? ctx.question);
  return lines.join("\n");
}

// src/spawn.ts
import { spawn as spawn2 } from "node:child_process";
import { existsSync as existsSync9 } from "node:fs";
import { extname } from "node:path";
var BATCH = /\.(?:cmd|bat)$/i;
var CMD_META = /[\s\t"&|<>^()!%]/;
var SCRIPT = /\.(?:mjs|cjs|js)$/i;
function quoteCmdArg(arg) {
  if (/[\0\r\n]/.test(arg)) throw new Error("command arguments cannot contain newlines");
  if (arg.length === 0) return '""';
  if (!CMD_META.test(arg)) return arg;
  return `"${arg.replace(/"/g, '""')}"`;
}
function cmdCommandLine(command, args) {
  return `"${[command, ...args].map((arg) => quoteCmdArg(arg)).join(" ")}"`;
}
function resolveSpawn(command, args) {
  if (SCRIPT.test(command) || existsSync9(command) && SCRIPT.test(extname(command))) {
    return { command: process.execPath, args: [command, ...args], verbatim: false };
  }
  if (process.platform !== "win32") {
    return { command, args, verbatim: false };
  }
  if (BATCH.test(command)) {
    return {
      command: "cmd.exe",
      args: ["/d", "/s", "/c", cmdCommandLine(command, args)],
      verbatim: true
    };
  }
  return { command, args, verbatim: false };
}
function spawnStreaming(command, args, options = {}) {
  const plan = resolveSpawn(command, args);
  const spawnOptions = {
    cwd: options.cwd,
    env: options.env,
    shell: false,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    detached: options.detached ?? process.platform !== "win32"
  };
  if (plan.verbatim) spawnOptions.windowsVerbatimArguments = true;
  return spawn2(plan.command, plan.args, spawnOptions);
}
function killProcessTree(child, graceMs = 400) {
  if (!child.pid) return;
  if (process.platform === "win32") {
    spawn2("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    return;
  }
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    try {
      child.kill("SIGTERM");
    } catch {
    }
  }
  setTimeout(() => {
    if (child.exitCode !== null || child.signalCode) return;
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      try {
        child.kill("SIGKILL");
      } catch {
      }
    }
  }, graceMs).unref();
}

// src/run-cli.ts
function runCli(command, args, options = {}) {
  return new Promise((resolve6, reject) => {
    const child = spawnStreaming(command, args, {
      cwd: options.cwd,
      env: options.env,
      detached: false
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
    }, options.timeoutMs ?? 15e3);
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve6({ status, stdout, stderr });
    });
  });
}
function parseVersion(output) {
  const match = output.match(/(\d+\.\d+(?:\.\d+)?(?:[-+][A-Za-z0-9.]+)?)/);
  return match?.[1] ?? (output.trim() || null);
}

// src/adapters/claude-parse.ts
function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function contentBlocks(message) {
  const rec = asRecord(message);
  const content = rec?.content;
  if (!Array.isArray(content)) return [];
  return content.map(asRecord).filter((block) => Boolean(block));
}
function claudeEventsFromJson(value) {
  const rec = asRecord(value);
  if (!rec) return [];
  const events = [];
  const type = typeof rec.type === "string" ? rec.type : "";
  if (type === "stream_event") {
    const event = asRecord(rec.event);
    const delta = asRecord(event?.delta);
    if (delta?.type === "text_delta" && typeof delta.text === "string" && delta.text) {
      events.push({ type: "token", text: delta.text });
    }
  }
  if (type === "assistant") {
    for (const block of contentBlocks(rec.message)) {
      if (block.type === "tool_use" && typeof block.name === "string") {
        events.push({ type: "tool", name: block.name });
      }
    }
  }
  if (type === "result") {
    const structured = rec.structured_output;
    const text = typeof rec.result === "string" ? rec.result : structured ? JSON.stringify(structured) : "";
    if (rec.is_error === true) {
      events.push({
        type: "error",
        code: "cli_error",
        message: text || "Claude Code returned an error"
      });
    } else {
      events.push({ type: "final", text, structured });
    }
  }
  return events;
}
function firstDisallowedClaudeTool(events) {
  for (const event of events) {
    if (event.type !== "tool") continue;
    const reason = denyReason(event.name, event.server);
    if (reason) return reason;
  }
  return null;
}

// src/adapters/agent-parse.ts
function asRecord2(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function textOf(value) {
  if (typeof value === "string") return value;
  const rec = asRecord2(value);
  if (typeof rec?.text === "string") return rec.text;
  if (typeof rec?.data === "string") return rec.data;
  return "";
}
function grokUseToolTarget(rawInput) {
  let input = rawInput;
  if (typeof input === "string") {
    try {
      input = JSON.parse(input);
    } catch {
      return null;
    }
  }
  const rec = asRecord2(input);
  if (!rec) return null;
  const qualified = typeof rec.tool_name === "string" ? rec.tool_name : typeof rec.toolName === "string" ? rec.toolName : "";
  if (!qualified) return null;
  const split = /^([A-Za-z0-9-]+)__(.+)$/.exec(qualified);
  if (split?.[1] && split[2]) return { name: split[2], server: split[1] };
  return { name: qualified };
}
function cursorToolName(toolCall) {
  if (!toolCall) return null;
  const fn = asRecord2(toolCall.function);
  if (typeof fn?.name === "string" && fn.name) return { name: fn.name };
  const mcp = asRecord2(toolCall.mcpToolCall);
  if (mcp) {
    const args = asRecord2(mcp.args) ?? mcp;
    const name = typeof args.toolName === "string" && args.toolName || typeof args.name === "string" && args.name || typeof mcp.toolName === "string" && mcp.toolName || "";
    const server = typeof args.providerIdentifier === "string" && args.providerIdentifier || typeof args.serverIdentifier === "string" && args.serverIdentifier || typeof args.server === "string" && args.server || void 0;
    return name ? { name, server } : { name: "mcpToolCall" };
  }
  for (const [key, value] of Object.entries(toolCall)) {
    const rec = asRecord2(value);
    if (!rec) continue;
    const name = typeof rec.name === "string" ? rec.name : typeof rec.tool === "string" ? rec.tool : key;
    const server = typeof rec.server === "string" ? rec.server : void 0;
    if (name) return { name, server };
  }
  return null;
}
function grokEventsFromJson(value) {
  const rec = asRecord2(value);
  if (!rec) return [];
  const type = typeof rec.type === "string" ? rec.type : "";
  const events = [];
  if (type === "text") {
    const text = textOf(rec.data) || textOf(rec.text);
    if (text) events.push({ type: "token", text });
  }
  if (type === "tool_call") {
    const name = typeof rec.toolName === "string" ? rec.toolName : typeof rec.tool === "string" ? rec.tool : "";
    const server = typeof rec.server === "string" ? rec.server : void 0;
    if (name === "search_tool") {
    } else if (name === "use_tool") {
      const target = grokUseToolTarget(rec.rawInput ?? rec.raw_input);
      if (target) events.push({ type: "tool", name: target.name, server: target.server });
      else events.push({ type: "tool", name: "use_tool" });
    } else if (name) {
      events.push({ type: "tool", name, server });
    }
  }
  if (type === "end") {
    const structured = rec.structuredOutput ?? rec.structured_output;
    const text = typeof rec.text === "string" && rec.text || (structured ? JSON.stringify(structured) : "") || textOf(rec.data);
    events.push({ type: "final", text, structured });
  }
  if (type === "error") {
    const message = typeof rec.message === "string" ? rec.message : "Grok Build turn failed";
    const unauthorized = /401|unauthor|not logged|sign in|not authenticated/i.test(message);
    events.push({ type: "error", code: unauthorized ? "signed_out" : "cli_error", message });
  }
  if (type === "result" || type === "assistant" || type === "stream_event") {
    events.push(...claudeEventsFromJson(value));
  }
  return events;
}
function cursorEventsFromJson(value) {
  const rec = asRecord2(value);
  if (!rec) return [];
  const events = [];
  const type = typeof rec.type === "string" ? rec.type : "";
  if (type === "assistant") {
    const message = asRecord2(rec.message);
    const content = message?.content;
    const partial = rec.timestamp_ms != null && rec.model_call_id == null;
    if (partial && Array.isArray(content)) {
      for (const block of content) {
        const item = asRecord2(block);
        if (item?.type === "text" && typeof item.text === "string" && item.text) {
          events.push({ type: "token", text: item.text });
        }
        if (item?.type === "tool_use" && typeof item.name === "string") {
          events.push({ type: "tool", name: item.name });
        }
      }
    }
  }
  if (type === "tool_call" && (rec.subtype === "started" || rec.subtype == null)) {
    const parsed = cursorToolName(asRecord2(rec.tool_call));
    if (parsed) events.push({ type: "tool", name: parsed.name, server: parsed.server });
  }
  if (type === "result") {
    const structured = rec.structured_output ?? rec.structuredOutput;
    const text = typeof rec.result === "string" ? rec.result : structured ? JSON.stringify(structured) : "";
    if (rec.is_error === true) {
      events.push({ type: "error", code: "cli_error", message: text || "Cursor Agent returned an error" });
    } else {
      events.push({ type: "final", text, structured });
    }
  }
  if (type === "error") {
    const message = typeof rec.message === "string" ? rec.message : "Cursor Agent error";
    events.push({ type: "error", code: "cli_error", message });
  }
  return events;
}
function firstDisallowedAgentTool(events) {
  for (const event of events) {
    if (event.type !== "tool") continue;
    const reason = denyReason(event.name, event.server);
    if (reason) return reason;
  }
  return null;
}

// src/adapters/jsonl.ts
function splitJsonl(buffer) {
  const parts = buffer.split(/\r?\n/);
  const rest = parts.pop() ?? "";
  return { lines: parts.filter((line) => line.trim()), rest };
}
function parseJsonLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

// src/adapters/stream-turn.ts
function runStreamingTurn(options) {
  return new Promise((resolve6, reject) => {
    const child = spawnStreaming(options.command, options.args, {
      cwd: options.cwd,
      env: options.env
    });
    let stdout = "";
    let rest = "";
    let finalText = "";
    let structured;
    let settled = false;
    let sawToken = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      options.setCancel(null);
      killProcessTree(child);
      reject(error);
    };
    const succeed = () => {
      if (settled) return;
      settled = true;
      options.setCancel(null);
      resolve6({ finalText, structured });
    };
    options.setCancel(() => fail(Object.assign(new Error("cancelled"), { code: "cancelled" })));
    const whole = setTimeout(
      () => fail(Object.assign(new Error("turn timeout"), { code: "timeout" })),
      options.turn.timeoutMs
    );
    const first = setTimeout(() => {
      if (!sawToken) fail(Object.assign(new Error("first token timeout"), { code: "first_token_timeout" }));
    }, options.turn.firstTokenTimeoutMs);
    const handleLine = (line) => {
      const parsed = parseJsonLine(line);
      if (parsed == null) return;
      const events = options.eventsFromJson(parsed);
      const denied = options.firstDisallowed(events);
      if (denied) {
        fail(Object.assign(new Error(denied), { code: "allowlist" }));
        return;
      }
      for (const event of events) {
        if (event.type === "token") sawToken = true;
        if (event.type === "final") {
          finalText = event.text;
          structured = event.structured;
        }
        options.turn.onEvent(event);
        if (event.type === "error") {
          fail(Object.assign(new Error(event.message), { code: event.code }));
        }
      }
    };
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk) => {
      stdout += chunk;
      const split = splitJsonl(rest + chunk);
      rest = split.rest;
      for (const line of split.lines) handleLine(line);
    });
    child.on("error", (error) => {
      clearTimeout(whole);
      clearTimeout(first);
      fail(error);
    });
    child.on("close", () => {
      clearTimeout(whole);
      clearTimeout(first);
      if (rest.trim()) handleLine(rest);
      if (settled) return;
      if (!finalText && stdout.trim()) finalText = stdout.trim();
      succeed();
    });
  });
}

// src/adapters/agent.ts
import { homedir as homedir7 } from "node:os";
function flavorFromHelp(help) {
  const text = help.toLowerCase();
  if (text.includes("streaming-json") || text.includes("--single")) return "grok";
  if (text.includes("stream-json") || text.includes("--print")) return "cursor";
  return "grok";
}
function grokDisallowedTools() {
  return [
    "web_search",
    "web_fetch",
    "run_terminal_cmd",
    "search_replace",
    "write",
    "read_file",
    "grep",
    "list_dir",
    "Agent"
  ].join(",");
}
function buildGrokTurnArgs(options) {
  return [
    "--no-auto-update",
    "-p",
    options.prompt,
    "--output-format",
    "streaming-json",
    "--json-schema",
    options.schemaJson,
    "--tools",
    "",
    "--disallowed-tools",
    grokDisallowedTools(),
    "--always-approve",
    "--sandbox",
    "workspace",
    "--cwd",
    options.sessionDir
  ];
}
function buildCursorTurnArgs(options) {
  return [
    "-p",
    "--output-format",
    "stream-json",
    "--stream-partial-output",
    "--approve-mcps",
    "--trust",
    "--workspace",
    options.sessionDir,
    options.prompt
  ];
}
function parseWhoami(stdout) {
  try {
    const parsed = JSON.parse(stdout);
    const loggedIn = parsed.isAuthenticated === true || parsed.authenticated === true || parsed.loggedIn === true;
    return { logged_in: loggedIn, method: loggedIn ? "login" : "none" };
  } catch {
    const signedOut = /not\s+(?:logged|authenticated|signed)|signed out|logged out|unauthenticated/i.test(stdout);
    const loggedIn = !signedOut && /logged in|authenticated|signed in/i.test(stdout);
    return { logged_in: loggedIn, method: loggedIn ? "login" : "none" };
  }
}
function createAgentCliAdapter(options) {
  let activeCancel = null;
  let flavorCache = null;
  const home = options.home ?? homedir7();
  const env = () => options.env ?? process.env;
  const resolvePath = () => discoverCli({
    id: "agent",
    overridePath: options.overridePath ?? env().AGENT_CHAT_AGENT_PATH ?? process.env.AGENT_CHAT_AGENT_PATH,
    env: env(),
    home
  }).path;
  const detectFlavor = async (path) => {
    if (flavorCache?.path === path) return flavorCache.flavor;
    try {
      const result = await runCli(path, ["--help"], { env: env(), timeoutMs: 8e3 });
      const flavor = flavorFromHelp(`${result.stdout}
${result.stderr}`);
      flavorCache = { path, flavor };
      return flavor;
    } catch {
      flavorCache = { path, flavor: "grok" };
      return "grok";
    }
  };
  const prepareHome = (flavor) => {
    if (flavor === "cursor") {
      const cursorConfig = prepareDedicatedCursorConfig({
        dataDir: options.dataDir,
        nodePath: options.nodePath,
        pluginRoot: options.pluginRoot,
        home
      });
      assertDedicatedCursorConfigDir(cursorConfig, home);
      return { cursorConfig };
    }
    const grokHome = prepareDedicatedGrokHome({
      dataDir: options.dataDir,
      nodePath: options.nodePath,
      pluginRoot: options.pluginRoot,
      home
    });
    assertDedicatedGrokHome(grokHome, home);
    return { grokHome };
  };
  const isolatedEnv2 = (flavor, homes) => {
    const next = { ...env() };
    if (flavor === "cursor" && homes.cursorConfig) {
      next.CURSOR_CONFIG_DIR = homes.cursorConfig;
    }
    if (flavor === "grok" && homes.grokHome) {
      next.GROK_HOME = homes.grokHome;
    }
    return next;
  };
  return {
    id: "agent",
    async detect() {
      const path = resolvePath();
      if (!path) return { cli_found: false, path: null, version: null };
      try {
        const result = await runCli(path, ["--version"], { env: env(), timeoutMs: 8e3 });
        return { cli_found: true, path, version: parseVersion(`${result.stdout}
${result.stderr}`) };
      } catch {
        return { cli_found: true, path, version: null };
      }
    },
    async authStatus() {
      const path = resolvePath();
      if (!path) return { logged_in: false, method: null };
      try {
        const flavor = await detectFlavor(path);
        const homes = prepareHome(flavor);
        const args = flavor === "cursor" ? ["status", "--format", "json"] : ["whoami", "--format", "json"];
        const result = await runCli(path, args, { env: isolatedEnv2(flavor, homes), timeoutMs: 8e3 });
        const parsed = parseWhoami(result.stdout);
        if (parsed.logged_in) return parsed;
        if (flavor === "grok" && env().XAI_API_KEY?.trim()) return { logged_in: true, method: "api_key" };
        if (flavor === "cursor" && env().CURSOR_API_KEY?.trim()) return { logged_in: true, method: "api_key" };
        return parsed;
      } catch {
        return { logged_in: false, method: null };
      }
    },
    cancel() {
      activeCancel?.();
    },
    startTurn(turn) {
      return (async () => {
        const path = resolvePath();
        if (!path) {
          throw Object.assign(new Error("Grok Build / Cursor Agent CLI is not installed"), { code: "cli_missing" });
        }
        const flavor = await detectFlavor(path);
        const homes = prepareHome(flavor);
        const schemaJson = JSON.stringify(ANSWER_JSON_SCHEMA);
        writeFileSync6(join6(turn.sessionDir, "answer-schema.json"), `${schemaJson}
`, "utf8");
        const prompt = buildTurnPrompt(turn.context);
        const args = flavor === "cursor" ? buildCursorTurnArgs({ prompt, sessionDir: turn.sessionDir }) : buildGrokTurnArgs({ prompt, sessionDir: turn.sessionDir, schemaJson });
        helperLog(`starting ${flavor} agent turn ${turn.turnId}`);
        return runStreamingTurn({
          command: path,
          args,
          cwd: turn.sessionDir,
          env: isolatedEnv2(flavor, homes),
          turn,
          eventsFromJson: flavor === "cursor" ? cursorEventsFromJson : grokEventsFromJson,
          firstDisallowed: firstDisallowedAgentTool,
          setCancel: (cancel) => {
            activeCancel = cancel;
          }
        });
      })();
    }
  };
}

// src/adapters/claude.ts
import { writeFileSync as writeFileSync7 } from "node:fs";
import { join as join7 } from "node:path";
function parseClaudeAuth(stdout, status) {
  try {
    const parsed = JSON.parse(stdout);
    const method = typeof parsed.authMethod === "string" ? parsed.authMethod : null;
    const loggedIn = parsed.loggedIn === true || status === 0 && method !== null && method !== "none";
    return { logged_in: Boolean(loggedIn) && method !== "none", method };
  } catch {
    return { logged_in: status === 0, method: status === 0 ? "unknown" : "none" };
  }
}
function createClaudeAdapter(options = {}) {
  let activeCancel = null;
  const resolvePath = () => discoverCli({
    id: "claude",
    overridePath: options.overridePath ?? options.env?.AGENT_CHAT_CLAUDE_PATH ?? process.env.AGENT_CHAT_CLAUDE_PATH,
    env: options.env ?? process.env
  }).path;
  return {
    id: "claude",
    async detect() {
      const path = resolvePath();
      if (!path) return { cli_found: false, path: null, version: null };
      try {
        const result = await runCli(path, ["--version"], { env: options.env ?? process.env, timeoutMs: 8e3 });
        return { cli_found: true, path, version: parseVersion(`${result.stdout}
${result.stderr}`) };
      } catch {
        return { cli_found: true, path, version: null };
      }
    },
    async authStatus() {
      const path = resolvePath();
      if (!path) return { logged_in: false, method: null };
      try {
        const result = await runCli(path, ["auth", "status"], { env: options.env ?? process.env, timeoutMs: 8e3 });
        return parseClaudeAuth(result.stdout, result.status);
      } catch {
        return { logged_in: false, method: null };
      }
    },
    cancel() {
      activeCancel?.();
    },
    startTurn(turn) {
      return new Promise((resolve6, reject) => {
        const path = resolvePath();
        if (!path) {
          reject(Object.assign(new Error("Claude Code is not installed"), { code: "cli_missing" }));
          return;
        }
        const mcpPath = writeSessionMcpConfig(turn.sessionDir, { nodePath: turn.nodePath, pluginRoot: turn.pluginRoot });
        const schemaPath = join7(turn.sessionDir, "answer-schema.json");
        writeFileSync7(schemaPath, `${JSON.stringify(ANSWER_JSON_SCHEMA)}
`, "utf8");
        const prompt = buildTurnPrompt(turn.context);
        const args = [
          "-p",
          "--output-format",
          "stream-json",
          "--verbose",
          "--include-partial-messages",
          "--strict-mcp-config",
          "--mcp-config",
          mcpPath,
          "--tools",
          "",
          "--permission-mode",
          "dontAsk",
          "--allowedTools",
          ...claudeAllowedToolNames(),
          "--disallowedTools",
          ...claudeDisallowedToolNames(),
          "--json-schema",
          JSON.stringify(ANSWER_JSON_SCHEMA),
          prompt
        ];
        helperLog(`starting claude turn ${turn.turnId}`);
        const child = spawnStreaming(path, args, {
          cwd: turn.sessionDir,
          env: { ...options.env ?? process.env }
        });
        let stdout = "";
        let rest = "";
        let finalText = "";
        let structured;
        let settled = false;
        let sawToken = false;
        const fail = (error) => {
          if (settled) return;
          settled = true;
          activeCancel = null;
          killProcessTree(child);
          reject(error);
        };
        const succeed = () => {
          if (settled) return;
          settled = true;
          activeCancel = null;
          resolve6({ finalText, structured });
        };
        activeCancel = () => fail(Object.assign(new Error("cancelled"), { code: "cancelled" }));
        const whole = setTimeout(() => fail(Object.assign(new Error("turn timeout"), { code: "timeout" })), turn.timeoutMs);
        const first = setTimeout(() => {
          if (!sawToken) fail(Object.assign(new Error("first token timeout"), { code: "first_token_timeout" }));
        }, turn.firstTokenTimeoutMs);
        const handleLine = (line) => {
          const parsed = parseJsonLine(line);
          if (parsed == null) return;
          const events = claudeEventsFromJson(parsed);
          const denied = firstDisallowedClaudeTool(events);
          if (denied) {
            fail(Object.assign(new Error(denied), { code: "allowlist" }));
            return;
          }
          for (const event of events) {
            if (event.type === "token") sawToken = true;
            if (event.type === "final") {
              finalText = event.text;
              structured = event.structured;
            }
            turn.onEvent(event);
            if (event.type === "error") {
              fail(Object.assign(new Error(event.message), { code: event.code }));
            }
          }
        };
        child.stdout?.setEncoding("utf8");
        child.stdout?.on("data", (chunk) => {
          stdout += chunk;
          const split = splitJsonl(rest + chunk);
          rest = split.rest;
          for (const line of split.lines) handleLine(line);
        });
        child.on("error", (error) => {
          clearTimeout(whole);
          clearTimeout(first);
          fail(error);
        });
        child.on("close", () => {
          clearTimeout(whole);
          clearTimeout(first);
          if (rest.trim()) handleLine(rest);
          if (settled) return;
          if (!finalText && stdout.trim()) finalText = stdout.trim();
          succeed();
        });
      });
    }
  };
}

// src/adapters/codex.ts
import { homedir as homedir9 } from "node:os";

// src/codex-home.ts
import { copyFileSync as copyFileSync2, existsSync as existsSync10, lstatSync as lstatSync3, readFileSync as readFileSync5, realpathSync as realpathSync2, writeFileSync as writeFileSync8 } from "node:fs";
import { homedir as homedir8 } from "node:os";
import { join as join8, resolve as resolve4 } from "node:path";
var CodexHomeError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "CodexHomeError";
  }
};
function tomlString2(value) {
  return JSON.stringify(value);
}
function tomlStringArray2(values) {
  return `[${values.map((value) => tomlString2(value)).join(", ")}]`;
}
function renderCodexConfig(options) {
  const env = mcpServerEnv();
  const envLines = Object.entries(env).map(([key, value]) => `${key} = ${tomlString2(value)}`).join("\n");
  return [
    'sandbox_mode = "read-only"',
    'approval_policy = "never"',
    'web_search = "disabled"',
    "",
    `[mcp_servers.${MCP_SERVER_ID}]`,
    `command = ${tomlString2(options.nodePath)}`,
    `args = [${tomlString2(zoteroBundlePath(options.pluginRoot))}]`,
    "required = true",
    "startup_timeout_sec = 30",
    "tool_timeout_sec = 60",
    `enabled_tools = ${tomlStringArray2(READ_ONLY_MCP_TOOLS)}`,
    'default_tools_approval_mode = "approve"',
    "",
    `[mcp_servers.${MCP_SERVER_ID}.env]`,
    envLines,
    ""
  ].join("\n");
}
function resolvedOrSelf2(path) {
  try {
    return realpathSync2(path);
  } catch {
    return resolve4(path);
  }
}
function assertDedicatedCodexHome(codexHome, home = homedir8()) {
  if (!existsSync10(codexHome)) {
    throw new CodexHomeError("dedicated CODEX_HOME is missing");
  }
  const stat2 = lstatSync3(codexHome);
  if (stat2.isSymbolicLink()) {
    throw new CodexHomeError("dedicated CODEX_HOME must not be a symlink");
  }
  const dedicated = resolvedOrSelf2(codexHome);
  const fallback = resolvedOrSelf2(defaultCodexHome(home));
  if (dedicated === fallback) {
    throw new CodexHomeError("refusing to use the default ~/.codex as CODEX_HOME");
  }
}
function prepareDedicatedCodexHome(options) {
  const home = options.home ?? homedir8();
  const codexHome = dedicatedCodexHome(options.dataDir);
  ensurePrivateDir(codexHome);
  assertDedicatedCodexHome(codexHome, home);
  const defaultHome = defaultCodexHome(home);
  const sourceAuth = join8(defaultHome, "auth.json");
  const destAuth = join8(codexHome, "auth.json");
  if (existsSync10(sourceAuth) && lstatSync3(sourceAuth).isFile()) {
    copyFileSync2(sourceAuth, destAuth);
    chmodPrivateFile(destAuth);
  }
  const configPath = join8(codexHome, "config.toml");
  writeFileSync8(configPath, renderCodexConfig({ nodePath: options.nodePath, pluginRoot: options.pluginRoot }), {
    encoding: "utf8",
    mode: 384
  });
  chmodPrivateFile(configPath);
  return codexHome;
}

// src/adapters/codex-parse.ts
function asRecord3(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
var BLOCKED_ITEM_TYPES = /* @__PURE__ */ new Set(["command_execution", "file_change", "web_search", "collab_tool_call"]);
function codexEventsFromJson(value) {
  const rec = asRecord3(value);
  if (!rec) return [];
  const events = [];
  const type = typeof rec.type === "string" ? rec.type : "";
  const item = asRecord3(rec.item);
  if (type === "thread.started" || type === "turn.started") {
    events.push({ type: "status", message: type });
  }
  if (item && (type === "item.started" || type === "item.updated" || type === "item.completed")) {
    const itemType = typeof item.type === "string" ? item.type : "";
    if (BLOCKED_ITEM_TYPES.has(itemType)) {
      events.push({ type: "tool", name: itemType });
    }
    if (itemType === "mcp_tool_call") {
      const tool = typeof item.tool === "string" ? item.tool : typeof item.name === "string" ? item.name : "";
      const server = typeof item.server === "string" ? item.server : void 0;
      if (tool) events.push({ type: "tool", name: tool, server });
    }
    if (itemType === "agent_message" && typeof item.text === "string" && item.text) {
      if (type === "item.updated" || type === "item.completed") {
        events.push({ type: "token", text: item.text });
      }
      if (type === "item.completed") {
        events.push({ type: "final", text: item.text });
      }
    }
  }
  if (type === "turn.failed") {
    const error = asRecord3(rec.error);
    const message = typeof error?.message === "string" ? error.message : typeof rec.message === "string" ? rec.message : "Codex turn failed";
    const unauthorized = /401|unauthor|not logged|sign in/i.test(message);
    events.push({ type: "error", code: unauthorized ? "signed_out" : "cli_error", message });
  }
  if (type === "error") {
    const message = typeof rec.message === "string" ? rec.message : "Codex error";
    events.push({ type: "error", code: "cli_error", message });
  }
  return events;
}
function firstDisallowedCodexTool(events) {
  for (const event of events) {
    if (event.type !== "tool") continue;
    const reason = denyReason(event.name, event.server);
    if (reason) return reason;
  }
  return null;
}

// src/adapters/codex.ts
function isolatedEnv(base, codexHome) {
  return {
    ...base,
    CODEX_HOME: codexHome
  };
}
function createCodexAdapter(options) {
  let activeCancel = null;
  const home = options.home ?? homedir9();
  const resolvePath = () => discoverCli({
    id: "codex",
    overridePath: options.overridePath ?? options.env?.AGENT_CHAT_CODEX_PATH ?? process.env.AGENT_CHAT_CODEX_PATH,
    env: options.env ?? process.env,
    home
  }).path;
  const ensureHome = () => prepareDedicatedCodexHome({
    dataDir: options.dataDir,
    nodePath: options.nodePath,
    pluginRoot: options.pluginRoot,
    home
  });
  return {
    id: "codex",
    async detect() {
      const path = resolvePath();
      if (!path) return { cli_found: false, path: null, version: null };
      try {
        const result = await runCli(path, ["--version"], { env: options.env ?? process.env, timeoutMs: 8e3 });
        return { cli_found: true, path, version: parseVersion(`${result.stdout}
${result.stderr}`) };
      } catch {
        return { cli_found: true, path, version: null };
      }
    },
    async authStatus() {
      const path = resolvePath();
      if (!path) return { logged_in: false, method: null };
      try {
        const codexHome = ensureHome();
        const result = await runCli(path, ["login", "status"], {
          env: isolatedEnv(options.env ?? process.env, codexHome),
          timeoutMs: 8e3
        });
        return { logged_in: result.status === 0, method: result.status === 0 ? "codex" : "none" };
      } catch {
        return { logged_in: false, method: null };
      }
    },
    cancel() {
      activeCancel?.();
    },
    startTurn(turn) {
      return new Promise((resolve6, reject) => {
        const path = resolvePath();
        if (!path) {
          reject(Object.assign(new Error("Codex CLI is not installed"), { code: "cli_missing" }));
          return;
        }
        let codexHome;
        try {
          codexHome = ensureHome();
          assertDedicatedCodexHome(codexHome, home);
        } catch (error) {
          reject(error);
          return;
        }
        const prompt = buildTurnPrompt(turn.context);
        const args = ["exec", "--json", "--sandbox", "read-only", "--skip-git-repo-check", "-C", turn.sessionDir, prompt];
        helperLog(`starting codex turn ${turn.turnId}`);
        const child = spawnStreaming(path, args, {
          cwd: turn.sessionDir,
          env: isolatedEnv(options.env ?? process.env, codexHome)
        });
        let rest = "";
        let finalText = "";
        let settled = false;
        let sawToken = false;
        const fail = (error) => {
          if (settled) return;
          settled = true;
          activeCancel = null;
          killProcessTree(child);
          reject(error);
        };
        const succeed = () => {
          if (settled) return;
          settled = true;
          activeCancel = null;
          resolve6({ finalText });
        };
        activeCancel = () => fail(Object.assign(new Error("cancelled"), { code: "cancelled" }));
        const whole = setTimeout(() => fail(Object.assign(new Error("turn timeout"), { code: "timeout" })), turn.timeoutMs);
        const first = setTimeout(() => {
          if (!sawToken) fail(Object.assign(new Error("first token timeout"), { code: "first_token_timeout" }));
        }, turn.firstTokenTimeoutMs);
        const handleLine = (line) => {
          const parsed = parseJsonLine(line);
          if (parsed == null) return;
          const events = codexEventsFromJson(parsed);
          const denied = firstDisallowedCodexTool(events);
          if (denied) {
            fail(Object.assign(new Error(denied), { code: "allowlist" }));
            return;
          }
          for (const event of events) {
            if (event.type === "tool") {
              const reason = denyReason(event.name, event.server);
              if (reason) {
                fail(Object.assign(new Error(reason), { code: "allowlist" }));
                return;
              }
            }
            if (event.type === "token") sawToken = true;
            if (event.type === "final") finalText = event.text;
            turn.onEvent(event);
            if (event.type === "error") {
              fail(Object.assign(new Error(event.message), { code: event.code }));
            }
          }
        };
        child.stdout?.setEncoding("utf8");
        child.stdout?.on("data", (chunk) => {
          const split = splitJsonl(rest + chunk);
          rest = split.rest;
          for (const line of split.lines) handleLine(line);
        });
        child.on("error", (error) => {
          clearTimeout(whole);
          clearTimeout(first);
          fail(error);
        });
        child.on("close", () => {
          clearTimeout(whole);
          clearTimeout(first);
          if (rest.trim()) handleLine(rest);
          if (settled) return;
          succeed();
        });
      });
    }
  };
}

// src/adapters/gemini.ts
import { writeFileSync as writeFileSync10 } from "node:fs";
import { homedir as homedir11 } from "node:os";
import { join as join10 } from "node:path";

// src/gemini-home.ts
import { copyFileSync as copyFileSync3, existsSync as existsSync11, lstatSync as lstatSync4, readFileSync as readFileSync6, unlinkSync as unlinkSync3, writeFileSync as writeFileSync9 } from "node:fs";
import { homedir as homedir10 } from "node:os";
import { join as join9 } from "node:path";
var GEMINI_AUTH_FILES = ["oauth_creds.json", "google_accounts.json", "gemini-credentials.json"];
var GEMINI_BUILTIN_EXCLUDE = [
  "run_shell_command",
  "write_file",
  "replace",
  "read_file",
  "read_many_files",
  "glob",
  "grep_search",
  "search_file_content",
  "list_directory",
  "google_web_search",
  "web_fetch"
];
function geminiSettingsDir(geminiHome) {
  return join9(geminiHome, ".gemini");
}
function buildGeminiSettings(options) {
  const settings = {
    mcp: {
      allowed: [MCP_SERVER_ID],
      autoAllowInHeadless: true
    },
    mcpServers: {
      [MCP_SERVER_ID]: {
        command: options.nodePath,
        args: [zoteroBundlePath(options.pluginRoot)],
        env: mcpServerEnv(),
        includeTools: [...READ_ONLY_MCP_TOOLS],
        trust: true,
        timeout: 3e4
      }
    },
    tools: {
      core: [],
      exclude: GEMINI_BUILTIN_EXCLUDE
    }
  };
  if (options.selectedAuthType) {
    settings.security = { auth: { selectedType: options.selectedAuthType } };
  }
  return settings;
}
function readSelectedAuthType(settingsPath) {
  try {
    const parsed = JSON.parse(readFileSync6(settingsPath, "utf8"));
    return typeof parsed.security?.auth?.selectedType === "string" ? parsed.security.auth.selectedType : void 0;
  } catch {
    return void 0;
  }
}
function assertDedicatedGeminiHome(geminiHome, home = homedir10()) {
  assertDedicatedCliHome({
    dedicated: geminiHome,
    forbidden: [home, defaultGeminiDir(home)],
    label: "GEMINI_CLI_HOME",
    home
  });
}
function prepareDedicatedGeminiHome(options) {
  const home = options.home ?? homedir10();
  const geminiHome = dedicatedGeminiHome(options.dataDir);
  ensurePrivateDir(geminiHome);
  assertDedicatedGeminiHome(geminiHome, home);
  const settingsDir = geminiSettingsDir(geminiHome);
  ensurePrivateDir(settingsDir);
  const userGemini = defaultGeminiDir(home);
  for (const name of GEMINI_AUTH_FILES) {
    const source = join9(userGemini, name);
    const dest = join9(settingsDir, name);
    if (existsSync11(source) && lstatSync4(source).isFile()) {
      copyFileSync3(source, dest);
      chmodPrivateFile(dest);
    } else if (existsSync11(dest)) {
      unlinkSync3(dest);
    }
  }
  const selectedAuthType = existsSync11(join9(userGemini, "settings.json")) ? readSelectedAuthType(join9(userGemini, "settings.json")) : void 0;
  const settingsPath = join9(settingsDir, "settings.json");
  writeFileSync9(
    settingsPath,
    `${JSON.stringify(buildGeminiSettings({ nodePath: options.nodePath, pluginRoot: options.pluginRoot, selectedAuthType }), null, 2)}
`,
    { encoding: "utf8", mode: 384 }
  );
  chmodPrivateFile(settingsPath);
  return geminiHome;
}
function geminiHasLoginMaterial(geminiHome, env = process.env) {
  if (env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim() || env.GOOGLE_GENAI_USE_VERTEXAI === "true") {
    return true;
  }
  const settingsDir = geminiSettingsDir(geminiHome);
  return GEMINI_AUTH_FILES.some((name) => existsSync11(join9(settingsDir, name)));
}

// src/adapters/gemini-parse.ts
function asRecord4(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function geminiEventsFromJson(value) {
  const rec = asRecord4(value);
  if (!rec) return [];
  const events = [];
  const type = typeof rec.type === "string" ? rec.type : "";
  if (type === "init") {
    events.push({ type: "status", message: "init" });
  }
  if (type === "message" && rec.role === "assistant" && typeof rec.content === "string" && rec.content) {
    events.push({ type: "token", text: rec.content });
  }
  if (type === "tool_use") {
    const name = typeof rec.tool_name === "string" ? rec.tool_name : typeof rec.name === "string" ? rec.name : "";
    const server = typeof rec.server === "string" ? rec.server : typeof rec.server_name === "string" ? rec.server_name : void 0;
    if (name) events.push({ type: "tool", name, server });
  }
  if (type === "error") {
    const severity = typeof rec.severity === "string" ? rec.severity : "error";
    const message = typeof rec.message === "string" ? rec.message : "Gemini CLI error";
    if (severity === "error") {
      const unauthorized = /401|unauthor|not logged|sign(?:ed)? in|auth/i.test(message);
      events.push({ type: "error", code: unauthorized ? "signed_out" : "cli_error", message });
    }
  }
  if (type === "result") {
    const status = typeof rec.status === "string" ? rec.status : "success";
    const error = asRecord4(rec.error);
    if (status === "error") {
      const message = typeof error?.message === "string" ? error.message : "Gemini CLI returned an error";
      const unauthorized = /401|unauthor|not logged|sign(?:ed)? in|auth/i.test(message);
      events.push({ type: "error", code: unauthorized ? "signed_out" : "cli_error", message });
    }
  }
  return events;
}
function firstDisallowedGeminiTool(events) {
  for (const event of events) {
    if (event.type !== "tool") continue;
    const reason = denyReason(event.name, event.server);
    if (reason) return reason;
  }
  return null;
}

// src/adapters/gemini.ts
function buildGeminiTurnArgs(prompt) {
  return [
    "-p",
    prompt,
    "--output-format",
    "stream-json",
    "--allowed-mcp-server-names",
    MCP_SERVER_ID,
    "--approval-mode",
    "yolo",
    "--skip-trust"
  ];
}
function createGeminiAdapter(options) {
  let activeCancel = null;
  const home = options.home ?? homedir11();
  const env = () => options.env ?? process.env;
  const resolvePath = () => discoverCli({
    id: "gemini",
    overridePath: options.overridePath ?? env().AGENT_CHAT_GEMINI_PATH ?? process.env.AGENT_CHAT_GEMINI_PATH,
    env: env(),
    home
  }).path;
  const ensureHome = () => prepareDedicatedGeminiHome({
    dataDir: options.dataDir,
    nodePath: options.nodePath,
    pluginRoot: options.pluginRoot,
    home
  });
  const isolatedEnv2 = (geminiHome) => ({
    ...env(),
    GEMINI_CLI_HOME: geminiHome
  });
  return {
    id: "gemini",
    async detect() {
      const path = resolvePath();
      if (!path) return { cli_found: false, path: null, version: null };
      try {
        const result = await runCli(path, ["--version"], { env: env(), timeoutMs: 8e3 });
        return { cli_found: true, path, version: parseVersion(`${result.stdout}
${result.stderr}`) };
      } catch {
        return { cli_found: true, path, version: null };
      }
    },
    async authStatus() {
      const path = resolvePath();
      if (!path) return { logged_in: false, method: null };
      try {
        const geminiHome = ensureHome();
        assertDedicatedGeminiHome(geminiHome, home);
        const loggedIn = geminiHasLoginMaterial(geminiHome, isolatedEnv2(geminiHome));
        return { logged_in: loggedIn, method: loggedIn ? "gemini" : "none" };
      } catch {
        return { logged_in: false, method: null };
      }
    },
    cancel() {
      activeCancel?.();
    },
    startTurn(turn) {
      return (async () => {
        const path = resolvePath();
        if (!path) {
          throw Object.assign(new Error("Gemini CLI is not installed"), { code: "cli_missing" });
        }
        const geminiHome = ensureHome();
        assertDedicatedGeminiHome(geminiHome, home);
        writeFileSync10(join10(turn.sessionDir, "answer-schema.json"), `${JSON.stringify(ANSWER_JSON_SCHEMA)}
`, "utf8");
        const prompt = buildTurnPrompt(turn.context);
        helperLog(`starting gemini turn ${turn.turnId}`);
        let assembled = "";
        const result = await runStreamingTurn({
          command: path,
          args: buildGeminiTurnArgs(prompt),
          cwd: turn.sessionDir,
          env: isolatedEnv2(geminiHome),
          turn: {
            ...turn,
            onEvent: (event) => {
              if (event.type === "token") assembled += event.text;
              turn.onEvent(event);
            }
          },
          eventsFromJson: geminiEventsFromJson,
          firstDisallowed: firstDisallowedGeminiTool,
          setCancel: (cancel) => {
            activeCancel = cancel;
          }
        });
        const finalText = assembled || (result.finalText.startsWith("{") ? result.finalText : assembled);
        return { finalText, structured: result.structured };
      })();
    }
  };
}

// src/http-server.ts
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdirSync as mkdirSync2 } from "node:fs";
import { join as join12 } from "node:path";

// src/health.ts
var HEALTH_CACHE_TTL_MS = 15e3;
async function collectHealth(adapters, pluginRoot) {
  const agents = [];
  for (const adapter of adapters) {
    const detected = await adapter.detect();
    const auth = detected.cli_found ? await adapter.authStatus() : { logged_in: false, method: null };
    agents.push({
      id: adapter.id,
      cli_found: detected.cli_found,
      logged_in: auth.logged_in,
      version: detected.version,
      path: detected.path
    });
  }
  return {
    helper_version: HELPER_VERSION,
    mcp_ready: mcpReady(pluginRoot),
    agents
  };
}
function createHealthCache(ttlMs = HEALTH_CACHE_TTL_MS) {
  let cached = null;
  let inflight = null;
  return {
    ttlMs,
    async get(adapters, pluginRoot, options = {}) {
      const refresh = options.refresh === true;
      const now = Date.now();
      if (!refresh && cached && now - cached.at < ttlMs) return cached.value;
      if (!refresh && inflight) return inflight;
      const pending = collectHealth(adapters, pluginRoot).then((value) => {
        cached = { at: Date.now(), value };
        return value;
      }).finally(() => {
        if (inflight === pending) inflight = null;
      });
      inflight = pending;
      return pending;
    }
  };
}

// src/turn-request.ts
var ITEM_KEY2 = /^[A-Z0-9]{1,16}$/;
var librarySchema = external_exports.object({
  type: external_exports.enum(["user", "group"]).optional(),
  id: external_exports.number().int().optional()
}).optional();
var turnRequestSchema = external_exports.object({
  agent: external_exports.string(),
  item_key: external_exports.string().regex(ITEM_KEY2),
  title: external_exports.string().max(500).optional(),
  library: librarySchema,
  library_type: external_exports.enum(["user", "group"]).optional(),
  library_id: external_exports.number().int().optional(),
  attachment_key: external_exports.string().regex(ITEM_KEY2).optional(),
  pdf_path: external_exports.string().max(4096).optional(),
  page: external_exports.number().int().positive().optional(),
  selection: external_exports.string().max(8e3).optional(),
  question: external_exports.string().min(1).max(8e3).optional(),
  prompt: external_exports.string().min(1).max(8e3).optional(),
  locale: external_exports.enum(["zh", "en"]).optional()
}).strict();
function normalizeAgentId(raw) {
  const value = raw.trim().toLowerCase();
  if (value === "claude" || value === "claude-code") return "claude";
  if (value === "codex") return "codex";
  if (value === "agent" || value === "grok" || value === "grok-build" || value === "cursor" || value === "cursor-agent") {
    return "agent";
  }
  if (value === "gemini" || value === "gemini-cli") return "gemini";
  return null;
}
function parseTurnRequest(body) {
  const parsed = turnRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "invalid turn request" };
  }
  const agent = normalizeAgentId(parsed.data.agent);
  if (!agent) return { ok: false, error: "agent must be claude, codex, agent, or gemini" };
  const question = parsed.data.question ?? parsed.data.prompt;
  if (!question) return { ok: false, error: "question is required" };
  return {
    ok: true,
    context: {
      agent,
      item_key: parsed.data.item_key,
      title: parsed.data.title,
      library_type: parsed.data.library_type ?? parsed.data.library?.type,
      library_id: parsed.data.library_id ?? parsed.data.library?.id,
      attachment_key: parsed.data.attachment_key,
      pdf_path: parsed.data.pdf_path,
      page: parsed.data.page,
      selection: parsed.data.selection,
      question,
      locale: parsed.data.locale ?? "en"
    }
  };
}

// src/reviews.ts
import { spawn as spawn3 } from "node:child_process";
import { existsSync as existsSync12 } from "node:fs";
import { lstat, readdir, readFile, stat } from "node:fs/promises";
import { basename, isAbsolute, join as join11, resolve as resolve5, sep } from "node:path";
var REVIEW_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var REVIEW_ITEM_KEY = /^[A-Z0-9]{1,16}$/;
var REVIEW_LIBRARY_DIR = /^(user|group)-(\d+)$/;
var PREFERRED_DRAFTS = ["draft.md", "manuscript.md", "review.md"];
var MAX_TEXT_BYTES = 8 * 1024 * 1024;
var ReviewRequestError = class extends Error {
  code;
  status;
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
};
function emptyFile() {
  return { exists: false, path: null, name: null, mtime_ms: null, size: null };
}
function insideRoot(root, target) {
  const resolvedRoot = resolve5(root);
  const resolvedTarget = resolve5(target);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : resolvedRoot + sep;
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(prefix);
}
function assertSafeSlug(raw) {
  if (typeof raw !== "string" || !raw) throw new ReviewRequestError("invalid_slug", "Review slug is required.");
  if (raw.includes("..") || raw.includes("/") || raw.includes("\\") || isAbsolute(raw) || raw.includes("\0")) {
    throw new ReviewRequestError("invalid_slug", "Review slug is not a safe project name.");
  }
  if (raw.length > 100 || !REVIEW_SLUG.test(raw)) {
    throw new ReviewRequestError("invalid_slug", "Review slug must be lowercase letters, digits, and hyphens.");
  }
  return raw;
}
function assertSafeItemKey(raw) {
  if (typeof raw !== "string" || !REVIEW_ITEM_KEY.test(raw)) {
    throw new ReviewRequestError("invalid_item_key", "Item key must be 1\u201316 uppercase letters or digits.");
  }
  return raw;
}
function parseLibraryDir(name) {
  const match = REVIEW_LIBRARY_DIR.exec(name);
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isInteger(id) || id < 0) return null;
  if (match[1] === "group" && id < 1) return null;
  return { type: match[1], id };
}
async function safeStat(path) {
  try {
    const link = await lstat(path);
    if (link.isSymbolicLink()) throw new ReviewRequestError("symlink", "Refusing to follow a symbolic link.");
    return await stat(path);
  } catch (error) {
    if (error instanceof ReviewRequestError) throw error;
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
async function fileInfo(path) {
  const info = await safeStat(path);
  if (!info || !info.isFile()) return emptyFile();
  return { exists: true, path, name: basename(path), mtime_ms: info.mtimeMs, size: info.size };
}
async function readTextLimited(path) {
  const info = await safeStat(path);
  if (!info || !info.isFile() || info.size > MAX_TEXT_BYTES) return null;
  return readFile(path, "utf8");
}
async function listDir(path) {
  const info = await safeStat(path);
  if (!info || !info.isDirectory()) return [];
  return readdir(path);
}
function itemInJsonl(text, itemKey) {
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      if (row?.item_key === itemKey && !row.deleted_at) return true;
    } catch {
    }
  }
  return false;
}
async function collectItemKeys(directory) {
  const keys = /* @__PURE__ */ new Set();
  const projectRaw = await readTextLimited(join11(directory, "project.json"));
  if (projectRaw) {
    try {
      const project = JSON.parse(projectRaw);
      for (const key of Array.isArray(project.scope?.item_keys) ? project.scope.item_keys : []) {
        if (typeof key === "string" && REVIEW_ITEM_KEY.test(key)) keys.add(key);
      }
    } catch {
    }
  }
  const evidence = await readTextLimited(join11(directory, "evidence.jsonl"));
  if (evidence) {
    for (const line of evidence.split("\n")) {
      if (!line.trim()) continue;
      try {
        const row = JSON.parse(line);
        if (typeof row?.item_key === "string" && REVIEW_ITEM_KEY.test(row.item_key) && !row.deleted_at) keys.add(row.item_key);
      } catch {
      }
    }
  }
  const corpus = await readTextLimited(join11(directory, "corpus.json"));
  if (corpus) {
    try {
      const parsed = JSON.parse(corpus);
      for (const entry of parsed.entries ?? []) {
        if (typeof entry?.item_key === "string" && REVIEW_ITEM_KEY.test(entry.item_key)) keys.add(entry.item_key);
      }
    } catch {
    }
  }
  return [...keys].sort();
}
async function itemAppears(directory, itemKey) {
  const keys = await collectItemKeys(directory);
  if (keys.includes(itemKey)) return true;
  const evidence = await readTextLimited(join11(directory, "evidence.jsonl"));
  return Boolean(evidence && itemInJsonl(evidence, itemKey));
}
async function findDraft(directory) {
  for (const name of PREFERRED_DRAFTS) {
    const found = await fileInfo(join11(directory, name));
    if (found.exists) return found;
  }
  const candidates = [];
  for (const name of await listDir(directory)) {
    if (!name.endsWith(".md") || name.endsWith(".audit.md")) continue;
    const found = await fileInfo(join11(directory, name));
    if (found.exists) candidates.push(found);
  }
  candidates.sort((left, right) => (right.mtime_ms ?? 0) - (left.mtime_ms ?? 0));
  return candidates[0] ?? emptyFile();
}
async function findDocx(directory) {
  const exportsDir = join11(directory, "exports");
  const candidates = [];
  for (const dir of [exportsDir, directory]) {
    for (const name of await listDir(dir)) {
      if (!name.toLowerCase().endsWith(".docx")) continue;
      const path = join11(dir, name);
      if (!insideRoot(directory, path)) continue;
      const found = await fileInfo(path);
      if (found.exists) candidates.push(found);
    }
  }
  candidates.sort((left, right) => (right.mtime_ms ?? 0) - (left.mtime_ms ?? 0));
  return candidates[0] ?? emptyFile();
}
async function findAudit(directory, docx) {
  if (docx.path) {
    const companion = await fileInfo(`${docx.path}.audit.md`);
    if (companion.exists) return companion;
  }
  const candidates = [];
  for (const name of await listDir(join11(directory, "exports"))) {
    if (!name.endsWith(".docx.audit.md")) continue;
    const found = await fileInfo(join11(directory, "exports", name));
    if (found.exists) candidates.push(found);
  }
  candidates.sort((left, right) => (right.mtime_ms ?? 0) - (left.mtime_ms ?? 0));
  return candidates[0] ?? emptyFile();
}
async function inspectProject(directory, libraryDir) {
  const library = parseLibraryDir(libraryDir);
  if (!library) throw new ReviewRequestError("invalid_library", "Library directory is invalid.");
  const slug = assertSafeSlug(basename(directory));
  const draft = await findDraft(directory);
  const docx = await findDocx(directory);
  return {
    slug,
    library_dir: libraryDir,
    library_type: library.type,
    library_id: library.id,
    directory,
    item_keys: await collectItemKeys(directory),
    draft,
    docx,
    audit: await findAudit(directory, docx)
  };
}
async function listReviewArtifacts(query) {
  if (!query.dataDir || !isAbsolute(query.dataDir)) {
    throw new ReviewRequestError("invalid_path", "Data directory must be an absolute path.");
  }
  const dataDir = resolve5(query.dataDir);
  const itemKey = query.itemKey === void 0 ? void 0 : assertSafeItemKey(query.itemKey);
  const slug = query.slug === void 0 ? void 0 : assertSafeSlug(query.slug);
  if (query.libraryType && query.libraryType !== "user" && query.libraryType !== "group") {
    throw new ReviewRequestError("invalid_library", "Library type must be user or group.");
  }
  if (query.libraryId !== void 0 && (!Number.isInteger(query.libraryId) || query.libraryId < 0)) {
    throw new ReviewRequestError("invalid_library", "Library id is invalid.");
  }
  const reviews = join11(dataDir, "reviews");
  const libraryDirs = (await listDir(reviews)).filter((name) => parseLibraryDir(name));
  const wanted = query.libraryType ? `${query.libraryType}-${query.libraryId ?? (query.libraryType === "user" ? 0 : "")}` : null;
  const projects = [];
  for (const libraryDir of libraryDirs) {
    if (wanted && libraryDir !== wanted && !(query.libraryType === "user" && (query.libraryId === void 0 || query.libraryId === 0) && libraryDir.startsWith("user-"))) {
      continue;
    }
    const parent = join11(reviews, libraryDir);
    if (!insideRoot(dataDir, parent)) continue;
    const slugs = slug ? [slug] : (await listDir(parent)).flatMap((name) => {
      try {
        return [assertSafeSlug(name)];
      } catch {
        return [];
      }
    });
    for (const projectSlug of slugs) {
      const directory = join11(parent, projectSlug);
      if (!insideRoot(dataDir, directory)) {
        throw new ReviewRequestError("invalid_path", "Review project path escaped the data directory.");
      }
      const info = await safeStat(directory);
      if (!info || !info.isDirectory()) continue;
      if (itemKey && !await itemAppears(directory, itemKey)) continue;
      projects.push(await inspectProject(directory, libraryDir));
    }
  }
  projects.sort((left, right) => left.slug.localeCompare(right.slug, "en") || left.library_dir.localeCompare(right.library_dir, "en"));
  return projects;
}
function runtimeCli(pluginRoot) {
  const tsx = join11(pluginRoot, "runtime", "node_modules", "tsx", "dist", "cli.mjs");
  const source = join11(pluginRoot, "runtime", "src", "index.ts");
  if (existsSync12(tsx) && existsSync12(source)) {
    return { command: process.execPath, args: [tsx, source], cwd: join11(pluginRoot, "runtime") };
  }
  const bundle = join11(pluginRoot, "runtime", "bundle", "index.mjs");
  if (existsSync12(bundle)) {
    return { command: process.execPath, args: [bundle], cwd: pluginRoot };
  }
  return null;
}
var refreshReviewViaRuntime = async (input) => {
  if (!input.pluginRoot) {
    throw new ReviewRequestError("runtime_missing", "XPOLAR runtime is not available for Word export.", 503);
  }
  const cli = runtimeCli(input.pluginRoot);
  if (!cli) {
    throw new ReviewRequestError("runtime_missing", "XPOLAR runtime is not available for Word export.", 503);
  }
  const args = [
    ...cli.args,
    "--review-refresh",
    "--data-dir",
    input.dataDir,
    "--slug",
    input.slug
  ];
  if (input.libraryType) args.push("--library-type", input.libraryType);
  if (input.libraryId !== void 0) args.push("--library-id", String(input.libraryId));
  const child = spawn3(cli.command, args, {
    cwd: cli.cwd,
    env: { ...process.env, LITERATURE_ZOTERO_MCP_DATA_DIR: input.dataDir },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const stdout = [];
  const stderr = [];
  child.stdout.on("data", (chunk) => stdout.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
  child.stderr.on("data", (chunk) => stderr.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
  const code = await new Promise((resolve6, reject) => {
    child.once("error", reject);
    child.once("close", (status) => resolve6(status ?? 1));
  });
  const text = Buffer.concat(stdout).toString("utf8").trim();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text.split("\n").at(-1) ?? "") : null;
  } catch {
    parsed = null;
  }
  if (!parsed || parsed.ok !== true) {
    const message = typeof parsed?.message === "string" ? parsed.message : Buffer.concat(stderr).toString("utf8").trim() || "Word refresh failed.";
    const errorCode = typeof parsed?.error === "string" ? parsed.error : "refresh_failed";
    throw new ReviewRequestError(errorCode, message, code === 2 ? 400 : 500);
  }
  return parsed;
};
function createSlugLock() {
  const tails = /* @__PURE__ */ new Map();
  return async function withSlugLock(key, work) {
    const previous = tails.get(key) ?? Promise.resolve();
    let release = () => {
    };
    const current = new Promise((resolve6) => {
      release = resolve6;
    });
    const chained = previous.then(() => current);
    tails.set(key, chained);
    await previous;
    try {
      return await work();
    } finally {
      release();
      if (tails.get(key) === chained) tails.delete(key);
    }
  };
}

// src/http-server.ts
var MAX_BODY = 64 * 1024;
function sendJson(res, status, body) {
  const payload = `${JSON.stringify(body)}
`;
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload)
  });
  res.end(payload);
}
function writeSse(res, event, data) {
  res.write(`event: ${event}
`);
  res.write(`data: ${JSON.stringify(data)}

`);
}
function isLoopback(req) {
  const addr = req.socket.remoteAddress ?? "";
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}
function hostAllowed(req) {
  const host = (req.headers.host ?? "").split(":")[0]?.toLowerCase();
  return host === "127.0.0.1" || host === "localhost";
}
function originAllowed(origin) {
  if (!origin) return true;
  const value = origin.trim().toLowerCase();
  if (!value || value === "null") return true;
  return value.startsWith("chrome://") || value.startsWith("resource://") || value.startsWith("moz-extension://");
}
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_BODY) throw Object.assign(new Error("request too large"), { status: 413 });
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}
function authorized(req, token) {
  const bearer = extractBearer(typeof req.headers.authorization === "string" ? req.headers.authorization : void 0);
  const headerToken = typeof req.headers["x-xpolar-helper-token"] === "string" ? req.headers["x-xpolar-helper-token"] : null;
  const provided = bearer ?? headerToken;
  return Boolean(provided && tokensEqual(provided, token));
}
function createHelperServer(options) {
  let active = null;
  const healthCache = createHealthCache(options.healthCacheTtlMs ?? HEALTH_CACHE_TTL_MS);
  const cancelActive = (id) => {
    if (!active) return false;
    if (id && active.id !== id) return false;
    active.adapter.cancel();
    active.abort.abort();
    return true;
  };
  const withSlugLock = createSlugLock();
  const refreshReview = options.refreshReview ?? refreshReviewViaRuntime;
  const server = createServer(async (req, res) => {
    try {
      if (!isLoopback(req) || !hostAllowed(req)) {
        sendJson(res, 403, { error: "loopback_only" });
        return;
      }
      if (!originAllowed(typeof req.headers.origin === "string" ? req.headers.origin : void 0)) {
        sendJson(res, 403, { error: "origin_rejected" });
        return;
      }
      if (req.method === "OPTIONS") {
        res.writeHead(204, { "cache-control": "no-store" });
        res.end();
        return;
      }
      if (!authorized(req, options.token)) {
        sendJson(res, 401, { error: "unauthorized" });
        return;
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (req.method === "GET" && url.pathname === "/v1/health") {
        const refresh = url.searchParams.get("refresh") === "1" || url.searchParams.get("refresh") === "true";
        const health = await healthCache.get(
          [options.adapters.claude, options.adapters.codex, options.adapters.agent, options.adapters.gemini],
          options.pluginRoot,
          { refresh }
        );
        sendJson(res, 200, { ...health, helper_build: options.helperBuild ?? "" });
        return;
      }
      if (req.method === "POST" && url.pathname === "/v1/shutdown") {
        sendJson(res, 200, { ok: true });
        options.requestShutdown?.();
        return;
      }
      if (req.method === "GET" && url.pathname === "/v1/reviews") {
        try {
          const itemKeyRaw = url.searchParams.get("item_key");
          const slugRaw = url.searchParams.get("slug");
          const libraryTypeRaw = url.searchParams.get("library_type");
          const libraryIdRaw = url.searchParams.get("library_id");
          if (!itemKeyRaw && !slugRaw) {
            sendJson(res, 400, { error: "invalid_query", message: "Pass item_key or slug." });
            return;
          }
          const itemKey = itemKeyRaw ? assertSafeItemKey(itemKeyRaw) : void 0;
          const slug = slugRaw ? assertSafeSlug(slugRaw) : void 0;
          const libraryType = libraryTypeRaw === "user" || libraryTypeRaw === "group" ? libraryTypeRaw : void 0;
          if (libraryTypeRaw && !libraryType) {
            sendJson(res, 400, { error: "invalid_library", message: "library_type must be user or group." });
            return;
          }
          const libraryId = libraryIdRaw == null || libraryIdRaw === "" ? void 0 : Number(libraryIdRaw);
          const projects = await listReviewArtifacts({
            dataDir: options.dataDir,
            itemKey,
            slug,
            libraryType,
            libraryId
          });
          sendJson(res, 200, { ok: true, projects });
        } catch (error) {
          if (error instanceof ReviewRequestError) {
            sendJson(res, error.status, { error: error.code, message: error.message });
            return;
          }
          throw error;
        }
        return;
      }
      if (req.method === "POST" && url.pathname === "/v1/reviews/refresh") {
        let body;
        try {
          body = JSON.parse(await readBody(req));
        } catch (error) {
          const status = error.status ?? 400;
          sendJson(res, status, { error: "invalid_json" });
          return;
        }
        try {
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            throw new ReviewRequestError("invalid_json", "Refresh body must be an object.");
          }
          const payload = body;
          if (typeof payload.path === "string" || typeof payload.directory === "string" || typeof payload.draft_path === "string") {
            throw new ReviewRequestError("invalid_path", "Refresh accepts a review slug, not a filesystem path.");
          }
          const slug = assertSafeSlug(payload.slug);
          const libraryType = payload.library_type === "user" || payload.library_type === "group" ? payload.library_type : void 0;
          if (payload.library_type !== void 0 && !libraryType) {
            throw new ReviewRequestError("invalid_library", "library_type must be user or group.");
          }
          const libraryId = payload.library_id === void 0 ? void 0 : payload.library_id;
          if (libraryId !== void 0 && (!Number.isInteger(libraryId) || libraryId < 0)) {
            throw new ReviewRequestError("invalid_library", "library_id is invalid.");
          }
          const lockKey = `${libraryType ?? "any"}-${libraryId ?? "any"}:${slug}`;
          const result = await withSlugLock(lockKey, () => refreshReview({
            dataDir: options.dataDir,
            pluginRoot: options.pluginRoot,
            slug,
            libraryType,
            libraryId
          }));
          sendJson(res, 200, result);
        } catch (error) {
          if (error instanceof ReviewRequestError) {
            sendJson(res, error.status, { error: error.code, message: error.message });
            return;
          }
          sendJson(res, 500, {
            error: "refresh_failed",
            message: error instanceof Error ? error.message : String(error)
          });
        }
        return;
      }
      if (req.method === "POST" && url.pathname === "/v1/turns") {
        if (active) {
          sendJson(res, 409, { error: "turn_in_flight", turn_id: active.id });
          return;
        }
        if (!options.pluginRoot) {
          sendJson(res, 503, { error: "mcp_bundle_missing" });
          return;
        }
        let body;
        try {
          body = JSON.parse(await readBody(req));
        } catch (error) {
          const status = error.status ?? 400;
          sendJson(res, status, { error: "invalid_json" });
          return;
        }
        const parsed = parseTurnRequest(body);
        if (!parsed.ok) {
          sendJson(res, 400, { error: parsed.error });
          return;
        }
        const adapter = options.adapters[parsed.context.agent];
        const detected = await adapter.detect();
        if (!detected.cli_found) {
          sendJson(res, 409, { error: "cli_missing", agent: parsed.context.agent });
          return;
        }
        const auth = await adapter.authStatus();
        if (!auth.logged_in) {
          sendJson(res, 409, { error: "signed_out", agent: parsed.context.agent });
          return;
        }
        const turnId = randomUUID();
        const sessionDir = join12(sessionsDir(options.dataDir), turnId);
        mkdirSync2(sessionDir, { recursive: true, mode: 448 });
        const abort = new AbortController();
        active = { id: turnId, adapter, abort };
        res.writeHead(200, {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-store",
          connection: "keep-alive"
        });
        writeSse(res, "status", { turn_id: turnId, agent: parsed.context.agent, state: "started" });
        const onClose = () => {
          if (!res.writableEnded && active?.id === turnId) cancelActive(turnId);
        };
        res.on("close", onClose);
        try {
          const result = await adapter.startTurn({
            turnId,
            context: parsed.context,
            sessionDir,
            pluginRoot: options.pluginRoot,
            nodePath: options.nodePath ?? process.execPath,
            timeoutMs: options.turnTimeoutMs,
            firstTokenTimeoutMs: options.firstTokenTimeoutMs,
            onEvent: (event) => {
              if (event.type === "token") writeSse(res, "token", { text: event.text });
              else if (event.type === "tool") writeSse(res, "tool", { name: event.name, server: event.server ?? null });
              else if (event.type === "status") writeSse(res, "status", { message: event.message });
            }
          });
          const validated = result.structured ? validateChatAnswer(result.structured, parsed.context.item_key) : validateChatAnswerText(result.finalText, parsed.context.item_key);
          if (validated.ok) {
            for (const card of validated.answer.cards) writeSse(res, "card", card);
            writeSse(res, "done", {
              turn_id: turnId,
              unverified: false,
              answer: validated.answer,
              dropped_cards: validated.dropped_cards
            });
          } else {
            writeSse(res, "done", {
              turn_id: turnId,
              unverified: true,
              answer_markdown: validated.raw,
              cards: [],
              reason: validated.reason
            });
          }
        } catch (error) {
          const code = error.code ?? "cli_error";
          writeSse(res, "error", { turn_id: turnId, code, message: error instanceof Error ? error.message : String(error) });
          writeSse(res, "done", { turn_id: turnId, cancelled: code === "cancelled", error: code });
        } finally {
          res.off("close", onClose);
          if (active?.id === turnId) active = null;
          res.end();
        }
        return;
      }
      const cancelMatch = /^\/v1\/turns\/([^/]+)(?:\/cancel)?$/.exec(url.pathname);
      if (cancelMatch && (req.method === "DELETE" && !url.pathname.endsWith("/cancel") || req.method === "POST" && url.pathname.endsWith("/cancel"))) {
        const id = decodeURIComponent(cancelMatch[1] ?? "");
        if (!cancelActive(id)) {
          sendJson(res, 404, { error: "turn_not_found" });
          return;
        }
        sendJson(res, 200, { cancelled: true, turn_id: id });
        return;
      }
      sendJson(res, 404, { error: "not_found" });
    } catch (error) {
      helperLog(`request failed: ${error instanceof Error ? error.message : String(error)}`, [options.token]);
      if (!res.headersSent) sendJson(res, 500, { error: "internal" });
      else res.end();
    }
  });
  server.on("close", () => {
    cancelActive();
  });
  return server;
}
function listenLoopback(server, port = 0) {
  return new Promise((resolve6, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("helper did not bind a TCP port"));
        return;
      }
      resolve6(address.port);
    });
  });
}

// src/settings.ts
import { readFileSync as readFileSync7 } from "node:fs";
function readHelperSettings(dataDir) {
  try {
    const parsed = JSON.parse(readFileSync7(settingsFilePath(dataDir), "utf8"));
    return {
      claude_path: typeof parsed.claude_path === "string" ? parsed.claude_path : void 0,
      codex_path: typeof parsed.codex_path === "string" ? parsed.codex_path : void 0,
      agent_path: typeof parsed.agent_path === "string" ? parsed.agent_path : void 0,
      gemini_path: typeof parsed.gemini_path === "string" ? parsed.gemini_path : void 0
    };
  } catch {
    return {};
  }
}

// src/helper.ts
async function startHelper(options = {}) {
  const env = options.env ?? process.env;
  applyGuiPath(env, { probeUserPath: env.AGENT_CHAT_SKIP_LOGIN_PATH !== "1" });
  const dataDir = options.dataDir ?? defaultDataDir(env);
  ensurePrivateDir(agentChatDir(dataDir));
  const helperBuild = helperBuildIdFromArgv();
  if (await helperHealthOk(dataDir)) {
    const pairing = readPairingFile(dataDir);
    const sameBuild = !!helperBuild && pairing?.helper_build === helperBuild && pairing.helper_version === HELPER_VERSION;
    if (sameBuild) {
      helperLog("helper already running; leaving the existing instance in place");
      return {
        port: 0,
        token: "",
        dataDir,
        server: null,
        alreadyRunning: true,
        close: async () => {
        }
      };
    }
    helperLog("running helper does not match this bundle; refusing to reuse it");
    throw Object.assign(new Error("A different helper build is already running."), { code: "helper_stale" });
  }
  const lock = acquireInstanceLock(dataDir);
  if (!lock.acquired) {
    if (await helperHealthOk(dataDir)) {
      const pairing = readPairingFile(dataDir);
      const sameBuild = !!helperBuild && pairing?.helper_build === helperBuild && pairing.helper_version === HELPER_VERSION;
      if (!sameBuild) {
        throw Object.assign(new Error("A different helper build is already running."), { code: "helper_stale" });
      }
      return {
        port: 0,
        token: "",
        dataDir,
        server: null,
        alreadyRunning: true,
        close: async () => {
        }
      };
    }
    throw Object.assign(new Error("Another helper instance holds the lock."), { code: "helper_locked" });
  }
  const settings = readHelperSettings(dataDir);
  const pluginRoot = options.pluginRoot === void 0 ? discoverPluginRoot(env) : options.pluginRoot;
  const token = createPairingToken();
  const adapters = {
    claude: createClaudeAdapter({
      overridePath: options.claudePath ?? settings.claude_path ?? env.AGENT_CHAT_CLAUDE_PATH,
      env
    }),
    codex: createCodexAdapter({
      dataDir,
      pluginRoot: pluginRoot ?? "",
      nodePath: process.execPath,
      overridePath: options.codexPath ?? settings.codex_path ?? env.AGENT_CHAT_CODEX_PATH,
      env
    }),
    agent: createAgentCliAdapter({
      dataDir,
      pluginRoot: pluginRoot ?? "",
      nodePath: process.execPath,
      overridePath: options.agentPath ?? settings.agent_path ?? env.AGENT_CHAT_AGENT_PATH,
      env
    }),
    gemini: createGeminiAdapter({
      dataDir,
      pluginRoot: pluginRoot ?? "",
      nodePath: process.execPath,
      overridePath: options.geminiPath ?? settings.gemini_path ?? env.AGENT_CHAT_GEMINI_PATH,
      env
    })
  };
  const server = createHelperServer({
    dataDir,
    token,
    pluginRoot,
    adapters,
    turnTimeoutMs: options.turnTimeoutMs ?? Number(env.AGENT_CHAT_TURN_TIMEOUT_MS ?? 18e4),
    firstTokenTimeoutMs: options.firstTokenTimeoutMs ?? Number(env.AGENT_CHAT_FIRST_TOKEN_TIMEOUT_MS ?? 6e4),
    refreshReview: options.refreshReview,
    healthCacheTtlMs: options.healthCacheTtlMs ?? Number(env.AGENT_CHAT_HEALTH_TTL_MS ?? 15e3),
    helperBuild,
    requestShutdown: () => {
      void closeHelper().finally(() => {
        process.exit(0);
      });
    }
  });
  const port = await listenLoopback(server);
  writePairingFile(dataDir, {
    port,
    token,
    pid: process.pid,
    helper_version: HELPER_VERSION,
    helper_build: helperBuild
  });
  helperLog(`listening on 127.0.0.1:${port}`, [token]);
  let closing = null;
  const closeHelper = () => {
    if (closing) return closing;
    closing = new Promise((resolve6, reject) => {
      adapters.claude.cancel();
      adapters.codex.cancel();
      adapters.agent.cancel();
      adapters.gemini.cancel();
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        lock.release();
        try {
          unlinkSync4(pairingFilePath(dataDir));
        } catch {
        }
        if (error) reject(error);
        else resolve6();
      };
      server.close((error) => finish(error ?? void 0));
      if (typeof server.closeAllConnections === "function") server.closeAllConnections();
      setTimeout(() => finish(), 1500).unref();
    });
    return closing;
  };
  return {
    port,
    token,
    dataDir,
    server,
    close: closeHelper
  };
}

// src/index.ts
function wantsEnsure(argv = process.argv) {
  return argv.includes("--ensure");
}
async function main() {
  if (wantsEnsure() && process.env.AGENT_CHAT_HELPER_CHILD !== "1") {
    const result = await ensureHelper({ entry: fileURLToPath3(import.meta.url) });
    if (!result.ok) {
      helperLog(`ensure failed: ${result.reason ?? "unknown"}`);
      process.exit(result.reason === "node_missing" ? 2 : 1);
    }
    process.exit(0);
  }
  let helper;
  try {
    helper = await startHelper();
  } catch (error) {
    const code = error.code;
    if (code === "helper_locked" || code === "helper_stale") {
      helperLog(code === "helper_stale" ? "a different helper build is running; exiting" : "another helper is starting; exiting");
      process.exit(code === "helper_stale" ? 1 : 0);
    }
    throw error;
  }
  if (helper.alreadyRunning) {
    helperLog("helper already running");
    process.exit(0);
  }
  const shutdown = async () => {
    helperLog("shutting down");
    await helper.close();
    process.exit(0);
  };
  process.on("SIGINT", () => {
    void shutdown();
  });
  process.on("SIGTERM", () => {
    void shutdown();
  });
}
main().catch((error) => {
  helperLog(`FATAL ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  process.exit(1);
});
