import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

function load() {
  const scope = vm.createContext({});
  vm.runInContext(source("src/literature-handoff.js"), scope, { filename: "literature-handoff.js" });
  return scope.LiteratureHandoff;
}

function item(overrides = {}) {
  const fields = {
    title: "Stable effect trial",
    DOI: "10.1000/example",
    extra: "PMID: 12345678",
    date: "2021-04-02",
    publicationTitle: "Fixture Journal",
    ...overrides.fields,
  };
  return {
    key: "ABCD1234",
    getField(name) { return fields[name] || ""; },
    getCreators() { return [{ lastName: "Garcia", firstName: "Julia" }]; },
    ...overrides,
  };
}

test("handoff snapshot carries item key, citation identifiers, evidence, and review status", () => {
  const handoff = load();
  const payload = handoff.snapshot({
    item: item(),
    model: {
      cards: [{
        cardId: "EC-ABCD1234-0001",
        quote: "The measured effect was stable.",
        page: 3,
        pageLabel: "1187",
        supportTier: "full_text",
        slug: "alpha-review",
      }],
    },
    projects: [{
      slug: "alpha-review",
      libraryDir: "user-0",
      draft: { exists: true },
      docx: { exists: true },
      audit: { exists: false },
    }],
  });
  assert.equal(payload.item_key, "ABCD1234");
  assert.equal(payload.doi, "10.1000/example");
  assert.equal(payload.pmid, "12345678");
  assert.match(payload.citation, /Garcia, Julia/);
  assert.match(payload.citation, /Stable effect trial/);
  assert.equal(payload.evidence[0].card_id, "EC-ABCD1234-0001");
  assert.equal(payload.reviews[0].slug, "alpha-review");
  const text = handoff.formatText(payload);
  assert.match(text, /item_key: ABCD1234/);
  assert.match(text, /doi: 10\.1000\/example/);
  assert.match(text, /pmid: 12345678/);
  assert.match(text, /Literature bot/);
});

test("publish writes latest, per-item, and plugin-jobs snapshots under the workbench data directory", async () => {
  const written = new Map();
  const scope = vm.createContext({
    LiteratureDataDir: {
      resolve() { return "/data/literature-zotero-mcp"; },
    },
  });
  vm.runInContext(source("src/literature-handoff.js"), scope, { filename: "literature-handoff.js" });
  const desktop = scope.LiteratureHandoff.createDesktop({
    Zotero: { isWin: false, isMac: false },
    Services: {
      env: { get() { return ""; } },
      dirsvc: { get() { return { path: "/home/tester" }; } },
    },
    Components: { interfaces: { nsIFile: {} } },
    PathUtils: {
      join: (...parts) => parts.join("/").replace(/\/+/g, "/"),
      parent: (path) => path.replace(/\/[^/]+$/, ""),
    },
    IOUtils: {
      async makeDirectory() {},
      async writeUTF8(path, body) { written.set(path, body); },
    },
  });
  const payload = await desktop.publish({
    item: item(),
    model: { cards: [] },
    projects: [],
  });
  assert.equal(payload.item_key, "ABCD1234");
  for (const path of [
    "/data/literature-zotero-mcp/literature-handoff/ABCD1234.json",
    "/data/literature-zotero-mcp/literature-handoff/latest.json",
    "/data/literature-zotero-mcp/plugin-jobs/literature-handoff.json",
  ]) {
    const body = JSON.parse(written.get(path));
    assert.equal(body.kind, "literature-handoff");
    assert.equal(body.item_key, "ABCD1234");
    assert.equal(body.doi, "10.1000/example");
  }
});
