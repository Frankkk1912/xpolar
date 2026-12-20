import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import test from "node:test";
import vm from "node:vm";

const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const native = (value) => JSON.parse(JSON.stringify(value));

function load() {
  const scope = vm.createContext({});
  vm.runInContext(source("src/review-artifacts.js"), scope, { filename: "review-artifacts.js" });
  return scope.LiteratureReviewArtifacts;
}

function memory(entries) {
  const files = new Map(Object.entries(entries));
  function info(path) {
    if (files.has(path)) return files.get(path);
    const prefix = path.endsWith("/") ? path : path + "/";
    for (const key of files.keys()) {
      if (key.startsWith(prefix)) return { type: "directory", size: 0, mtimeMs: 1 };
    }
    return null;
  }
  return {
    join: (...parts) => posix.join(...parts),
    async stat(path) {
      const found = info(path);
      if (!found) return null;
      return { type: found.type || "regular", size: found.size ?? String(found.text || "").length, mtimeMs: found.mtimeMs ?? 1 };
    },
    async list(path) {
      const found = info(path);
      if (!found) return null;
      const prefix = path.endsWith("/") ? path : path + "/";
      const names = new Set();
      for (const key of files.keys()) {
        if (!key.startsWith(prefix)) continue;
        names.add(key.slice(prefix.length).split("/")[0]);
      }
      return [...names];
    },
    async readText(path) {
      const found = files.get(path);
      return found ? found.text : null;
    },
  };
}

function projectFiles(slug, itemKey, extras = {}) {
  const root = `/data/reviews/user-0/${slug}`;
  const files = {
    [`${root}/project.json`]: { text: JSON.stringify({ scope: { item_keys: [itemKey] } }) },
    [`${root}/evidence.jsonl`]: { text: JSON.stringify({ item_key: itemKey, card_id: `EC-${itemKey}-0001` }) + "\n" },
  };
  if (extras.draft) files[`${root}/draft.md`] = { text: extras.draft, mtimeMs: 10 };
  if (extras.docx) {
    files[`${root}/exports/draft.vancouver.docx`] = { text: "PK", mtimeMs: extras.docxMtime || 20 };
    files[`${root}/exports/draft.vancouver.docx.audit.md`] = { text: "| audit |", mtimeMs: 21 };
  }
  return files;
}

test("discovers and groups every review project that contains the item", async () => {
  const artifacts = load();
  const reader = artifacts.create(memory({
    ...projectFiles("alpha-review", "ABCD1234", { draft: "# Alpha\n" }),
    ...projectFiles("beta-review", "ABCD1234", { draft: "# Beta\n", docx: true }),
    ...projectFiles("gamma-review", "ZZZZ9999", { draft: "# Gamma\n" }),
    "/data/reviews/user-0/Not Valid/evidence.jsonl": { text: "{}\n" },
    "/data/reviews/user-0/../escape/draft.md": { text: "nope" },
  }));
  const listed = native(await reader.listForItem({
    dataDir: "/data",
    library: { type: "user", ids: [0], aliases: true },
    itemKey: "ABCD1234",
  }));
  assert.deepEqual(listed.map((project) => project.slug), ["alpha-review", "beta-review"]);
  assert.equal(listed[0].draft.exists, true);
  assert.equal(listed[0].docx.exists, false);
  assert.equal(listed[1].docx.exists, true);
  assert.equal(listed[1].audit.exists, true);
  const none = native(await reader.listForItem({
    dataDir: "/data",
    library: { type: "user", ids: [0], aliases: true },
    itemKey: "NOITEM01",
  }));
  assert.deepEqual(none, []);
});

test("rejects unsafe slugs and keeps discovered paths inside the data directory", () => {
  const artifacts = load();
  assert.equal(artifacts.safeSlug("../escape"), null);
  assert.equal(artifacts.safeSlug(".."), null);
  assert.equal(artifacts.safeSlug("/tmp/abs"), null);
  assert.equal(artifacts.safeSlug("has/slash"), null);
  assert.equal(artifacts.safeSlug("BadSlug"), null);
  assert.equal(artifacts.safeSlug("alpha-review"), "alpha-review");
  assert.equal(artifacts.inside("/data", "/data/reviews/user-0/alpha-review/draft.md"), true);
  assert.equal(artifacts.inside("/data", "/etc/passwd"), false);
});

test("opens a local file through Zotero.File.pathToFile and falls back when launch fails", async () => {
  const artifacts = load();
  const launched = [];
  const ok = await artifacts.launchPath("/data/reviews/user-0/alpha-review/draft.md", {
    Zotero: {
      File: {
        pathToFile(path) {
          return { launch() { launched.push(path); } };
        },
      },
    },
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(launched, ["/data/reviews/user-0/alpha-review/draft.md"]);

  const fallback = [];
  const second = await artifacts.launchPath("/tmp/draft.md", {
    Zotero: {
      File: { pathToFile() { throw new Error("nope"); } },
      launchURL(url) { fallback.push(url); },
    },
  });
  assert.equal(second.ok, true);
  assert.equal(second.method, "launch-url");
  assert.match(fallback[0], /^file:/);
});

test("on macOS, Open Word asks Microsoft Word to open a docx and leaves other files on the default launcher", async () => {
  const artifacts = load();
  const wordCalls = [];
  const launched = [];
  const components = {
    classes: {
      "@mozilla.org/file/local;1": {
        createInstance() {
          return { initWithPath() {}, exists() { return true; } };
        },
      },
      "@mozilla.org/process/util;1": {
        createInstance() {
          return {
            exitValue: 0,
            init() {},
            run(_blocking, args) { wordCalls.push(args); },
          };
        },
      },
    },
    interfaces: { nsIFile: {}, nsIProcess: {} },
  };
  const zotero = {
    isMac: true,
    File: {
      pathToFile(path) {
        return { launch() { launched.push(path); } };
      },
    },
  };
  const docx = await artifacts.openPath("/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx", {
    Zotero: zotero,
    Components: components,
  });
  assert.equal(docx.ok, true);
  assert.equal(docx.method, "microsoft-word");
  assert.deepEqual(native(wordCalls), [["-b", "com.microsoft.Word", "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx"]]);
  assert.deepEqual(launched, []);

  const draft = await artifacts.openPath("/data/reviews/user-0/alpha-review/draft.md", {
    Zotero: zotero,
    Components: components,
  });
  assert.equal(draft.method, "zotero-file");
  assert.deepEqual(launched, ["/data/reviews/user-0/alpha-review/draft.md"]);
  assert.equal(wordCalls.length, 1);
});

test("when Microsoft Word is unavailable, a docx falls back to the default launcher", async () => {
  const artifacts = load();
  const launched = [];
  const result = await artifacts.openPath("/tmp/draft.vancouver.docx", {
    Zotero: {
      isMac: true,
      File: {
        pathToFile(path) {
          return { launch() { launched.push(path); } };
        },
      },
    },
    Components: {
      classes: {
        "@mozilla.org/file/local;1": {
          createInstance() {
            return { initWithPath() {}, exists() { return true; } };
          },
        },
        "@mozilla.org/process/util;1": {
          createInstance() {
            return {
              exitValue: 1,
              init() {},
              run() {},
            };
          },
        },
      },
      interfaces: { nsIFile: {}, nsIProcess: {} },
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.method, "zotero-file");
  assert.deepEqual(launched, ["/tmp/draft.vancouver.docx"]);
});
