import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkFeed, newestEntry, sha256Hex } from "../literature-metrics/scripts/update-feed.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(`../literature-metrics/${name}`, import.meta.url), "utf8"));
const manifest = read("manifest.json");
const feed = read("update.json");
const clone = (value) => JSON.parse(JSON.stringify(value));
const published0141 = {
  version: "0.14.1",
  update_link: "https://github.com/Frankkk1912/ai4s-literature-workbench/releases/download/v0.14.1/literature-metrics-0.14.1.xpi",
  update_hash: "sha256:656c36799f4d9f854e0cf2b100835a80d8c3e03fbc80454a237e0a66de5d8b2a",
};
const published0140 = {
  version: "0.14.0",
  update_link: "https://github.com/Frankkk1912/ai4s-literature-workbench/releases/download/v0.14.0/literature-metrics-0.14.0.xpi",
  update_hash: "sha256:be0fd0b6ad5530718be0c335c1e1028c9195841d4a4cb982a697386cf5ad560f",
};
const published0130 = {
  version: "0.13.0",
  update_link: "https://github.com/Frankkk1912/ai4s-literature-workbench/releases/download/v0.13.0/literature-metrics-0.13.0.xpi",
  update_hash: "sha256:bf18c2a561d9fd99aff51a5e61c4d560498f8f7c336f448ce606790167e23434",
};

function entryFor(version) {
  return feed.addons["literature-metrics@frank-ai4s.local"].updates.find((entry) => entry.version === version);
}

test("the committed feed describes the committed add-on", () => {
  assert.deepEqual(checkFeed({ manifest, feed }), []);
  assert.equal(newestEntry(feed).version, manifest.version);
});

test("the committed 0.14.2 feed keeps the packaged release hash", () => {
  assert.equal(newestEntry(feed).version, "0.14.2");
  assert.equal(
    newestEntry(feed).update_link,
    "https://github.com/Frankkk1912/ai4s-literature-workbench/releases/download/v0.14.2/literature-metrics-0.14.2.xpi",
  );
  assert.equal(
    newestEntry(feed).update_hash,
    "sha256:2c7f48c39faaab7864f23edc9dd1d499bada7d58ce6fad143d21cf9eff2e62ce",
  );
});

test("the feed hash is compared with the real bytes", () => {
  const bytes = Buffer.from("not the add-on");
  const [problem] = checkFeed({ manifest, feed, xpiBytes: bytes });
  assert.match(problem, /does not match the built add-on/);
  const own = clone(feed);
  newestEntry(own).update_hash = `sha256:${sha256Hex(bytes)}`;
  assert.deepEqual(checkFeed({ manifest, feed: own, xpiBytes: bytes }), []);
});

test("negative controls: each broken feed is reported", () => {
  const cases = {
    "version behind the add-on": (f) => { newestEntry(f).version = "0.0.1"; },
    "link to another repository": (f) => { newestEntry(f).update_link = "https://github.com/someone/else/releases/download/v1.0.0/literature-metrics-0.1.14.xpi"; },
    "link to another file name": (f) => { newestEntry(f).update_link = newestEntry(f).update_link.replace(".xpi", "-x.xpi"); },
    "missing hash": (f) => { delete newestEntry(f).update_hash; },
    "different Zotero range": (f) => { newestEntry(f).applications.zotero.strict_max_version = "8.*"; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    const broken = clone(feed);
    mutate(broken);
    assert.notDeepEqual(checkFeed({ manifest, feed: broken }), [], name);
  }
  assert.notDeepEqual(checkFeed({ manifest, feed: { addons: {} } }), []);
});

test("a link to a release newer than the one being built is refused", () => {
  assert.match(checkFeed({ manifest, feed, pluginVersion: "0.0.9" }).join(" "), /newer than the release/);
  assert.deepEqual(checkFeed({ manifest, feed, pluginVersion: "0.14.2" }), []);
});

test("the published 0.14.1 feed entry keeps the released XPI hash and link", () => {
  const entry = entryFor("0.14.1");
  assert.ok(entry, "update.json must keep the published 0.14.1 entry");
  assert.equal(entry.version, published0141.version);
  assert.equal(entry.update_link, published0141.update_link);
  assert.equal(entry.update_hash, published0141.update_hash);
});

test("the published 0.14.0 feed entry keeps the released XPI hash and link", () => {
  const entry = entryFor("0.14.0");
  assert.ok(entry, "update.json must keep the published 0.14.0 entry");
  assert.equal(entry.version, published0140.version);
  assert.equal(entry.update_link, published0140.update_link);
  assert.equal(entry.update_hash, published0140.update_hash);
});

test("the published 0.13.0 feed entry keeps the released XPI hash and link", () => {
  const entry = entryFor("0.13.0");
  assert.ok(entry, "update.json must keep the published 0.13.0 entry");
  assert.equal(entry.version, published0130.version);
  assert.equal(entry.update_link, published0130.update_link);
  assert.equal(entry.update_hash, published0130.update_hash);
});

test("the manifest's update_url is the published feed of this repository", () => {
  assert.equal(
    manifest.applications.zotero.update_url,
    "https://raw.githubusercontent.com/Frankkk1912/ai4s-literature-workbench/main/literature-metrics/update.json",
  );
});
