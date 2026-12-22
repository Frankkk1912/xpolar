/*
 * Zero-terminal launcher for the local XPOLAR agent-chat helper.
 *
 * Finds Node.js from GUI-safe locations, copies the bundled helper onto a real
 * filesystem path, and starts it detached with no console window. Never asks
 * the user to open a terminal, clone the repo, or run npm.
 *
 * "var" so Services.scriptloader.loadSubScript attaches the export to the
 * caller's scope; assigning to globalThis would miss the scope and crash startup.
 */
// eslint-disable-next-line no-unused-vars -- this var IS the module export
var LiteratureAgentChatLauncher = (function () {
  "use strict";

  const NODE_DOWNLOAD_URL = "https://nodejs.org/en/download";
  const MIN_NODE = [22, 13, 0];
  const START_TIMEOUT_MS = 15000;
  const HELPER_RELATIVE = ["helper", "index.mjs"];

  function nodeDownloadUrl() {
    return NODE_DOWNLOAD_URL;
  }

  function pathJoin(join, parts) {
    return parts.reduce((left, right) => (left ? join(left, right) : right), "");
  }

  function parseNodeVersion(text) {
    const match = /v?(\d+)\.(\d+)\.(\d+)/.exec(String(text || ""));
    if (!match) return null;
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }

  function nodeVersionOk(version) {
    if (!version) return false;
    for (let i = 0; i < 3; i += 1) {
      if (version[i] > MIN_NODE[i]) return true;
      if (version[i] < MIN_NODE[i]) return false;
    }
    return true;
  }

  function candidateNodePaths(input) {
    const join = input.join;
    const home = input.home || "";
    const env = input.env || (() => "");
    const isWin = !!input.isWin;
    const paths = [];
    const push = (value) => { if (value) paths.push(value); };
    const explicit = String(env("AGENT_CHAT_NODE_PATH") || "").trim();
    push(explicit);
    const pathValue = String(env("PATH") || env("Path") || "");
    const delim = isWin ? ";" : ":";
    for (const dir of pathValue.split(delim)) {
      if (!dir) continue;
      push(join(dir, isWin ? "node.exe" : "node"));
    }
    if (isWin) {
      const programFiles = String(env("ProgramFiles") || "C:\\Program Files");
      const local = String(env("LOCALAPPDATA") || join(home, "AppData", "Local"));
      const appData = String(env("APPDATA") || join(home, "AppData", "Roaming"));
      push(join(programFiles, "nodejs", "node.exe"));
      push(join(local, "Programs", "nodejs", "node.exe"));
      push(join(appData, "nvm", "node.exe"));
      push(join(home, "scoop", "shims", "node.exe"));
      push(join(local, "Microsoft", "WinGet", "Links", "node.exe"));
      const nvmSymlink = String(env("NVM_SYMLINK") || "").trim();
      if (nvmSymlink) push(join(nvmSymlink, "node.exe"));
      push(join(home, ".volta", "bin", "node.exe"));
    }
    else {
      push("/opt/homebrew/bin/node");
      push("/usr/local/bin/node");
      push("/usr/bin/node");
      push(join(home, ".local", "bin", "node"));
      push(join(home, ".volta", "bin", "node"));
      push(join(home, ".asdf", "shims", "node"));
      push(join(home, ".local", "share", "mise", "shims", "node"));
      push(join(home, ".fnm", "aliases", "default", "bin", "node"));
      push(join(home, ".local", "share", "fnm", "aliases", "default", "bin", "node"));
      push(join(home, "Library", "pnpm", "node"));
      const nvmRoot = join(home, ".nvm", "versions", "node");
      const versions = typeof input.listDir === "function" ? input.listDir(nvmRoot) : [];
      for (const name of versions || []) push(join(nvmRoot, name, "bin", "node"));
    }
    const seen = new Set();
    const unique = [];
    for (const path of paths) {
      const key = isWin ? path.toLowerCase() : path;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(path);
    }
    return unique;
  }

  async function firstExisting(paths, exists) {
    for (const path of paths) {
      try {
        if (path && await exists(path)) return path;
      }
      catch { /* try the next candidate */ }
    }
    return null;
  }

  function helperInstallPath(dataDir, join) {
    return join(dataDir, "agent-chat", "helper", "index.mjs");
  }

  function rootFileUrl(rootURI, relative) {
    const root = String(rootURI || "");
    const suffix = relative.replace(/^\//, "");
    if (!root) return suffix;
    return (root.endsWith("/") ? root : root + "/") + suffix;
  }

  function create(deps) {
    if (!deps || typeof deps.exists !== "function") {
      throw new Error("Helper launcher needs an exists() probe.");
    }
    const join = deps.join;
    let starting = null;
    let lastFailure = null;

    async function findNode() {
      if (typeof deps.findNode === "function") return deps.findNode();
      const candidates = candidateNodePaths(deps);
      return firstExisting(candidates, deps.exists);
    }

    async function materializeHelper() {
      if (typeof deps.helperPath === "function") {
        const custom = await deps.helperPath();
        if (custom) return custom;
      }
      const dest = helperInstallPath(deps.dataDir, join);
      if (typeof deps.readBundledHelper !== "function") {
        if (await deps.exists(dest)) return dest;
        return null;
      }
      let bundled;
      try { bundled = await deps.readBundledHelper(); }
      catch { bundled = null; }
      if (typeof bundled === "string" && bundled.trim()) {
        if (typeof deps.writeHelper === "function") await deps.writeHelper(dest, bundled);
        return dest;
      }
      if (await deps.exists(dest)) return dest;
      const fallbacks = typeof deps.helperCandidates === "function" ? deps.helperCandidates() : [];
      return firstExisting(fallbacks, deps.exists);
    }

    async function probeHealth() {
      if (typeof deps.health === "function") return deps.health();
      return { state: "helper_down", reason: "missing" };
    }

    async function waitUntilRunning(timeoutMs) {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        const health = await probeHealth();
        if (health && health.state && health.state !== "helper_down" && health.state !== "unreachable") {
          return health;
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return probeHealth();
    }

    async function spawnHelper(nodePath, helperPath) {
      if (typeof deps.spawnHelper !== "function") {
        const error = new Error("No helper spawn method is available.");
        error.code = "spawn_unavailable";
        throw error;
      }
      return deps.spawnHelper({
        nodePath,
        helperPath,
        dataDir: deps.dataDir,
        pluginRoot: typeof deps.pluginRoot === "function" ? await deps.pluginRoot() : deps.pluginRoot,
        hidden: true,
      });
    }

    async function ensureStarted(options) {
      const force = !!(options && options.force);
      if (starting) return starting;
      starting = (async () => {
        const current = await probeHealth();
        if (!force && current && current.state && current.state !== "helper_down" && current.state !== "unreachable") {
          lastFailure = null;
          return { ok: true, alreadyRunning: true, health: current };
        }
        const nodePath = await findNode();
        if (!nodePath) {
          lastFailure = { ok: false, reason: "node_missing", actionUrl: NODE_DOWNLOAD_URL };
          return lastFailure;
        }
        if (typeof deps.nodeVersion === "function") {
          const version = parseNodeVersion(await deps.nodeVersion(nodePath));
          if (version && !nodeVersionOk(version)) {
            lastFailure = { ok: false, reason: "node_too_old", actionUrl: NODE_DOWNLOAD_URL, nodePath };
            return lastFailure;
          }
        }
        const helperPath = await materializeHelper();
        if (!helperPath) {
          lastFailure = { ok: false, reason: "helper_missing" };
          return lastFailure;
        }
        try {
          await spawnHelper(nodePath, helperPath);
        }
        catch (error) {
          lastFailure = {
            ok: false,
            reason: "spawn_failed",
            message: error && error.message ? error.message : String(error),
          };
          return lastFailure;
        }
        const health = await waitUntilRunning((options && options.timeoutMs) || START_TIMEOUT_MS);
        if (health && health.state && health.state !== "helper_down" && health.state !== "unreachable") {
          lastFailure = null;
          return { ok: true, alreadyRunning: false, health, nodePath, helperPath };
        }
        lastFailure = { ok: false, reason: "start_timeout", health };
        return lastFailure;
      })();
      try {
        return await starting;
      }
      finally {
        starting = null;
      }
    }

    return Object.freeze({
      findNode,
      materializeHelper,
      ensureStarted,
      lastFailure: () => lastFailure,
      isStarting: () => !!starting,
    });
  }

  function createDesktop(input) {
    const Zotero = input.Zotero;
    const Services = input.Services;
    const Components = input.Components;
    const IOUtils = input.IOUtils;
    const PathUtils = input.PathUtils;
    if (typeof LiteratureDataDir === "undefined" || !LiteratureDataDir || typeof LiteratureDataDir.resolve !== "function") {
      throw new Error("LiteratureDataDir is not loaded.");
    }
    const envGet = (key) => {
      try { return Services.env.get(key); }
      catch { return ""; }
    };
    const home = Services.dirsvc.get("Home", Components.interfaces.nsIFile).path;
    const dataDir = LiteratureDataDir.resolve({
      env: envGet, isWin: !!Zotero.isWin, isMac: !!Zotero.isMac, home, join: PathUtils.join.bind(PathUtils),
    });
    const rootURI = input.rootURI || "";

    async function exists(path) {
      try { return await IOUtils.exists(path); }
      catch { return false; }
    }

    function listDir(path) {
      try {
        const dir = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
        dir.initWithPath(path);
        if (!dir.exists() || !dir.isDirectory()) return [];
        const names = [];
        const entries = dir.directoryEntries;
        while (entries.hasMoreElements()) {
          const entry = entries.getNext().QueryInterface(Components.interfaces.nsIFile);
          names.push(entry.leafName);
        }
        return names;
      }
      catch { return []; }
    }

    async function readBundledHelper() {
      const urls = [
        rootFileUrl(rootURI, "helper/index.mjs"),
        rootFileUrl(rootURI, "agent-chat/bundle/index.mjs"),
      ];
      if (typeof input.readURI === "function") {
        for (const url of urls) {
          try {
            const text = await input.readURI(url);
            if (typeof text === "string" && text.trim()) return text;
          }
          catch { /* try the next packaged path */ }
        }
      }
      if (typeof fetch === "function") {
        for (const url of urls) {
          try {
            const response = await fetch(url);
            if (response && response.ok) {
              const text = await response.text();
              if (text && text.trim()) return text;
            }
          }
          catch { /* jar fetch may fail; fall through */ }
        }
      }
      return null;
    }

    async function writeHelper(dest, contents) {
      const dir = PathUtils.parent(dest);
      await IOUtils.makeDirectory(dir, { ignoreExisting: true, createAncestors: true });
      if (typeof IOUtils.writeUTF8 === "function") {
        await IOUtils.writeUTF8(dest, contents);
        return;
      }
      await IOUtils.write(dest, new TextEncoder().encode(contents));
    }

    function helperCandidates() {
      const extras = [];
      const pluginRoot = String(envGet("AGENT_CHAT_PLUGIN_ROOT") || envGet("XPOLAR_PLUGIN_ROOT") || "").trim();
      if (pluginRoot) extras.push(PathUtils.join(pluginRoot, "agent-chat", "bundle", "index.mjs"));
      extras.push(PathUtils.join(dataDir, "agent-chat", "helper", "index.mjs"));
      return extras;
    }

    async function spawnHelper(plan) {
      const env = {
        LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir,
      };
      if (plan.pluginRoot) env.AGENT_CHAT_PLUGIN_ROOT = plan.pluginRoot;
      if (Zotero.isWin) {
        let vbs = PathUtils.join(dataDir, "agent-chat", "helper", "start-helper.vbs");
        try {
          const vbsUrl = rootFileUrl(rootURI, "helper/start-helper.vbs");
          let vbsText = null;
          if (typeof fetch === "function") {
            const response = await fetch(vbsUrl);
            if (response && response.ok) vbsText = await response.text();
          }
          if (vbsText) await writeHelper(vbs, vbsText);
        }
        catch { /* fall through to a direct hidden spawn */ }
        const wscript = "C:\\Windows\\System32\\wscript.exe";
        if (await exists(vbs) && await exists(wscript)) {
          // wscript is a GUI binary, and the VBS starts Node with window style 0.
          await runProcess(wscript, ["//B", "//Nologo", vbs, plan.nodePath, plan.helperPath, dataDir], {
            ...env,
            AGENT_CHAT_HELPER_CHILD: "1",
          }, false);
          return { method: "wscript" };
        }
      }
      // --ensure re-spawns a detached helper and exits once /v1/health answers.
      await runProcess(plan.nodePath, [plan.helperPath, "--ensure"], env, true);
      return { method: "ensure" };
    }

    async function runProcess(command, args, extraEnv, waitForExit) {
      try {
        const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
        const environment = Object.entries(extraEnv || {}).map(([key, value]) => key + "=" + value);
        const proc = await Subprocess.call({
          command,
          arguments: args,
          environment,
          environmentAppend: true,
          stderr: "pipe",
        });
        if (waitForExit && proc && typeof proc.wait === "function") await proc.wait();
        return;
      }
      catch { /* fall through to nsIProcess */ }
      const file = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
      file.initWithPath(command);
      const process = Components.classes["@mozilla.org/process/util;1"].createInstance(Components.interfaces.nsIProcess);
      process.init(file);
      process.run(!!waitForExit, args, args.length);
    }

    async function nodeVersion(nodePath) {
      try {
        const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
        const proc = await Subprocess.call({
          command: nodePath,
          arguments: ["--version"],
          stderr: "pipe",
        });
        let stdout = "";
        // Subprocess pipe read APIs differ slightly across Gecko versions.
        if (proc.stdout && typeof proc.stdout.readString === "function") {
          stdout = await proc.stdout.readString();
        }
        await proc.wait();
        return stdout;
      }
      catch { return ""; }
    }

    return create({
      dataDir,
      env: envGet,
      home,
      isWin: !!Zotero.isWin,
      join: PathUtils.join.bind(PathUtils),
      exists,
      listDir,
      readBundledHelper,
      writeHelper,
      helperCandidates,
      spawnHelper,
      nodeVersion,
      health: input.health,
      pluginRoot: () => String(envGet("AGENT_CHAT_PLUGIN_ROOT") || envGet("XPOLAR_PLUGIN_ROOT") || "").trim() || null,
    });
  }

  return Object.freeze({
    NODE_DOWNLOAD_URL,
    MIN_NODE,
    START_TIMEOUT_MS,
    HELPER_RELATIVE,
    nodeDownloadUrl,
    parseNodeVersion,
    nodeVersionOk,
    candidateNodePaths,
    helperInstallPath,
    create,
    createDesktop,
  });
})();
