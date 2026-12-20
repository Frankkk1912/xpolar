import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const native = (value) => JSON.parse(JSON.stringify(value));

function loadPane() {
  const scope = vm.createContext({});
  vm.runInContext(source("src/evidence-pane.js"), scope, { filename: "evidence-pane.js" });
  return scope.LiteratureEvidencePane;
}

function createElement(tag) {
  const node = {
    tag,
    id: "",
    className: "",
    textContent: "",
    title: "",
    style: {},
    children: [],
    attributes: {},
    listeners: {},
    parent: null,
    disabled: false,
    setAttribute(name, value) { this.attributes[name] = String(value); if (name === "id") this.id = String(value); if (name === "disabled") this.disabled = true; },
    appendChild(child) { this.children.push(child); child.parent = this; return child; },
    replaceChildren(...kids) { this.children = []; for (const child of kids) this.appendChild(child); },
    addEventListener(type, listener) { this.listeners[type] = listener; },
    async click() {
      if (this.disabled) return;
      return this.listeners.click?.({ preventDefault() {} });
    },
  };
  return node;
}

function matches(node, selector) {
  if (selector.startsWith(".")) return node.className.split(/\s+/).includes(selector.slice(1));
  if (selector.startsWith("#")) return node.id === selector.slice(1);
  return node.tag === selector;
}

function walkAll(node, selector, found = []) {
  if (matches(node, selector)) found.push(node);
  for (const child of node.children || []) walkAll(child, selector, found);
  return found;
}

function createDocument() {
  const head = createElement("head");
  const doc = {
    head,
    documentElement: createElement("html"),
    createElement,
    getElementById(id) { return walkAll(head, "#" + id)[0] || null; },
  };
  return doc;
}

function text(node, selector) {
  return walkAll(node, selector).map((entry) => entry.textContent);
}

function flatText(node) {
  return (node.textContent || "") + (node.children || []).map(flatText).join("");
}

function model(overrides = {}) {
  return {
    status: "ready",
    unavailableReason: null,
    source: "disk",
    textStatus: "pdf_text",
    supportStatus: "located",
    readingFound: true,
    warnings: [],
    cards: [{
      cardId: "EC-ABCD1234-0001",
      slug: "alpha-review",
      quote: "The measured effect was stable.",
      page: 3,
      pageLabel: "1187",
      pageSource: "exact",
      supportTier: "full_text",
      origin: "disk",
      partial: false,
    }],
    ...overrides,
  };
}

test("body strings follow Zotero's locale and fall back to English", () => {
  const pane = loadPane();
  assert.equal(pane.localeOf({ locale: "zh-CN" }), "zh");
  assert.equal(pane.localeOf({ locale: "zh" }), "zh");
  assert.equal(pane.localeOf({ locale: "en-US" }), "en");
  assert.equal(pane.localeOf(null), "en");
  assert.equal(pane.stringsFor("zh").refresh, "刷新");
  assert.equal(pane.stringsFor("en").exact, "Exact page");
  assert.equal(pane.stringsFor("fr").noEvidence, pane.stringsFor("en").noEvidence);
  assert.match(pane.CSS, /CanvasText/);
  assert.match(pane.CSS, /prefers-color-scheme:\s*dark/);
});

test("renders cards, empty states, and note fallback without treating quotes as HTML", () => {
  const pane = loadPane();
  const doc = createDocument();
  const ready = pane.render(doc, model({
    cards: [model().cards[0], {
      ...model().cards[0],
      cardId: "EC-ABCD1234-0002",
      slug: "beta-review",
      quote: "<script>alert(1)</script>",
      supportTier: "abstract",
      page: null,
      pageLabel: null,
      pageSource: "none",
    }],
  }), "en", {});
  assert.deepEqual(text(ready, ".project"), ["alpha-review", "beta-review"]);
  assert.deepEqual(text(ready, ".tier"), ["Full text", "Abstract only"]);
  assert.match(text(ready, ".verify")[0], /Exact page/);
  assert.match(text(ready, ".verify")[0], /Source located/);
  assert.match(text(ready, ".verify")[1], /No page number/);
  assert.equal(text(ready, ".quote")[1], "<script>alert(1)</script>");
  assert.equal(text(ready, ".page")[0], "p. 3 (1187)");
  assert.equal(text(ready, ".text-status")[0], "Full text");

  const zh = pane.render(doc, model(), "zh", {});
  assert.equal(text(zh, ".tier")[0], "全文");
  assert.match(text(zh, ".verify")[0], /精确/);
  assert.match(text(zh, ".verify")[0], /已定位原文/);
  assert.equal(text(zh, ".page")[0], "第 3 页（1187）");

  const empty = pane.render(doc, model({ status: "empty", cards: [], readingFound: false, textStatus: null, supportStatus: null }), "zh", {});
  assert.equal(text(empty, ".status")[0], "这条文献还没有证据卡。");
  const unavailable = pane.render(doc, model({
    status: "unavailable", unavailableReason: "missing", source: "notes", cards: [{
      cardId: "EC-ABCD1234-0009", slug: "note-review", quote: "From the note.",
      page: null, pageLabel: "8", pageSource: null, supportTier: null, origin: "zotero_note", partial: true,
    }], readingFound: false, textStatus: null, supportStatus: null,
  }), "en", {});
  assert.equal(text(unavailable, ".status")[0], "No evidence directory yet.");
  assert.match(text(unavailable, ".from-note")[0], /From a Zotero note/);
  assert.equal(text(unavailable, ".quote")[0], "From the note.");
  assert.match(text(unavailable, ".verify")[0], /Page not recorded/);
  const abstract = pane.render(doc, model({
    status: "empty", cards: [], textStatus: "abstract_only", supportStatus: "needs_evidence", readingFound: true,
  }), "zh", {});
  assert.equal(text(abstract, ".status")[0], "仅有摘要，还没有证据卡。");
  assert.equal(text(abstract, ".support")[0], "仍缺证据");
});

test("registers an item-pane section, refreshes on file changes and the button, and degrades when the API is missing", async () => {
  const pane = loadPane();
  let section;
  const unregistered = [];
  const logs = [];
  let modelState = model();
  let token = "v1";
  let tick;
  const Zotero = {
    locale: "en-US",
    ItemPaneManager: {
      registerSection(options) { section = options; return "literature-metrics-evidence-trail"; },
      unregisterSection(id) { unregistered.push(id); },
    },
  };
  const registration = pane.register({
    Zotero,
    rootURI: "jar:fake.xpi!/",
    trail: {
      loadItem: async () => modelState,
      fingerprint: async () => token,
    },
    schedule(task, ms) { assert.equal(ms, pane.POLL_MS); tick = task; return 9; },
    cancel(id) { assert.equal(id, 9); tick = null; },
    log: (message) => logs.push(String(message)),
  });
  assert.equal(registration.available, true);
  assert.equal(section.paneID, pane.PANE_ID);
  assert.equal(section.pluginID, pane.PLUGIN_ID);
  assert.equal(section.header.l10nID, pane.HEADER_L10N_ID);
  assert.equal(section.sidenav.l10nID, pane.SIDENAV_L10N_ID);
  assert.equal(section.header.icon, "jar:fake.xpi!/icons/16/evidence.svg");
  assert.equal(section.sidenav.icon, "jar:fake.xpi!/icons/20/evidence.svg");
  assert.equal(section.header.icon.includes("book.svg"), false);

  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", libraryID: 1, isRegularItem: () => true };
  const note = { key: "NOTE1234", isRegularItem: () => false };
  let enabled = null;
  assert.equal(section.onItemChange({ body, doc, item: note, setEnabled: (value) => { enabled = value; } }), false);
  assert.equal(enabled, false);
  assert.equal(section.onItemChange({ body, doc, item, setEnabled: (value) => { enabled = value; } }), true);
  section.onInit({ body, doc, item });
  section.onRender({ body, doc, item });
  assert.match(flatText(body), /Loading evidence/);
  assert.match(flatText(body), /Refresh/);
  await section.onAsyncRender({ body, doc, item });
  assert.equal(text(body, ".quote")[0], "The measured effect was stable.");
  assert.equal(walkAll(body, "style").length > 0, true);
  assert.match(walkAll(body, "style")[0].textContent, /CanvasText/);

  modelState = model({ cards: [{ ...model().cards[0], quote: "Updated from disk." }] });
  token = "v1";
  await tick();
  assert.equal(text(body, ".quote")[0], "The measured effect was stable.");
  token = "v2";
  await tick();
  assert.equal(text(body, ".quote")[0], "Updated from disk.");

  modelState = model({ cards: [{ ...model().cards[0], quote: "Manual refresh." }] });
  await walkAll(body, ".refresh")[0].click();
  assert.equal(text(body, ".quote")[0], "Manual refresh.");

  section.onDestroy({ body });
  assert.equal(tick, null);
  registration.unregister();
  assert.deepEqual(unregistered, [registration.registeredID]);

  const missing = pane.register({ Zotero: {}, log: (message) => logs.push(String(message)) });
  assert.equal(missing.available, false);
  assert.equal(missing.reason, "missing-api");
  const rejected = pane.register({
    Zotero: { ItemPaneManager: { registerSection: () => false } },
    log: (message) => logs.push(String(message)),
  });
  assert.equal(rejected.reason, "register-rejected");
  const thrown = pane.register({
    Zotero: { ItemPaneManager: { registerSection() { throw new Error("zotero 6"); } } },
    log: (message) => logs.push(String(message)),
  });
  assert.equal(thrown.reason, "register-threw");
  assert.match(logs.join("\n"), /not available/);
  assert.match(logs.join("\n"), /rejected/);
  assert.match(logs.join("\n"), /zotero 6/);
  assert.equal(native(modelState.cards.map((card) => card.quote))[0], "Manual refresh.");
});

function ftlMessageValues(sourceText) {
  const values = [];
  for (const line of sourceText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith(".")) continue;
    const match = trimmed.match(/^([A-Za-z0-9_-]+)\s*=\s*(.*)$/);
    if (match && match[2].trim()) values.push(match[1] + " = " + match[2].trim());
  }
  return values;
}

test("item-pane fluent messages are attributes only, so they cannot erase the section body", () => {
  for (const file of ["locale/en-US/literature-metrics.ftl", "locale/zh-CN/literature-metrics.ftl"]) {
    const sourceText = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.deepEqual(ftlMessageValues(sourceText), [], file);
    assert.match(sourceText, /\.label\s*=/);
    assert.match(sourceText, /\.tooltiptext\s*=/);
  }
});

function project(overrides = {}) {
  return {
    slug: "alpha-review",
    libraryDir: "user-0",
    libraryType: "user",
    libraryId: 0,
    draft: { exists: true, path: "/data/reviews/user-0/alpha-review/draft.md" },
    docx: { exists: false, path: null },
    audit: { exists: false, path: null },
    ...overrides,
  };
}

test("renders review project groups for zero, one, and multiple slugs", () => {
  const pane = loadPane();
  const doc = createDocument();
  const none = pane.render(doc, model(), "en", { projects: [] });
  assert.equal(text(none, ".reviews-heading").length, 0);
  assert.equal(walkAll(none, ".review-group").length, 0);

  const one = pane.render(doc, model(), "en", {
    projects: [project()],
    helperOnline: true,
  });
  assert.equal(text(one, ".reviews-heading")[0], "Review drafts");
  assert.deepEqual(text(one, ".review-slug"), ["alpha-review"]);
  assert.equal(walkAll(one, ".open-draft").length, 1);
  assert.equal(walkAll(one, ".open-word")[0].disabled, true);
  assert.equal(walkAll(one, ".open-audit").length, 1);
  assert.equal(walkAll(one, ".open-audit")[0].disabled, true);
  assert.deepEqual(text(one, ".review-status"), [
    "Word has not been exported yet.",
    "The audit table has not been exported yet.",
  ]);

  const many = pane.render(doc, model(), "zh", {
    projects: [
      project(),
      project({
        slug: "beta-review",
        docx: { exists: true, path: "/data/reviews/user-0/beta-review/exports/draft.vancouver.docx" },
        audit: { exists: true, path: "/data/reviews/user-0/beta-review/exports/draft.vancouver.docx.audit.md" },
      }),
    ],
    helperOnline: true,
  });
  assert.equal(text(many, ".reviews-heading")[0], "综述草稿");
  assert.deepEqual(text(many, ".review-slug"), ["alpha-review", "beta-review"]);
  assert.equal(walkAll(many, ".open-audit").length, 2);
  assert.equal(walkAll(many, ".open-audit")[0].disabled, true);
  assert.equal(walkAll(many, ".open-audit")[1].disabled, false);
  assert.equal(walkAll(many, ".open-word")[1].disabled, false);
  assert.deepEqual(text(many, ".review-status"), ["还没有导出 Word。", "还没有导出审计表。"]);
});

test("open actions, refresh state transitions, and helper-offline fallback stay visible", async () => {
  const pane = loadPane();
  let section;
  const opened = [];
  let projects = [project()];
  let helperOnline = true;
  let refreshCalls = 0;
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => projects,
      fingerprint: async () => JSON.stringify(projects),
      open: async (path) => { opened.push(path); return { ok: true }; },
    },
    client: {
      health: async () => ({ state: helperOnline ? "ready" : "helper_down" }),
      refreshReview: async () => {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        projects = [project({
          docx: { exists: true, path: "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx" },
          audit: { exists: true, path: "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx.audit.md" },
        })];
        return { ok: true };
      },
    },
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  assert.equal(text(body, ".review-slug")[0], "alpha-review");
  assert.equal(walkAll(body, ".open-audit")[0].disabled, true);
  await walkAll(body, ".open-audit")[0].click();
  assert.deepEqual(opened, []);
  await walkAll(body, ".open-draft")[0].click();
  assert.deepEqual(opened, ["/data/reviews/user-0/alpha-review/draft.md"]);

  const refreshClick = walkAll(body, ".refresh-word")[0].click();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.match(flatText(body), /Refreshing/);
  assert.equal(walkAll(body, ".refresh-word")[0].disabled, true);
  await refreshClick;
  assert.equal(refreshCalls, 1);
  assert.equal(walkAll(body, ".open-word")[0].disabled, false);
  assert.equal(walkAll(body, ".open-audit")[0].disabled, false);
  assert.match(flatText(body), /re-exported/);

  helperOnline = false;
  await walkAll(body, ".refresh")[0].click();
  assert.match(flatText(body), /local helper running/);
  assert.equal(walkAll(body, ".refresh-word")[0].disabled, true);
  await walkAll(body, ".open-word")[0].click();
  assert.equal(opened.at(-1), "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx");
  registration.unregister();
});

test("a dropped helper fetch shows one offline notice and never leaks NetworkError", async () => {
  const pane = loadPane();
  let section;
  let helperOnline = true;
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => [project({
        docx: { exists: true, path: "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx" },
      })],
      fingerprint: async () => "artifacts",
      open: async () => ({ ok: true }),
    },
    client: {
      health: async () => ({ state: helperOnline ? "ready" : "unreachable" }),
      refreshReview: async () => {
        helperOnline = false;
        throw new TypeError("NetworkError when attempting to fetch resource.");
      },
    },
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  await walkAll(body, ".refresh-word")[0].click();
  const rendered = flatText(body);
  assert.match(rendered, /Refresh needs the local helper running/);
  assert.equal(rendered.includes("NetworkError"), false);
  assert.equal(walkAll(body, ".helper-needed").length, 1);
  assert.equal(walkAll(body, ".review-error").length, 0);
  assert.equal(walkAll(body, ".refresh-word")[0].disabled, true);
  registration.unregister();
});

test("a helper export error that mentions fetch stays visible and does not mark the helper offline", async () => {
  const pane = loadPane();
  let section;
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => [project({
        docx: { exists: true, path: "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx" },
      })],
      fingerprint: async () => "artifacts",
      open: async () => ({ ok: true }),
    },
    client: {
      health: async () => ({ state: "ready" }),
      refreshReview: async () => {
        const error = new Error("fetch failed");
        error.code = "refresh_failed";
        throw error;
      },
    },
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  await walkAll(body, ".refresh-word")[0].click();
  const rendered = flatText(body);
  assert.match(rendered, /fetch failed/);
  assert.equal(rendered.includes("Refresh needs the local helper running"), false);
  assert.equal(walkAll(body, ".helper-needed").length, 0);
  assert.equal(walkAll(body, ".review-error").length, 1);
  assert.equal(walkAll(body, ".refresh-word")[0].disabled, false);
  registration.unregister();
});

test("a dropped refresh paint is retried so Refreshing does not stay stuck", async () => {
  const pane = loadPane();
  let section;
  let poll = null;
  let fingerprintCalls = 0;
  let holdFingerprintCall = 0;
  let releaseFingerprint = null;
  let releaseRefresh = null;
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => [project({
        docx: { exists: true, path: "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx" },
      })],
      fingerprint: async () => {
        fingerprintCalls += 1;
        if (holdFingerprintCall && fingerprintCalls === holdFingerprintCall) {
          await new Promise((resolve) => { releaseFingerprint = resolve; });
        }
        return "artifacts-" + fingerprintCalls;
      },
      open: async () => ({ ok: true }),
    },
    client: {
      health: async () => ({ state: "ready" }),
      refreshReview: async () => {
        await new Promise((resolve) => { releaseRefresh = resolve; });
        return { ok: true };
      },
    },
    schedule(fn) { poll = fn; return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });

  const refreshClick = walkAll(body, ".refresh-word")[0].click();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.match(flatText(body), /Refreshing/);

  holdFingerprintCall = fingerprintCalls + 2;
  const pollRun = poll();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.match(flatText(body), /Refreshing/);
  releaseRefresh();
  await new Promise((resolve) => setTimeout(resolve, 10));
  holdFingerprintCall = 0;
  if (releaseFingerprint) releaseFingerprint();
  await pollRun;
  await refreshClick;

  const rendered = flatText(body);
  assert.equal(rendered.includes("Refreshing"), false);
  assert.match(rendered, /re-exported/);
  assert.equal(walkAll(body, ".refresh-word")[0].disabled, false);
  registration.unregister();
});

test("a XUL document with no head still shows Refresh and the empty state as HTML", async () => {
  const pane = loadPane();
  const xhtml = "http://www.w3.org/1999/xhtml";
  const made = [];
  function node(namespaceURI, tag) {
    const element = {
      namespaceURI, tag, className: "", textContent: "", title: "", children: [], attributes: {}, listeners: {},
      setAttribute(name, value) { this.attributes[name] = String(value); },
      appendChild(child) { this.children.push(child); child.parent = this; return child; },
      replaceChildren(...kids) {
        this.children = [];
        for (const child of kids) this.appendChild(child);
      },
      addEventListener(type, listener) { this.listeners[type] = listener; },
    };
    made.push(element);
    return element;
  }
  const doc = {
    documentElement: node("http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul", "window"),
    createElement(tag) { throw new Error("XUL createElement(" + tag + ") is invisible in the item pane"); },
    createElementNS(namespace, tag) {
      assert.equal(namespace, xhtml);
      return node(namespace, tag);
    },
    getElementById() { return null; },
  };
  const body = node(xhtml, "div");
  const logs = [];
  let section;
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => { throw new Error("disk exploded"); }, fingerprint: async () => "x" },
    schedule() { return 1; },
    cancel() {},
    log: (message) => logs.push(String(message)),
  });
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onRender({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  const root = body.children[0];
  assert.equal(root.namespaceURI, xhtml);
  assert.equal(root.tag, "div");
  assert.equal(root.children.some((child) => child.tag === "style" && child.namespaceURI === xhtml), true);
  assert.match(flatText(root), /Refresh/);
  assert.match(flatText(root), /could not be read/);
  assert.match(logs.join("\n"), /disk exploded/);
  assert.equal(made.every((entry) => entry.namespaceURI === xhtml || entry.tag === "window"), true);
  registration.unregister();
});

test("Send to Literature copies the selected item context", async () => {
  const pane = loadPane();
  let section;
  const copied = [];
  const published = [];
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => [project()],
      fingerprint: async () => "artifacts",
      open: async () => ({ ok: true }),
    },
    handoff: {
      async publish(input) {
        published.push(input.item.key);
        return { item_key: input.item.key, title: "Stable effect trial" };
      },
      formatText(payload) { return "item_key: " + payload.item_key; },
    },
    copyText: async (text) => { copied.push(text); },
    client: { health: async () => ({ state: "ready" }) },
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  assert.equal(walkAll(body, ".send-literature").length, 1);
  await walkAll(body, ".send-literature")[0].click();
  assert.deepEqual(published, ["ABCD1234"]);
  assert.deepEqual(copied, ["item_key: ABCD1234"]);
  assert.match(flatText(body), /Copied Literature handoff/);
  registration.unregister();
});

test("a newer draft automatically refreshes Word when the helper is online", async () => {
  const pane = loadPane();
  let section;
  let refreshCalls = 0;
  let projects = [project({
    draft: { exists: true, path: "/data/reviews/user-0/alpha-review/draft.md", mtimeMs: 20 },
    docx: { exists: true, path: "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx", mtimeMs: 10 },
    audit: { exists: true, path: "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx.audit.md", mtimeMs: 10 },
  })];
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => projects,
      fingerprint: async () => JSON.stringify(projects),
      open: async () => ({ ok: true }),
    },
    client: {
      health: async () => ({ state: "ready" }),
      refreshReview: async () => {
        refreshCalls += 1;
        projects = [project({
          draft: { exists: true, path: "/data/reviews/user-0/alpha-review/draft.md", mtimeMs: 20 },
          docx: { exists: true, path: "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx", mtimeMs: 30 },
          audit: { exists: true, path: "/data/reviews/user-0/alpha-review/exports/draft.vancouver.docx.audit.md", mtimeMs: 30 },
        })];
        return { ok: true };
      },
    },
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  assert.equal(refreshCalls, 1);
  assert.equal(walkAll(body, ".open-word")[0].disabled, false);
  assert.match(flatText(body), /re-exported/);
  registration.unregister();
});

function staleProject(slug, draftMtime = 20, docxMtime = 10) {
  return project({
    slug,
    draft: { exists: true, path: `/data/reviews/user-0/${slug}/draft.md`, mtimeMs: draftMtime },
    docx: { exists: true, path: `/data/reviews/user-0/${slug}/exports/draft.vancouver.docx`, mtimeMs: docxMtime },
    audit: { exists: true, path: `/data/reviews/user-0/${slug}/exports/draft.vancouver.docx.audit.md`, mtimeMs: docxMtime },
  });
}

test("a failed automatic refresh clears the banner and retries on the next paint", async () => {
  const pane = loadPane();
  let section;
  let refreshCalls = 0;
  let projects = [staleProject("alpha-review")];
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => projects,
      fingerprint: async () => JSON.stringify(projects),
      open: async () => ({ ok: true }),
    },
    client: {
      health: async () => ({ state: "ready" }),
      refreshReview: async () => {
        refreshCalls += 1;
        if (refreshCalls === 1) throw new Error("export failed");
        projects = [staleProject("alpha-review", 20, 30)];
        return { ok: true };
      },
    },
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  assert.equal(refreshCalls, 1);
  assert.match(flatText(body), /export failed/);
  assert.equal(flatText(body).includes("Refreshing the export"), false);
  await walkAll(body, ".refresh")[0].click();
  assert.equal(refreshCalls, 2);
  assert.match(flatText(body), /re-exported/);
  assert.equal(flatText(body).includes("export failed"), false);
  registration.unregister();
});

test("a failed automatic refresh still updates later stale projects", async () => {
  const pane = loadPane();
  let section;
  const refreshed = [];
  let projects = [staleProject("alpha-review"), staleProject("beta-review")];
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => projects,
      fingerprint: async () => JSON.stringify(projects),
      open: async () => ({ ok: true }),
    },
    client: {
      health: async () => ({ state: "ready" }),
      refreshReview: async ({ slug }) => {
        refreshed.push(slug);
        if (slug === "alpha-review") throw new Error("alpha export failed");
        projects = [staleProject("alpha-review"), staleProject("beta-review", 20, 30)];
        return { ok: true };
      },
    },
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  assert.deepEqual(refreshed, ["alpha-review", "beta-review"]);
  assert.match(flatText(body), /alpha export failed/);
  registration.unregister();
});

test("Send to Literature refuses to publish when evidence or reviews failed to load", async () => {
  const pane = loadPane();
  let section;
  const published = [];
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => { throw new Error("disk exploded"); }, fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => [project()],
      fingerprint: async () => "artifacts",
      open: async () => ({ ok: true }),
    },
    handoff: {
      async publish() { published.push("published"); return { item_key: "ABCD1234" }; },
      formatText() { return "item_key: ABCD1234"; },
    },
    copyText: async () => {},
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  await walkAll(body, ".send-literature")[0].click();
  assert.deepEqual(published, []);
  assert.match(flatText(body), /could not be read/);
  registration.unregister();
});

test("the handoff notice is cleared when the selected item changes", async () => {
  const pane = loadPane();
  let section;
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => [project()],
      fingerprint: async () => "artifacts",
      open: async () => ({ ok: true }),
    },
    handoff: {
      async publish(input) { return { item_key: input.item.key }; },
      formatText(payload) { return "item_key: " + payload.item_key; },
    },
    copyText: async () => {},
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const first = { key: "ABCD1234", isRegularItem: () => true };
  const second = { key: "EFGH5678", isRegularItem: () => true };
  section.onInit({ body, doc, item: first });
  await section.onAsyncRender({ body, doc, item: first });
  await walkAll(body, ".send-literature")[0].click();
  assert.match(flatText(body), /Copied Literature handoff/);
  section.onItemChange({ body, doc, item: second, setEnabled() {} });
  await section.onAsyncRender({ body, doc, item: second });
  assert.equal(flatText(body).includes("Copied Literature handoff"), false);
  registration.unregister();
});

test("Send to Literature copies the item when the evidence directory is missing", async () => {
  const pane = loadPane();
  let section;
  const published = [];
  const missing = model({
    status: "unavailable",
    unavailableReason: "missing",
    source: "notes",
    cards: [{
      cardId: "EC-ABCD1234-0009",
      slug: "note-review",
      quote: "From the note.",
      page: null,
      pageLabel: "8",
      pageSource: null,
      supportTier: null,
      origin: "zotero_note",
      partial: true,
    }],
    readingFound: false,
    textStatus: null,
    supportStatus: null,
  });
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => missing, fingerprint: async () => "missing" },
    artifacts: {
      listForItem: async () => [],
      fingerprint: async () => "",
      open: async () => ({ ok: true }),
    },
    handoff: {
      async publish(input) {
        published.push(input);
        return { item_key: input.item.key };
      },
      formatText(payload) { return "item_key: " + payload.item_key; },
    },
    copyText: async () => {},
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  assert.match(flatText(body), /No evidence directory yet/);
  assert.match(flatText(body), /From the note/);
  await walkAll(body, ".send-literature")[0].click();
  assert.equal(published.length, 1);
  assert.equal(published[0].item.key, "ABCD1234");
  assert.equal(published[0].model.unavailableReason, "missing");
  assert.equal(published[0].model.cards[0].quote, "From the note.");
  assert.match(flatText(body), /Copied Literature handoff/);
  registration.unregister();
});

test("Send to Literature still refuses an unreadable evidence directory", async () => {
  const pane = loadPane();
  let section;
  const published = [];
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: {
      loadItem: async () => model({ status: "unavailable", unavailableReason: "unreadable", cards: [] }),
      fingerprint: async () => "unreadable",
    },
    artifacts: {
      listForItem: async () => [project()],
      fingerprint: async () => "artifacts",
      open: async () => ({ ok: true }),
    },
    handoff: {
      async publish() { published.push("published"); return { item_key: "ABCD1234" }; },
      formatText() { return "item_key: ABCD1234"; },
    },
    copyText: async () => {},
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  await walkAll(body, ".send-literature")[0].click();
  assert.deepEqual(published, []);
  assert.match(flatText(body), /could not be read/);
  registration.unregister();
});

test("an in-flight handoff keeps the original item and does not notice the newly selected item", async () => {
  const pane = loadPane();
  let section;
  const published = [];
  let releasePublish = null;
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: {
      loadItem: async (item) => model({
        cards: [{ ...model().cards[0], cardId: "EC-" + item.key + "-0001", quote: item.key }],
      }),
      fingerprint: async () => "cards",
    },
    artifacts: {
      listForItem: async (item) => [project({ slug: item.key === "ABCD1234" ? "alpha-review" : "beta-review" })],
      fingerprint: async () => "artifacts",
      open: async () => ({ ok: true }),
    },
    handoff: {
      async publish(input) {
        published.push({
          key: input.item.key,
          quote: input.model.cards[0].quote,
          slug: input.projects[0].slug,
        });
        await new Promise((resolve) => { releasePublish = resolve; });
        return { item_key: input.item.key };
      },
      formatText(payload) { return "item_key: " + payload.item_key; },
    },
    copyText: async () => {},
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const first = { key: "ABCD1234", isRegularItem: () => true };
  const second = { key: "EFGH5678", isRegularItem: () => true };
  section.onInit({ body, doc, item: first });
  await section.onAsyncRender({ body, doc, item: first });
  const handoffClick = walkAll(body, ".send-literature")[0].click();
  for (let i = 0; i < 40 && !published.length; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(published.length, 1);
  section.onItemChange({ body, doc, item: second, setEnabled() {} });
  await section.onAsyncRender({ body, doc, item: second });
  releasePublish();
  await handoffClick;
  assert.deepEqual(published, [{ key: "ABCD1234", quote: "ABCD1234", slug: "alpha-review" }]);
  assert.equal(flatText(body).includes("Copied Literature handoff"), false);
  assert.match(flatText(body), /EFGH5678/);
  registration.unregister();
});

test("Refresh Word on another review group waits until the current refresh finishes", async () => {
  const pane = loadPane();
  let section;
  const refreshed = [];
  let releaseRefresh = null;
  const projects = [
    project({ slug: "alpha-review", draft: { exists: true, path: "/data/reviews/user-0/alpha-review/draft.md" } }),
    project({
      slug: "beta-review",
      draft: { exists: true, path: "/data/reviews/user-0/beta-review/draft.md" },
    }),
  ];
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: { loadItem: async () => model(), fingerprint: async () => "cards" },
    artifacts: {
      listForItem: async () => projects,
      fingerprint: async () => "artifacts",
      open: async () => ({ ok: true }),
    },
    client: {
      health: async () => ({ state: "ready" }),
      refreshReview: async ({ slug }) => {
        refreshed.push(slug);
        if (slug === "alpha-review") await new Promise((resolve) => { releaseRefresh = resolve; });
        return { ok: true };
      },
    },
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  await section.onAsyncRender({ body, doc, item });
  const firstClick = walkAll(body, ".refresh-word")[0].click();
  for (let i = 0; i < 40 && !flatText(body).includes("Refreshing"); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.match(flatText(body), /Refreshing/);
  const buttons = walkAll(body, ".refresh-word");
  assert.equal(buttons.length, 2);
  assert.equal(buttons[0].disabled, true);
  assert.equal(buttons[1].disabled, true);
  await buttons[1].click();
  assert.deepEqual(refreshed, ["alpha-review"]);
  releaseRefresh();
  await firstClick;
  assert.equal(walkAll(body, ".refresh-word")[1].disabled, false);
  await walkAll(body, ".refresh-word")[1].click();
  assert.deepEqual(refreshed, ["alpha-review", "beta-review"]);
  registration.unregister();
});

test("a Refresh Word click during the post-render fingerprint read is queued", async () => {
  const pane = loadPane();
  let section;
  let refreshCalls = 0;
  let holdFingerprint = true;
  let releaseFingerprint = null;
  const registration = pane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    rootURI: "jar:fake.xpi!/",
    trail: {
      loadItem: async () => model(),
      fingerprint: async () => {
        if (holdFingerprint) await new Promise((resolve) => { releaseFingerprint = resolve; });
        return "cards";
      },
    },
    artifacts: {
      listForItem: async () => [project()],
      fingerprint: async () => "artifacts",
      open: async () => ({ ok: true }),
    },
    client: {
      health: async () => ({ state: "ready" }),
      refreshReview: async () => {
        refreshCalls += 1;
        return { ok: true };
      },
    },
    schedule() { return 1; },
    cancel() {},
    log() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true };
  section.onInit({ body, doc, item });
  const renderDone = section.onAsyncRender({ body, doc, item });
  for (let i = 0; i < 40 && !walkAll(body, ".refresh-word").length; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(walkAll(body, ".refresh-word").length, 1);
  assert.equal(walkAll(body, ".refresh-word")[0].disabled, false);
  await walkAll(body, ".refresh-word")[0].click();
  assert.equal(refreshCalls, 0);
  holdFingerprint = false;
  if (releaseFingerprint) releaseFingerprint();
  await renderDone;
  for (let i = 0; i < 40 && refreshCalls === 0; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(refreshCalls, 1);
  assert.match(flatText(body), /re-exported/);
  registration.unregister();
});
