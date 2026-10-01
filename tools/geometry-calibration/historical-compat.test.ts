/**
 * Test category: the RSP-6G-C historical-evidence compatibility projection (`historical-compat.ts`). Pure logic over synthetic JSON: a record that
 * differs from its historical twin ONLY in identity-bearing keys is compatible; any other difference is reported as a legacy regression.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { HISTORICAL_COMPAT_VERSION, IDENTITY_BEARING_KEYS, compareHistoricalLogical, projectIdentityNeutral } from "./historical-compat.ts";

const aRecord = (identity: string, output: string, firstTierTriangles = 12): Record<string, unknown> => ({
  harnessToolchainIdentity: `rsp4.toolchainIdentity.v3:${identity}`,
  profile: "standard",
  assets: [
    { assetId: "L0-cube", tiers: [{ tier: "Conservative", outputSha256: output, topologyLogicalOutputIdentity: `rsp4.logicalOutputIdentity.v1:${identity}`, precisionLogicalOutputIdentity: null, triangles: firstTierTriangles }] },
    { assetId: "L0-quad", tiers: [{ tier: "Balanced", outputSha256: output, topologyLogicalOutputIdentity: `rsp4.logicalOutputIdentity.v1:${identity}`, precisionLogicalOutputIdentity: null, triangles: 2 }] },
  ],
});

const asJson = (value: Record<string, unknown>): Parameters<typeof compareHistoricalLogical>[1] => JSON.parse(JSON.stringify(value)) as Parameters<typeof compareHistoricalLogical>[1];

void test("the identity-bearing keys are the ToolchainIdentity-derived ones: A records five, B records the harness toolchain identity only", () => {
  assert.deepEqual([...IDENTITY_BEARING_KEYS.RSP_6G_A_STANDARD], ["harnessToolchainIdentity", "topologyLogicalOutputIdentity", "precisionLogicalOutputIdentity", "outputSha256", "outputSha256ByTier"]);
  assert.deepEqual([...IDENTITY_BEARING_KEYS.RSP_6G_B_COMPLETENESS], ["harnessToolchainIdentity"]);
});

void test("the M6 integrity record's outputSha256ByTier list (per-tier output digests that embed the logical output identities) is identity-bearing entry by entry, while a non-identity list beside it is not", () => {
  const record = (identity: string, digests: readonly string[], triangles: readonly number[]): Record<string, unknown> => ({
    harnessToolchainIdentity: `rsp4.toolchainIdentity.v3:${identity}`,
    m6Integrity: [{ sharedOrderAB: [{ outputSha256ByTier: digests, triangleCountByTier: triangles }] }],
  });
  const compatible = compareHistoricalLogical("RSP_6G_A_STANDARD", asJson(record("aaaa", ["1", "2", "3"], [10, 6, 3])), asJson(record("bbbb", ["4", "5", "6"], [10, 6, 3])));
  assert.equal(compatible.equalAfterIdentityProjection, true);
  assert.deepEqual([...compatible.nonIdentityDifferingPaths], []);
  assert.ok(compatible.identityDifferingPaths.includes("m6Integrity[0].sharedOrderAB[0].outputSha256ByTier[2]"));
  const regression = compareHistoricalLogical("RSP_6G_A_STANDARD", asJson(record("aaaa", ["1", "2", "3"], [10, 6, 3])), asJson(record("bbbb", ["4", "5", "6"], [10, 6, 4])));
  assert.equal(regression.equalAfterIdentityProjection, false);
  assert.deepEqual([...regression.nonIdentityDifferingPaths], ["m6Integrity[0].sharedOrderAB[0].triangleCountByTier[2]"]);
  const forB = compareHistoricalLogical("RSP_6G_B_COMPLETENESS", asJson(record("aaaa", ["1", "2", "3"], [10, 6, 3])), asJson(record("bbbb", ["4", "5", "6"], [10, 6, 3])));
  assert.equal(forB.equalAfterIdentityProjection, false, "outputSha256ByTier is identity-bearing for the A record only");
});

void test("two records that differ only in identity-bearing keys are compatible after the projection, and the raw digests differ", () => {
  const comparison = compareHistoricalLogical("RSP_6G_A_STANDARD", asJson(aRecord("aaaa", "0".repeat(64))), asJson(aRecord("bbbb", "1".repeat(64))));
  assert.equal(comparison.version, HISTORICAL_COMPAT_VERSION);
  assert.equal(comparison.equalAfterIdentityProjection, true);
  assert.deepEqual([...comparison.nonIdentityDifferingPaths], []);
  assert.ok(comparison.identityDifferingPaths.length > 0);
  assert.notEqual(comparison.historicalDigest, comparison.currentDigest, "the raw record changed (intentional versioning), so its digest changed");
  assert.equal(comparison.historicalIdentityNeutralDigest, comparison.currentIdentityNeutralDigest);
  assert.ok(comparison.identityDifferingPaths.includes("harnessToolchainIdentity"));
  assert.ok(comparison.identityDifferingPaths.includes("assets[0].tiers[0].outputSha256"));
});

void test("identical records are compatible and have no differing path", () => {
  const record = asJson(aRecord("aaaa", "0".repeat(64)));
  const comparison = compareHistoricalLogical("RSP_6G_A_STANDARD", record, record);
  assert.equal(comparison.equalAfterIdentityProjection, true);
  assert.deepEqual([...comparison.differingPaths], []);
  assert.equal(comparison.historicalDigest, comparison.currentDigest);
});

void test("a difference in any non-identity value is reported as a legacy regression with its path (value, added key, removed key, array length)", () => {
  const base = aRecord("aaaa", "0".repeat(64));
  const valueChanged = aRecord("bbbb", "1".repeat(64), 13);
  const a = compareHistoricalLogical("RSP_6G_A_STANDARD", asJson(base), asJson(valueChanged));
  assert.equal(a.equalAfterIdentityProjection, false);
  assert.deepEqual([...a.nonIdentityDifferingPaths], ["assets[0].tiers[0].triangles"]);

  const keyAdded = { ...aRecord("aaaa", "0".repeat(64)), extraSection: { value: 1 } };
  const b = compareHistoricalLogical("RSP_6G_A_STANDARD", asJson(base), asJson(keyAdded));
  assert.equal(b.equalAfterIdentityProjection, false);
  assert.deepEqual([...b.nonIdentityDifferingPaths], ["extraSection"]);
  const c = compareHistoricalLogical("RSP_6G_A_STANDARD", asJson(keyAdded), asJson(base));
  assert.deepEqual([...c.nonIdentityDifferingPaths], ["extraSection"]);

  const shorter = aRecord("aaaa", "0".repeat(64));
  (shorter.assets as unknown[]).pop();
  const d = compareHistoricalLogical("RSP_6G_A_STANDARD", asJson(base), asJson(shorter));
  assert.equal(d.equalAfterIdentityProjection, false);
  assert.ok(d.nonIdentityDifferingPaths.includes("assets.length"));
});

void test("the mode decides which keys are identity-bearing: outputSha256 is identity-bearing for A only", () => {
  const left = asJson({ harnessToolchainIdentity: "x", outputSha256: "1" });
  const right = asJson({ harnessToolchainIdentity: "y", outputSha256: "2" });
  assert.equal(compareHistoricalLogical("RSP_6G_A_STANDARD", left, right).equalAfterIdentityProjection, true);
  const b = compareHistoricalLogical("RSP_6G_B_COMPLETENESS", left, right);
  assert.equal(b.equalAfterIdentityProjection, false);
  assert.deepEqual([...b.nonIdentityDifferingPaths], ["outputSha256"]);
  assert.deepEqual([...b.identityDifferingPaths], ["harnessToolchainIdentity"]);
});

void test("the projection removes the identity-bearing keys at every depth and leaves everything else (including key order independence)", () => {
  const projected = projectIdentityNeutral("RSP_6G_A_STANDARD", asJson(aRecord("aaaa", "0".repeat(64))));
  const text = JSON.stringify(projected);
  assert.doesNotMatch(text, /harnessToolchainIdentity|outputSha256|topologyLogicalOutputIdentity|precisionLogicalOutputIdentity/);
  assert.match(text, /"triangles":12/);
  assert.match(text, /"assetId":"L0-quad"/);
  const reordered = compareHistoricalLogical("RSP_6G_A_STANDARD", asJson({ a: 1, b: 2 }), asJson({ b: 2, a: 1 }));
  assert.equal(reordered.equalAfterIdentityProjection, true);
  assert.deepEqual([...reordered.differingPaths], []);
});
