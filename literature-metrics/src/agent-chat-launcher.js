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
  const HELPER_VERSION = "0.14.1";
  const SHA256_K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
  ];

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

  function utf8Bytes(value) {
    const bytes = [];
    for (const character of String(value)) {
      const code = character.codePointAt(0);
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
    return bytes;
  }

  function rotateRight(value, bits) { return (value >>> bits) | (value << (32 - bits)); }

  function sha256Hex(value) {
    const bytes = utf8Bytes(value);
    const bitLength = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    const high = Math.floor(bitLength / 0x100000000);
    const low = bitLength >>> 0;
    for (let shift = 24; shift >= 0; shift -= 8) bytes.push((high >>> shift) & 0xff);
    for (let shift = 24; shift >= 0; shift -= 8) bytes.push((low >>> shift) & 0xff);
    const hash = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const words = new Array(64);
    for (let offset = 0; offset < bytes.length; offset += 64) {
      for (let index = 0; index < 16; index += 1) {
        const cursor = offset + index * 4;
        words[index] = ((bytes[cursor] << 24) | (bytes[cursor + 1] << 16) | (bytes[cursor + 2] << 8) | bytes[cursor + 3]) >>> 0;
      }
      for (let index = 16; index < 64; index += 1) {
        const s0 = rotateRight(words[index - 15], 7) ^ rotateRight(words[index - 15], 18) ^ (words[index - 15] >>> 3);
        const s1 = rotateRight(words[index - 2], 17) ^ rotateRight(words[index - 2], 19) ^ (words[index - 2] >>> 10);
        words[index] = (words[index - 16] + s0 + words[index - 7] + s1) >>> 0;
      }
      let [a,b,c,d,e,f,g,h] = hash;
      for (let index = 0; index < 64; index += 1) {
        const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
        const choice = (e & f) ^ (~e & g);
        const temp1 = (h + s1 + choice + SHA256_K[index] + words[index]) >>> 0;
        const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
        const majority = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (s0 + majority) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      const next = [a,b,c,d,e,f,g,h];
      for (let index = 0; index < 8; index += 1) hash[index] = (hash[index] + next[index]) >>> 0;
    }
    return hash.map((word) => word.toString(16).padStart(8, "0")).join("");
  }

  function helperIdentity(health) {
    const body = health && health.health ? health.health : health;
    return {
      version: body && typeof body.helper_version === "string" ? body.helper_version : "",
      build: body && typeof body.helper_build === "string" ? body.helper_build : "",
    };
  }

  function helperMatches(health, expectedBuild) {
    const identity = helperIdentity(health);
    return identity.version === HELPER_VERSION && !!expectedBuild && identity.build === expectedBuild;
  }

  /** A failed probe is not proof that the pid is gone. */
  function pidAliveFromProbe(probe) {
    if (!probe || probe.failed) return true;
    if (probe.platform === "win32") {
      const stdout = String(probe.stdout || "");
      if (!stdout.trim()) return true;
      if (/No tasks are running/i.test(stdout)) return false;
      return stdout.includes(String(probe.pid));
    }
    return probe.exitCode === 0;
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
      let sawTooOld = false;
      for (const path of candidates) {
        try {
          if (!path || !(await deps.exists(path))) continue;
        }
        catch { continue; }
        if (typeof deps.nodeVersion === "function") {
          const version = parseNodeVersion(await deps.nodeVersion(path));
          if (version && !nodeVersionOk(version)) {
            sawTooOld = true;
            continue;
          }
        }
        return path;
      }
      if (sawTooOld) {
        const error = new Error("node_too_old");
        error.code = "node_too_old";
        throw error;
      }
      return null;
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

    async function waitUntilRunning(timeoutMs, expectedBuild) {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        const health = await probeHealth();
        const healthy = health && health.state && health.state !== "helper_down" && health.state !== "unreachable";
        if (healthy && (!expectedBuild || helperMatches(health, expectedBuild))) return health;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return probeHealth();
    }

    function helperLockPath() {
      return join(deps.dataDir, "agent-chat", "helper.lock");
    }

    async function readLockPid() {
      if (typeof deps.readLock === "function") {
        try {
          const parsed = JSON.parse(await deps.readLock());
          return parsed && typeof parsed.pid === "number" ? parsed.pid : null;
        }
        catch { return null; }
      }
      return null;
    }

    async function lockStillHeld() {
      if (typeof deps.lockStillHeld === "function") return deps.lockStillHeld();
      if (typeof deps.exists !== "function" || !(await deps.exists(helperLockPath()))) return false;
      const pid = await readLockPid();
      if (!pid) return true;
      if (typeof deps.pidAlive === "function") return deps.pidAlive(pid);
      return true;
    }

    async function helperReleased() {
      if (typeof deps.helperReleased === "function") return deps.helperReleased();
      const health = await probeHealth();
      const down = !health || health.state === "helper_down" || health.state === "unreachable";
      if (!down) return false;
      return !(await lockStillHeld());
    }

    async function waitUntilReleased(timeoutMs) {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        if (await helperReleased()) return true;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return helperReleased();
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

    async function bundledHelperText() {
      if (typeof deps.readBundledHelper !== "function") return null;
      try {
        const bundled = await deps.readBundledHelper();
        return typeof bundled === "string" && bundled.trim() ? bundled : null;
      }
      catch { return null; }
    }

    async function stopRunningHelper() {
      if (typeof deps.stopHelper === "function") {
        await deps.stopHelper();
        return;
      }
    }

    async function ensureStarted(options) {
      if (starting) return starting;
      starting = (async () => {
        const bundled = await bundledHelperText();
        const expectedBuild = bundled ? sha256Hex(bundled) : "";
        const current = await probeHealth();
        const healthy = current && current.state && current.state !== "helper_down" && current.state !== "unreachable";
        if (healthy && helperMatches(current, expectedBuild)) {
          lastFailure = null;
          return { ok: true, alreadyRunning: true, health: current };
        }
        if (healthy) {
          await stopRunningHelper();
          const releaseWait = typeof deps.releaseTimeoutMs === "number" ? deps.releaseTimeoutMs : 8000;
          if (!(await waitUntilReleased(releaseWait))) {
            if (typeof deps.killHelper === "function") await deps.killHelper();
            if (!(await waitUntilReleased(Math.min(releaseWait, 4000)))) {
              lastFailure = { ok: false, reason: "replace_failed" };
              return lastFailure;
            }
          }
        }
        let nodePath;
        try { nodePath = await findNode(); }
        catch (error) {
          if (error && error.code === "node_too_old") {
            lastFailure = { ok: false, reason: "node_too_old", actionUrl: NODE_DOWNLOAD_URL };
            return lastFailure;
          }
          throw error;
        }
        if (!nodePath) {
          lastFailure = { ok: false, reason: "node_missing", actionUrl: NODE_DOWNLOAD_URL };
          return lastFailure;
        }
        if (typeof deps.findNode === "function" && typeof deps.nodeVersion === "function") {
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
        const timeoutMs = (options && options.timeoutMs) || START_TIMEOUT_MS;
        let health = null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          if (attempt > 0) await waitUntilReleased(4000);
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
          health = await waitUntilRunning(timeoutMs, expectedBuild);
          if (health && health.state && health.state !== "helper_down" && health.state !== "unreachable"
            && (!expectedBuild || helperMatches(health, expectedBuild))) {
            lastFailure = null;
            return { ok: true, alreadyRunning: false, health, nodePath, helperPath };
          }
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

    function resolveFetch() {
      if (typeof input.fetch === "function") return input.fetch;
      try {
        if (typeof fetch === "function") return fetch.bind(globalThis);
      }
      catch { /* fall through */ }
      try {
        const window = Zotero.getMainWindow && Zotero.getMainWindow();
        if (window && typeof window.fetch === "function") return window.fetch.bind(window);
      }
      catch { /* packaged helper stays unread until fetch exists */ }
      return null;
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
      const fetchFn = resolveFetch();
      if (typeof fetchFn === "function") {
        for (const url of urls) {
          try {
            const response = await fetchFn(url);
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

    async function readPairing() {
      const pairingPath = PathUtils.join(dataDir, "agent-chat", "helper.json");
      if (!(await exists(pairingPath))) return null;
      try {
        const text = typeof IOUtils.readUTF8 === "function"
          ? await IOUtils.readUTF8(pairingPath)
          : new TextDecoder("utf-8").decode(await IOUtils.read(pairingPath));
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed.port !== "number" || typeof parsed.token !== "string") return null;
        return parsed;
      }
      catch { return null; }
    }

    async function readStdout(proc) {
      if (!proc || !proc.stdout) return "";
      let stdout = "";
      if (typeof proc.stdout.readString === "function") {
        for (;;) {
          const chunk = await proc.stdout.readString();
          if (!chunk) break;
          stdout += chunk;
        }
        return stdout;
      }
      if (typeof proc.stdout.read === "function") {
        for (;;) {
          const chunk = await proc.stdout.read();
          if (!chunk || !chunk.length) break;
          stdout += new TextDecoder("utf-8").decode(chunk);
        }
      }
      return stdout;
    }

    function probeWithNsIProcess(command, args) {
      const file = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
      file.initWithPath(command);
      const process = Components.classes["@mozilla.org/process/util;1"].createInstance(Components.interfaces.nsIProcess);
      process.init(file);
      process.run(true, args, args.length);
      return process.exitValue;
    }

    async function pidAlive(pid) {
      if (!Number.isInteger(pid) || pid <= 0) return false;
      if (Zotero.isWin) {
        try {
          const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
          const proc = await Subprocess.call({
            command: "C:\\Windows\\System32\\tasklist.exe",
            arguments: ["/FI", "PID eq " + pid, "/FO", "CSV", "/NH"],
            stdout: "pipe",
            stderr: "pipe",
          });
          await proc.wait();
          const stdout = await readStdout(proc);
          return pidAliveFromProbe({ platform: "win32", pid, stdout, failed: false });
        }
        catch {
          return pidAliveFromProbe({ failed: true });
        }
      }
      try {
        const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
        const proc = await Subprocess.call({
          command: "/bin/kill",
          arguments: ["-0", String(pid)],
          stderr: "pipe",
        });
        const waited = await proc.wait();
        if (!waited || typeof waited.exitCode !== "number") return pidAliveFromProbe({ failed: true });
        return pidAliveFromProbe({ platform: "posix", exitCode: waited.exitCode, failed: false });
      }
      catch {
        try {
          const exitCode = probeWithNsIProcess("/bin/kill", ["-0", String(pid)]);
          return pidAliveFromProbe({ platform: "posix", exitCode, failed: false });
        }
        catch {
          return pidAliveFromProbe({ failed: true });
        }
      }
    }

    async function killPid(pid) {
      if (!Number.isInteger(pid) || pid <= 0) return;
      if (Zotero.isWin) {
        await runProcess("C:\\Windows\\System32\\taskkill.exe", ["/PID", String(pid), "/T", "/F"], {}, true);
        return;
      }
      await runProcess("/bin/kill", ["-TERM", String(pid)], {}, true);
      const started = Date.now();
      while (Date.now() - started < 1500) {
        if (!(await pidAlive(pid))) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (await pidAlive(pid)) await runProcess("/bin/kill", ["-KILL", String(pid)], {}, true);
    }

    async function helperStillUp() {
      const health = typeof input.health === "function" ? await input.health() : { state: "helper_down" };
      return !!(health && health.state && health.state !== "helper_down" && health.state !== "unreachable");
    }

    async function stopHelper() {
      const pairing = await readPairing();
      const fetchFn = resolveFetch();
      if (pairing && typeof fetchFn === "function") {
        try {
          await fetchFn("http://127.0.0.1:" + pairing.port + "/v1/shutdown", {
            method: "POST",
            headers: {
              authorization: "Bearer " + pairing.token,
              "x-xpolar-helper-token": pairing.token,
            },
          });
        }
        catch { /* older helpers have no shutdown endpoint */ }
      }
      const started = Date.now();
      while (Date.now() - started < 1500) {
        if (!(await helperStillUp())) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (await helperStillUp() && pairing && pairing.pid) await killPid(pairing.pid);
      const releasedAt = Date.now();
      while (Date.now() - releasedAt < 8000) {
        const lockPath = PathUtils.join(dataDir, "agent-chat", "helper.lock");
        let lockHeld = false;
        if (await exists(lockPath)) {
          let pid = null;
          try {
            const text = typeof IOUtils.readUTF8 === "function"
              ? await IOUtils.readUTF8(lockPath)
              : new TextDecoder("utf-8").decode(await IOUtils.read(lockPath));
            const parsed = JSON.parse(text);
            pid = parsed && typeof parsed.pid === "number" ? parsed.pid : null;
          }
          catch { pid = null; }
          lockHeld = !pid || await pidAlive(pid);
        }
        if (!(await helperStillUp()) && !lockHeld) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    async function killHelper() {
      const pairing = await readPairing();
      if (pairing && pairing.pid) await killPid(pairing.pid);
    }

    async function spawnHelper(plan) {
      const env = {
        LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir,
        AGENT_CHAT_NODE_PATH: plan.nodePath,
      };
      if (plan.pluginRoot) env.AGENT_CHAT_PLUGIN_ROOT = plan.pluginRoot;
      if (Zotero.isWin) {
        let vbs = PathUtils.join(dataDir, "agent-chat", "helper", "start-helper.vbs");
        try {
          const vbsUrl = rootFileUrl(rootURI, "helper/start-helper.vbs");
          let vbsText = null;
          const fetchFn = resolveFetch();
          if (typeof fetchFn === "function") {
            const response = await fetchFn(vbsUrl);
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
      stopHelper,
      killHelper,
      nodeVersion,
      health: input.health,
      readLock: async () => {
        const lockPath = PathUtils.join(dataDir, "agent-chat", "helper.lock");
        if (!(await exists(lockPath))) return "";
        if (typeof IOUtils.readUTF8 === "function") return IOUtils.readUTF8(lockPath);
        return new TextDecoder("utf-8").decode(await IOUtils.read(lockPath));
      },
      pidAlive,
      pluginRoot: () => String(envGet("AGENT_CHAT_PLUGIN_ROOT") || envGet("XPOLAR_PLUGIN_ROOT") || "").trim() || null,
    });
  }

  return Object.freeze({
    NODE_DOWNLOAD_URL,
    MIN_NODE,
    START_TIMEOUT_MS,
    HELPER_RELATIVE,
    HELPER_VERSION,
    nodeDownloadUrl,
    parseNodeVersion,
    nodeVersionOk,
    sha256Hex,
    pidAliveFromProbe,
    candidateNodePaths,
    helperInstallPath,
    create,
    createDesktop,
  });
})();
