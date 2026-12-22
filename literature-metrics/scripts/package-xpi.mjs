import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve, relative } from "node:path";
import { unzipSync, zipSync } from "fflate";
import { checkFeed, newestEntry, sha256Hex } from "./update-feed.mjs";

const root = resolve(import.meta.dirname, "..");
const dist = resolve(root, "dist");
const manifest = JSON.parse(readFileSync(resolve(root, "manifest.json"), "utf8"));
const output = resolve(dist, `literature-metrics-${manifest.version}.xpi`);
// update.json carries the hash of this very archive, so it cannot be inside it.
const excluded = new Set(["dist", "node_modules", ".git", ".gitignore", "update.json"]);
// fflate writes the DOS timestamp from local-time fields and rejects years before 1980,
// so a UTC midnight date fails west of UTC. Local midnight is valid in every timezone and
// gives the same stored timestamp everywhere.
const stableMtime = new Date(1980, 0, 1, 0, 0, 0);

function collectFiles(directory, files = {}) {
  for (const entry of readdirSync(directory).sort()) {
    if (directory === root && excluded.has(entry)) continue;
    const absolute = resolve(directory, entry);
    const info = lstatSync(absolute);
    if (info.isSymbolicLink()) {
      throw new Error(`Refusing to package symbolic link: ${absolute}`);
    }
    if (info.isDirectory()) {
      collectFiles(absolute, files);
      continue;
    }
    if (!info.isFile()) continue;
    const archivePath = relative(root, absolute).replaceAll("\\", "/");
    files[archivePath] = [new Uint8Array(readFileSync(absolute)), { mtime: stableMtime }];
  }
  return files;
}

const check = await import("./check.mjs");
void check;
mkdirSync(dist, { recursive: true });
// A leftover add-on from an earlier version must not be mistaken for this build.
for (const name of readdirSync(dist)) {
  if (/^literature-metrics-.+\.xpi$/.test(name)) rmSync(resolve(dist, name), { force: true });
}

const files = collectFiles(root);
const helperBundle = resolve(root, "..", "agent-chat", "bundle", "index.mjs");
const helperVbs = resolve(root, "..", "agent-chat", "start-helper.vbs");
if (!existsSync(helperBundle)) {
  throw new Error("Missing agent-chat/bundle/index.mjs. Run npm run bundle in agent-chat/ first.");
}
files["helper/index.mjs"] = [new Uint8Array(readFileSync(helperBundle)), { mtime: stableMtime }];
if (existsSync(helperVbs)) {
  files["helper/start-helper.vbs"] = [new Uint8Array(readFileSync(helperVbs)), { mtime: stableMtime }];
}

const archive = zipSync(files, { level: 9 });
writeFileSync(output, archive);

const packaged = unzipSync(new Uint8Array(readFileSync(output)));
for (const required of ["manifest.json", "bootstrap.js", "src/literature-metrics.js", "src/agent-chat-launcher.js", "helper/index.mjs"]) {
  if (!Object.prototype.hasOwnProperty.call(packaged, required)) {
    throw new Error(`Generated XPI is missing required entry: ${required}`);
  }
}
if (!existsSync(output) || readFileSync(output).byteLength === 0) {
  throw new Error("Generated XPI is empty.");
}

// The committed feed describes the published release Zotero downloads from main.
// Ordinary packaging checks the feed shape, not that a local unreleased XPI matches
// that published hash. --update-feed rewrites the hash for the release being cut.
// --require-feed-hash and --require-hash-match demand that the committed hash already
// matches these bytes. A tagged release build also requires that match.
const feedPath = resolve(root, "update.json");
const feed = JSON.parse(readFileSync(feedPath, "utf8"));
const entry = newestEntry(feed);
const updateFeed = process.argv.includes("--update-feed");
const requireFeedHash = updateFeed
  || process.argv.includes("--require-feed-hash")
  || process.argv.includes("--require-hash-match")
  || String(process.env.GITHUB_REF || "").startsWith("refs/tags/v");
if (updateFeed && entry) {
  entry.update_hash = `sha256:${sha256Hex(archive)}`;
  writeFileSync(feedPath, `${JSON.stringify(feed, null, 2)}\n`);
}
const problems = checkFeed({ manifest, feed, xpiBytes: requireFeedHash ? archive : undefined });
if (problems.length > 0) throw new Error(`update.json does not describe this XPI:\n- ${problems.join("\n- ")}`);

console.log(`Success! Literature Metrics XPI written to: ${output}`);
