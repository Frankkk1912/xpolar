import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const bootstrapSource = source("bootstrap.js");

// Built-in Mozilla/Zotero chrome packages. Registering any of these as a
// locale, content, or skin package overlays the host files and can drop
// chrome://zotero/locale/*.dtd (standalone.dtd, zotero.dtd, …).
const RESERVED_CHROME_PACKAGES = ["zotero", "branding", "global", "toolkit", "mozapps", "communicator", "autocomplete", "alerts"];
const FTL = "literature-metrics.ftl";
const FTL_IDS = [
  "literature-metrics-evidence-header",
  "literature-metrics-evidence-sidenav",
  "literature-metrics-agent-chat-header",
  "literature-metrics-agent-chat-sidenav",
];

function chromeRegistrations(code) {
  const calls = [];
  const pattern = /registerChrome\s*\(\s*[^,]+,\s*(\[[\s\S]*?\])\s*\)/g;
  for (const match of code.matchAll(pattern)) {
    const entries = [];
    const entryPattern = /\[\s*"([^"]+)"\s*,\s*"([^"]+)"(?:\s*,\s*"([^"]+)")?(?:\s*,\s*"([^"]+)")?\s*\]/g;
    for (const entry of match[1].matchAll(entryPattern)) {
      entries.push({
        type: entry[1],
        packageName: entry[2],
        locale: entry[3] || null,
        path: entry[4] || entry[3] || null,
      });
    }
    calls.push(entries);
  }
  return calls;
}

function flattenRegistrations(code) {
  return chromeRegistrations(code).flat();
}

test("bootstrap.js never registers a built-in chrome locale, content, or skin package", () => {
  assert.doesNotMatch(bootstrapSource, /\["locale",\s*"zotero"/);
  assert.doesNotMatch(bootstrapSource, /\["content",\s*"zotero"/);
  assert.doesNotMatch(bootstrapSource, /\["skin",\s*"zotero"/);
  for (const entry of flattenRegistrations(bootstrapSource)) {
    assert.equal(
      RESERVED_CHROME_PACKAGES.includes(entry.packageName),
      false,
      `registerChrome must not use reserved package "${entry.packageName}"`,
    );
    if (entry.type === "locale" || entry.type === "content" || entry.type === "skin") {
      assert.notEqual(entry.packageName, "zotero");
    }
  }
  // Fluent files are auto-registered by Zotero. Chrome locale registration is
  // unnecessary here and previously overwrote chrome://zotero/locale/.
  assert.equal(/\bregisterChrome\s*\(/.test(bootstrapSource), false);
});

test("plugin Fluent files live where Zotero 7/8/10 auto-register them", () => {
  for (const locale of ["en-US", "zh-CN"]) {
    const relative = `locale/${locale}/${FTL}`;
    const absolute = new URL(`../${relative}`, import.meta.url);
    assert.equal(existsSync(absolute), true, relative);
    const text = readFileSync(absolute, "utf8");
    for (const id of FTL_IDS) assert.match(text, new RegExp(`^${id}\\s*=`, "m"), `${relative} ${id}`);
  }
  assert.match(bootstrapSource, /insertFTLIfNeeded\((?:EVIDENCE_FTL|"literature-metrics\.ftl")\)/);
});

function ftlWindow() {
  const inserted = [];
  const links = [];
  const window = {
    MozXULElement: {
      insertFTLIfNeeded(name) {
        inserted.push(name);
        if (!links.some((link) => link.href === name)) {
          links.push({
            href: name,
            remove() {
              const index = links.indexOf(this);
              if (index >= 0) links.splice(index, 1);
            },
          });
        }
      },
    },
    document: {
      querySelector(selector) {
        const match = selector.match(/^\[href="([^"]+)"\]$/);
        if (!match) return null;
        return links.find((link) => link.href === match[1]) || null;
      },
    },
  };
  return { window, inserted, links };
}

function localeHarness() {
  const registrations = [];
  let destructed = 0;
  const errors = [];
  const { window, inserted, links } = ftlWindow();
  const registrar = {
    registerChrome(_manifestURI, entries) {
      registrations.push(entries);
      return {
        destruct() { destructed += 1; },
      };
    },
  };
  const Services = {
    io: { newURI: (spec) => ({ spec }) },
    scriptloader: {
      loadSubScript(uri, target) {
        if (uri.endsWith("literature-metrics.js")) {
          target.LiteratureMetrics = {
            start: async () => {},
            stop: async () => {},
          };
        }
        if (uri.endsWith("evidence-trail.js")) target.LiteratureEvidenceTrail = { createDesktop: () => ({}) };
        if (uri.endsWith("evidence-pane.js")) {
          target.LiteratureEvidencePane = {
            register: () => ({ unregister() {} }),
          };
        }
        if (uri.endsWith("plugin-channel.js")) {
          target.LiteraturePluginChannel = {
            createDesktop: () => ({ start: async () => {}, stop: async () => {} }),
          };
        }
      },
    },
  };
  const scope = {
    Zotero: {
      initializationPromise: Promise.resolve(),
      logError: (message) => errors.push(String(message)),
      debug: () => {},
      getMainWindow: () => window,
      getMainWindows: () => [window],
    },
    Services,
    Components: {
      classes: {
        "@mozilla.org/addons/addon-manager-startup;1": {
          getService: () => registrar,
        },
      },
      interfaces: { amIAddonManagerStartup: {} },
      utils: { importGlobalProperties: () => { throw new Error("bootstrap must not call importGlobalProperties"); } },
    },
    ChromeUtils: {
      importESModule: (uri) => {
        if (uri.endsWith("Timer.sys.mjs")) return { setInterval: () => 17, clearInterval: () => {} };
        if (uri.endsWith("IOUtils.sys.mjs")) return { IOUtils: {} };
        if (uri.endsWith("PathUtils.sys.mjs")) return { PathUtils: {} };
        return { Services };
      },
    },
    IOUtils: {},
    PathUtils: {},
  };
  vm.createContext(scope);
  vm.runInContext(bootstrapSource, scope);
  return {
    scope,
    window,
    inserted,
    links,
    registrations,
    errors,
    destructed: () => destructed,
  };
}

function reservedFromRuntime(registrations) {
  const names = [];
  for (const entries of registrations) {
    for (const entry of entries || []) {
      if (Array.isArray(entry) && entry.length >= 2) names.push(String(entry[1]));
    }
  }
  return names;
}

test("startup never registers zotero or other built-in chrome packages", async () => {
  const harness = localeHarness();
  await harness.scope.startup({ rootURI: "jar:file:///tmp/literature-metrics.xpi!/", id: "literature-metrics@frank-ai4s.local", version: "0.14.0" });
  assert.deepEqual(harness.errors, []);
  for (const name of reservedFromRuntime(harness.registrations)) {
    assert.equal(RESERVED_CHROME_PACKAGES.includes(name), false, `runtime registerChrome used reserved package "${name}"`);
  }
  for (const entries of harness.registrations) {
    for (const entry of entries || []) {
      if (!Array.isArray(entry)) continue;
      assert.notEqual(entry[1], "zotero");
      if (entry[0] === "locale") {
        assert.equal(entry[1], "literature-metrics", "a chrome locale package, if registered, must be the plugin's own name");
        assert.match(String(entry[3] || ""), /locale\/(en-US|zh-CN)\/?$/);
      }
    }
  }
  await harness.scope.shutdown();
});

test("startup and onMainWindowLoad insert literature-metrics.ftl, and shutdown removes it", async () => {
  const harness = localeHarness();
  await harness.scope.startup({ rootURI: "jar:file:///tmp/literature-metrics.xpi!/", id: "literature-metrics@frank-ai4s.local", version: "0.14.0" });
  assert.deepEqual(harness.inserted, [FTL]);
  assert.equal(harness.links.length, 1);
  assert.equal(harness.links[0].href, FTL);

  await harness.scope.onMainWindowLoad({
    window: harness.window,
    rootURI: "jar:file:///tmp/literature-metrics.xpi!/",
    id: "literature-metrics@frank-ai4s.local",
    version: "0.14.0",
  });
  assert.ok(harness.inserted.every((name) => name === FTL));
  assert.equal(harness.links.length, 1, "insertFTLIfNeeded stays idempotent");

  await harness.scope.shutdown();
  assert.equal(harness.links.length, 0, "shutdown removes the plugin Fluent link");
  assert.equal(harness.destructed(), 0, "no chrome handle remains because Fluent does not use registerChrome");
  assert.deepEqual(harness.errors, []);
});
