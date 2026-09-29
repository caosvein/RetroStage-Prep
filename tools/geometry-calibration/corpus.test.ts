/**
 * Test category: the L0/L1 corpus and its versioned manifest. The manifest
 * must say it is NOT the RSP-19 golden corpus, contain no clock data, match
 * the generators byte for byte, and stay within the 6G-A size cap.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { canonicalJsonStringify } from "./canonical-json.ts";
import {
  CORPUS,
  STORAGE_VARIANTS,
  buildCorpusAsset,
  buildCorpusManifest,
  buildDecodedControlAsset,
  corpusEntriesForProfile,
  findCorpusEntry,
  type CorpusEntry,
  type CorpusManifest,
} from "./corpus.ts";
import { CORPUS_MANIFEST_VERSION, CORPUS_NOT_GOLDEN_STATEMENT } from "./harness-version.ts";
import { HEAVY_TRIANGLE_HARD_CAP } from "./heavy-ladder.ts";

const manifestUrl = new URL("./corpus-manifest.json", import.meta.url);

// One build of the whole manifest for this file (the largest entries take a moment).
const freshManifest: CorpusManifest = buildCorpusManifest();

void test("the committed manifest equals the manifest regenerated from the generators", () => {
  const committed = JSON.parse(readFileSync(fileURLToPath(manifestUrl), "utf8")) as unknown;
  assert.deepEqual(committed, JSON.parse(canonicalJsonStringify(freshManifest)) as unknown, "regenerate with: node tools/geometry-calibration/cli.ts --write-manifest");
});

void test("the manifest states it is not the RSP-19 golden corpus and is versioned", () => {
  assert.equal(freshManifest.statement, CORPUS_NOT_GOLDEN_STATEMENT);
  assert.equal(CORPUS_NOT_GOLDEN_STATEMENT, "THIS IS NOT RSP-19 GOLDEN TRANSLATION CORPUS V1");
  assert.equal(freshManifest.manifestVersion, CORPUS_MANIFEST_VERSION);
  assert.match(freshManifest.layers.L2, /NOT PRESENT/);
  assert.match(freshManifest.provenance, /no third-party art/);
});

void test("the manifest contains no clock, host or path data", () => {
  const text = canonicalJsonStringify(freshManifest);
  assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}T\d{2}:/, "no ISO timestamps");
  assert.doesNotMatch(text, /[A-Z]:\\\\|\/home\/|\/Users\/|\/tmp\//, "no absolute paths");
  assert.doesNotMatch(text, /"(?:timestamp|createdAt|hostname|date)"/i);
});

void test("entry ids are unique, layered by prefix and fully described", () => {
  const ids = CORPUS.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(freshManifest.entryCount, CORPUS.length);
  for (const entry of CORPUS) {
    assert.ok(entry.id.startsWith(`${entry.layer}-`), `${entry.id} vs layer ${entry.layer}`);
    assert.ok(entry.categories.length > 0, `${entry.id}: categories`);
    assert.ok(entry.description.length > 10, `${entry.id}: description`);
    assert.ok(entry.generator.length > 0, `${entry.id}: generator`);
    assert.ok(entry.targets.length > 0, `${entry.id}: targets`);
  }
});

void test("every source digest is a SHA-256 and distinct sources have distinct digests", () => {
  const digests = freshManifest.entries.map((entry) => entry.sourceSha256);
  for (const digest of digests) assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(new Set(digests).size, digests.length);
});

void test("every asset stays within the 6G-A hard cap and no 3M/10M/30M asset exists", () => {
  for (const entry of freshManifest.entries) {
    assert.ok(entry.triangleCount <= HEAVY_TRIANGLE_HARD_CAP, `${entry.id}: ${String(entry.triangleCount)} triangles`);
    assert.ok(entry.binaryByteLength < 32 * 1024 * 1024, `${entry.id}: ${String(entry.binaryByteLength)} bytes`);
  }
  assert.ok(Math.max(...freshManifest.entries.map((entry) => entry.triangleCount)) >= 100_000, "the extended profile reaches the 100k+ class");
});

void test("profiles nest (smoke inside standard inside extended) and the extended-only entries are the large ones", () => {
  const ids = (profile: "smoke" | "standard" | "extended"): ReadonlySet<string> => new Set(corpusEntriesForProfile(profile).map((entry) => entry.id));
  for (const id of ids("smoke")) assert.ok(ids("standard").has(id));
  for (const id of ids("standard")) assert.ok(ids("extended").has(id));
  const extendedOnly = [...ids("extended")].filter((id) => !ids("standard").has(id)).sort();
  assert.deepEqual(extendedOnly, ["L1-sphere-welded-200k", "L1-sphere-welded-50k", "L1-torus-welded-50k"]);
  assert.equal(ids("standard").size, CORPUS.length - 3);
});

void test("the corpus covers the roles the measurements need", () => {
  const rolesOf = (role: CorpusEntry["roles"][number]): string[] => CORPUS.filter((entry) => entry.roles.includes(role)).map((entry) => entry.id);
  assert.deepEqual(rolesOf("M5_BLOCKED_CLASS").sort(), ["L0-morph-sphere", "L0-skinned-sphere"]);
  assert.deepEqual(rolesOf("M6_SHARED_ACCESSORS"), ["L0-shared-accessors-two-meshes"]);
  assert.deepEqual(rolesOf("M7_BUDGET_INDEPENDENCE").sort(), ["L0-lowpoly-sphere-64", "L1-sphere-welded-1k"]);
  assert.deepEqual(rolesOf("M8_STORAGE_AUDIT").sort(), STORAGE_VARIANTS.map(([id]) => id).sort());
  for (const id of rolesOf("M5_BLOCKED_CLASS")) assert.ok(findCorpusEntry(id).targets.length > 0);
});

void test("the corpus covers the CORR1 failure-mode areas (skinned, morph, thin parts, uv seams, normal maps, borders)", () => {
  const categories = new Set(CORPUS.flatMap((entry) => entry.categories));
  for (const expected of ["skinned", "morph", "thin", "uv-seam", "normal-map", "border"]) {
    assert.ok([...categories].some((category) => category.includes(expected)), `no category mentions "${expected}" (have: ${[...categories].sort().join(", ")})`);
  }
});

void test("building an entry twice gives the same digest and a fresh source object", () => {
  const entry = findCorpusEntry("L0-lowpoly-sphere-64");
  const a = buildCorpusAsset(entry);
  const b = buildCorpusAsset(entry);
  assert.equal(a.digest, b.digest);
  assert.notEqual(a.source, b.source);
  assert.notEqual(a.source.resourceMap, b.source.resourceMap);
});

void test("decoded float32 controls exist only for normalized-integer storage entries and differ from their source", () => {
  assert.equal(buildDecodedControlAsset(findCorpusEntry("L0-lowpoly-sphere-64")), undefined);
  for (const [id] of STORAGE_VARIANTS) {
    const control = buildDecodedControlAsset(findCorpusEntry(id));
    assert.ok(control !== undefined, id);
    if (id !== "L0-storage-normal-float32") assert.notEqual(control.digest, buildCorpusAsset(findCorpusEntry(id)).digest, id);
  }
});

void test("findCorpusEntry rejects unknown ids", () => {
  assert.throws(() => findCorpusEntry("L0-does-not-exist"), RangeError);
});
