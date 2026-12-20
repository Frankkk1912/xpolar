/*
 * Discover review-project artifacts for one Zotero item and open local files.
 *
 * Reads <dataDir>/reviews/<lib>-<id>/<slug>/ without writing. Opening uses
 * Zotero.File.pathToFile(...).launch() when that API exists, then nsIFile.launch
 * or Zotero.launchURL as a fallback. On macOS, a .docx opens in Microsoft Word
 * when that app is installed, even if another app is the default .docx handler.
 * Refresh is not done here: the pane asks the local helper.
 *
 * "var" so Services.scriptloader.loadSubScript attaches the export to the
 * caller's scope; assigning to globalThis would miss the scope and crash startup.
 */
// eslint-disable-next-line no-unused-vars -- this var IS the module export
var LiteratureReviewArtifacts = (function () {
  "use strict";

  const ITEM_KEY = /^[A-Z0-9]{1,16}$/;
  const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const LIBRARY_DIR = /^(user|group)-(\d+)$/;
  const PREFERRED_DRAFTS = ["draft.md", "manuscript.md", "review.md"];
  const MAX_TEXT_BYTES = 8 * 1024 * 1024;

  function emptyFile() {
    return { exists: false, path: null, name: null, mtimeMs: null, size: null };
  }

  function inside(root, target) {
    if (typeof root !== "string" || typeof target !== "string") return false;
    const sep = root.indexOf("\\") >= 0 && root.indexOf("/") < 0 ? "\\" : "/";
    const prefix = root.endsWith(sep) ? root : root + sep;
    return target === root || target.startsWith(prefix);
  }

  function safeSlug(raw) {
    if (typeof raw !== "string" || !raw) return null;
    if (raw.indexOf("..") >= 0 || raw.indexOf("/") >= 0 || raw.indexOf("\\") >= 0) return null;
    if (raw.length > 100 || !SLUG.test(raw)) return null;
    return raw;
  }

  function parseLibraryDir(name) {
    const match = LIBRARY_DIR.exec(name);
    if (!match) return null;
    const id = Number(match[2]);
    if (!Number.isInteger(id) || id < 0) return null;
    if (match[1] === "group" && id < 1) return null;
    return { type: match[1], id };
  }

  function sortDirs(names) {
    return names.slice().sort((left, right) => {
      const leftId = Number(left.split("-")[1]);
      const rightId = Number(right.split("-")[1]);
      return leftId - rightId || left.localeCompare(right, "en");
    });
  }

  function create(io) {
    if (!io || typeof io.join !== "function" || typeof io.list !== "function"
      || typeof io.readText !== "function" || typeof io.stat !== "function") {
      throw new Error("Review artifacts need a read-only file interface.");
    }

    async function fileInfo(path) {
      try {
        const info = await io.stat(path);
        if (!info || info.type !== "regular") return emptyFile();
        const name = path.split(/[/\\]/).pop();
        return { exists: true, path, name, mtimeMs: info.mtimeMs || 0, size: info.size || 0 };
      }
      catch {
        return emptyFile();
      }
    }

    async function readMaybe(dataDir, target) {
      if (!inside(dataDir, target)) return null;
      try {
        const info = await io.stat(target);
        if (!info || info.type !== "regular" || info.size > MAX_TEXT_BYTES) return null;
        return await io.readText(target);
      }
      catch {
        return null;
      }
    }

    async function collectItemKeys(dataDir, directory) {
      const keys = new Set();
      const projectRaw = await readMaybe(dataDir, io.join(directory, "project.json"));
      if (projectRaw) {
        try {
          const project = JSON.parse(projectRaw);
          const listed = project && project.scope && Array.isArray(project.scope.item_keys) ? project.scope.item_keys : [];
          for (const key of listed) if (typeof key === "string" && ITEM_KEY.test(key)) keys.add(key);
        }
        catch { /* skip */ }
      }
      const evidence = await readMaybe(dataDir, io.join(directory, "evidence.jsonl"));
      if (evidence) {
        for (const line of String(evidence).split("\n")) {
          if (!line.trim()) continue;
          try {
            const row = JSON.parse(line);
            if (row && typeof row.item_key === "string" && ITEM_KEY.test(row.item_key) && !row.deleted_at) keys.add(row.item_key);
          }
          catch { /* skip */ }
        }
      }
      const corpus = await readMaybe(dataDir, io.join(directory, "corpus.json"));
      if (corpus) {
        try {
          const parsed = JSON.parse(corpus);
          for (const entry of (parsed && parsed.entries) || []) {
            if (entry && typeof entry.item_key === "string" && ITEM_KEY.test(entry.item_key)) keys.add(entry.item_key);
          }
        }
        catch { /* skip */ }
      }
      return [...keys].sort();
    }

    async function findDraft(directory) {
      for (const name of PREFERRED_DRAFTS) {
        const found = await fileInfo(io.join(directory, name));
        if (found.exists) return found;
      }
      let names = [];
      try { names = await io.list(directory) || []; }
      catch { names = []; }
      const candidates = [];
      for (const name of names) {
        if (!name.endsWith(".md") || name.endsWith(".audit.md")) continue;
        if (name.indexOf("..") >= 0 || name.indexOf("/") >= 0 || name.indexOf("\\") >= 0) continue;
        const found = await fileInfo(io.join(directory, name));
        if (found.exists) candidates.push(found);
      }
      candidates.sort((left, right) => (right.mtimeMs || 0) - (left.mtimeMs || 0));
      return candidates[0] || emptyFile();
    }

    async function findDocx(directory) {
      const candidates = [];
      for (const dir of [io.join(directory, "exports"), directory]) {
        let names = [];
        try { names = await io.list(dir) || []; }
        catch { names = []; }
        for (const name of names) {
          if (!/\.docx$/i.test(name) || name.indexOf("..") >= 0) continue;
          const path = io.join(dir, name);
          if (!inside(directory, path)) continue;
          const found = await fileInfo(path);
          if (found.exists) candidates.push(found);
        }
      }
      candidates.sort((left, right) => (right.mtimeMs || 0) - (left.mtimeMs || 0));
      return candidates[0] || emptyFile();
    }

    async function findAudit(directory, docx) {
      if (docx && docx.path) {
        const companion = await fileInfo(docx.path + ".audit.md");
        if (companion.exists) return companion;
      }
      let names = [];
      try { names = await io.list(io.join(directory, "exports")) || []; }
      catch { names = []; }
      const candidates = [];
      for (const name of names) {
        if (!name.endsWith(".docx.audit.md")) continue;
        const found = await fileInfo(io.join(directory, "exports", name));
        if (found.exists) candidates.push(found);
      }
      candidates.sort((left, right) => (right.mtimeMs || 0) - (left.mtimeMs || 0));
      return candidates[0] || emptyFile();
    }

    async function libraryDirNames(dataDir, library) {
      const type = library && library.type === "group" ? "group" : "user";
      const names = new Set();
      const ids = library && Array.isArray(library.ids) ? library.ids : [];
      for (const id of ids) {
        if (Number.isInteger(id) && id >= 0 && (type === "user" || id > 0)) names.add(type + "-" + id);
      }
      if (type === "user" && (!library || library.aliases !== false)) {
        if (!names.has("user-0")) names.add("user-0");
        let listed = null;
        try { listed = await io.list(io.join(dataDir, "reviews")); }
        catch { listed = null; }
        for (const name of listed || []) {
          const match = LIBRARY_DIR.exec(name);
          if (match && match[1] === "user") names.add(name);
        }
      }
      return sortDirs([...names]);
    }

    async function inspect(dataDir, libraryDir, slug) {
      const directory = io.join(dataDir, "reviews", libraryDir, slug);
      if (!inside(dataDir, directory)) return null;
      const draft = await findDraft(directory);
      const docx = await findDocx(directory);
      const library = parseLibraryDir(libraryDir);
      return {
        slug,
        libraryDir,
        libraryType: library ? library.type : "user",
        libraryId: library ? library.id : 0,
        directory,
        itemKeys: await collectItemKeys(dataDir, directory),
        draft,
        docx,
        audit: await findAudit(directory, docx),
      };
    }

    async function listForItem({ dataDir, library, itemKey }) {
      if (typeof dataDir !== "string" || !dataDir || !ITEM_KEY.test(itemKey || "")) return [];
      const projects = [];
      for (const libraryDir of await libraryDirNames(dataDir, library || { type: "user", aliases: true })) {
        if (!LIBRARY_DIR.test(libraryDir)) continue;
        let slugs = [];
        try { slugs = await io.list(io.join(dataDir, "reviews", libraryDir)) || []; }
        catch { slugs = []; }
        for (const raw of slugs) {
          const slug = safeSlug(raw);
          if (!slug) continue;
          const project = await inspect(dataDir, libraryDir, slug);
          if (!project) continue;
          if (!project.itemKeys.includes(itemKey)) continue;
          projects.push(project);
        }
      }
      projects.sort((left, right) => left.slug.localeCompare(right.slug, "en") || left.libraryDir.localeCompare(right.libraryDir, "en"));
      return projects;
    }

    async function fingerprint({ dataDir, library, itemKey }) {
      const projects = await listForItem({ dataDir, library, itemKey });
      return projects.map((project) => [
        project.libraryDir,
        project.slug,
        project.draft.mtimeMs || "-",
        project.docx.mtimeMs || "-",
        project.audit.mtimeMs || "-",
      ].join(":")).join("|");
    }

    return Object.freeze({ listForItem, fingerprint, inspect });
  }

  function refuseSymlink(Components, target) {
    try {
      const file = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
      file.initWithPath(target);
      if (file.isSymlink()) {
        const error = new Error("Unsafe review symlink.");
        error.code = "symlink";
        throw error;
      }
    }
    catch (error) {
      if (error && error.code === "symlink") throw error;
    }
  }

  function launchDocxInMicrosoftWord(path, deps) {
    const Zotero = deps && deps.Zotero;
    const Components = deps && deps.Components;
    if (!Zotero || !Zotero.isMac || typeof path !== "string" || !/\.docx$/i.test(path)) return false;
    if (!Components || !Components.classes || !Components.interfaces) return false;
    try {
      const exe = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
      exe.initWithPath("/usr/bin/open");
      if (typeof exe.exists === "function" && !exe.exists()) return false;
      const process = Components.classes["@mozilla.org/process/util;1"].createInstance(Components.interfaces.nsIProcess);
      process.init(exe);
      process.run(true, ["-b", "com.microsoft.Word", path], 3);
      return process.exitValue === 0;
    }
    catch (error) {
      void error;
      return false;
    }
  }

  async function openPath(path, deps) {
    if (launchDocxInMicrosoftWord(path, deps)) return { ok: true, method: "microsoft-word" };
    return launchPath(path, deps);
  }

  async function launchPath(path, deps) {
    if (typeof path !== "string" || !path) return { ok: false, reason: "missing" };
    const Zotero = deps && deps.Zotero;
    try {
      if (Zotero && Zotero.File && typeof Zotero.File.pathToFile === "function") {
        const file = Zotero.File.pathToFile(path);
        if (file && typeof file.launch === "function") {
          await file.launch();
          return { ok: true, method: "zotero-file" };
        }
      }
    }
    catch (error) {
      // Fall through to the nsIFile / launchURL path.
      void error;
    }
    try {
      const Components = deps && deps.Components;
      if (Components && Components.classes && Components.interfaces) {
        const file = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
        file.initWithPath(path);
        if (typeof file.launch === "function") {
          file.launch();
          return { ok: true, method: "nsifile" };
        }
      }
    }
    catch (error) {
      void error;
    }
    try {
      if (Zotero && typeof Zotero.launchURL === "function") {
        const url = path.startsWith("file:") ? path : ("file://" + (path.startsWith("/") ? path : "/" + path.replace(/\\/g, "/")));
        Zotero.launchURL(url);
        return { ok: true, method: "launch-url" };
      }
    }
    catch (error) {
      return { ok: false, reason: "launch-failed", message: error && error.message ? error.message : String(error) };
    }
    return { ok: false, reason: "unavailable" };
  }

  function createDesktop({ Zotero, Services, Components, IOUtils, PathUtils }) {
    const env = (key) => Services.env.get(key);
    const home = Services.dirsvc.get("Home", Components.interfaces.nsIFile).path;
    const join = PathUtils.join.bind(PathUtils);
    if (typeof LiteratureDataDir === "undefined" || !LiteratureDataDir || typeof LiteratureDataDir.resolve !== "function") {
      throw new Error("LiteratureDataDir is not loaded.");
    }
    const dataDir = LiteratureDataDir.resolve({
      env, isWin: !!Zotero.isWin, isMac: !!Zotero.isMac, home, join,
    });

    async function stat(target) {
      refuseSymlink(Components, target);
      if (!(await IOUtils.exists(target))) return null;
      const info = await IOUtils.stat(target);
      const modified = info.lastModified != null ? info.lastModified : info.lastModifiedMs;
      return { type: info.type, size: info.size, mtimeMs: Number(modified || 0) };
    }

    const io = {
      join,
      async list(dir) {
        const info = await stat(dir);
        if (!info) return null;
        if (info.type !== "directory") return null;
        const children = await IOUtils.getChildren(dir);
        return children.map((entry) => PathUtils.filename(entry));
      },
      async readText(target) {
        const info = await stat(target);
        if (!info || info.type !== "regular") return null;
        if (typeof IOUtils.readUTF8 === "function") return IOUtils.readUTF8(target);
        const bytes = await IOUtils.read(target);
        return new TextDecoder("utf-8").decode(bytes);
      },
      stat,
    };
    const reader = create(io);

    function libraryFor(item) {
      const libraryID = item && item.libraryID;
      const library = Zotero.Libraries && typeof Zotero.Libraries.get === "function" ? Zotero.Libraries.get(libraryID) : null;
      const isGroup = !!(library && (
        (typeof library.isGroup === "function" && library.isGroup())
        || library.libraryType === "group"
      ));
      if (!isGroup) return { type: "user", ids: [0], aliases: true };
      let groupID = library && Number.isInteger(library.groupID) ? library.groupID : null;
      if (groupID == null && Zotero.Groups && typeof Zotero.Groups.getByLibraryID === "function") {
        const group = Zotero.Groups.getByLibraryID(libraryID);
        if (group && Number.isInteger(group.id)) groupID = group.id;
      }
      return { type: "group", ids: Number.isInteger(groupID) ? [groupID] : [], aliases: false };
    }

    return Object.freeze({
      dataDir,
      listForItem(item) {
        return reader.listForItem({
          dataDir,
          library: libraryFor(item),
          itemKey: item && typeof item.key === "string" ? item.key : "",
        });
      },
      fingerprint(item) {
        return reader.fingerprint({
          dataDir,
          library: libraryFor(item),
          itemKey: item && typeof item.key === "string" ? item.key : "",
        });
      },
      open(path) {
        return openPath(path, { Zotero, Components });
      },
    });
  }

  return Object.freeze({
    create,
    createDesktop,
    launchPath,
    openPath,
    safeSlug,
    inside,
  });
})();
