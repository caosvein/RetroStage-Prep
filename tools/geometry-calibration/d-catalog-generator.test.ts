/**
 * RSP-6G-D: the committed calibration evidence, the generated Catalog V1 module and the generator that connects them.
 *
 * The evidence JSON is the source of truth; `packages/geometry/src/geometry-policy-catalog.ts` is its byte-for-byte generated image. These tests prove the
 * evidence is intact (its digest recomputes), the module is exactly what the generator emits from it, every evidence parameter reaches the catalog exactly
 * once and unchanged, and the generator refuses evidence it cannot express faithfully.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { geometry } from "./built-packages.ts";
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import { D_EVIDENCE_FILE_NAME } from "./d-cli.ts";
import { D_CATALOG_EXPORT_NAME, D_CATALOG_MODULE_RELATIVE_PATH, DCatalogGenerationError, generateCatalogFromEvidence, renderCatalogModuleSource } from "./d-catalog-generator.ts";
import type { DCalibrationEvidence, DParameterRecord } from "./d-evidence.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
const evidence = JSON.parse(readFileSync(join(here, D_EVIDENCE_FILE_NAME), "utf8")) as DCalibrationEvidence;

void test("CG1: the committed evidence is intact: its logical digest recomputes", () => {
  const { logicalDigest, ...body } = evidence;
  assert.equal(sha256OfCanonicalJson(body), logicalDigest);
  assert.equal(evidence.catalogStatus, "CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1");
  assert.equal(evidence.catalogStatus, geometry.GEOMETRY_POLICY_CATALOG_STATUS_LABEL);
});

void test("CG2: the committed catalog module is byte-for-byte the generator's image of the committed evidence", () => {
  const generated = renderCatalogModuleSource(generateCatalogFromEvidence(evidence));
  const committed = readFileSync(join(repoRoot, D_CATALOG_MODULE_RELATIVE_PATH), "utf8");
  assert.equal(committed, generated);
  assert.ok(committed.includes(`export const ${D_CATALOG_EXPORT_NAME}`));
  assert.ok(committed.includes(evidence.logicalDigest));
});

void test("CG3: the exported Catalog V1 equals the generated catalog data and is structurally valid", () => {
  const generated = generateCatalogFromEvidence(evidence);
  assert.deepEqual(JSON.parse(JSON.stringify(geometry.GEOMETRY_POLICY_CATALOG_V1)), JSON.parse(JSON.stringify(generated)));
  assert.equal(geometry.findGeometryPolicyCatalogInvalidity(geometry.GEOMETRY_POLICY_CATALOG_V1), undefined);
  assert.equal(geometry.GEOMETRY_POLICY_CATALOG_V1.catalogVersion, geometry.GEOMETRY_POLICY_CATALOG_VERSION);
  assert.equal(geometry.GEOMETRY_POLICY_CATALOG_V1.statusLabel, geometry.GEOMETRY_POLICY_CATALOG_STATUS_LABEL);
  assert.equal(geometry.GEOMETRY_POLICY_CATALOG_V1.evidenceDigest, evidence.logicalDigest);
});

void test("CG4: every evidence parameter reaches the catalog exactly once and unchanged", () => {
  const catalog = generateCatalogFromEvidence(evidence);
  const entries = catalog.families.flatMap((family) => family.entries);
  assert.equal(entries.length, evidence.parameters.length);
  const byId = new Map<string, geometry.GeometryPolicyCatalogEntry>();
  for (const entry of entries) {
    assert.equal(byId.has(entry.parameterId), false, `duplicate catalog entry ${entry.parameterId}`);
    byId.set(entry.parameterId, entry);
  }
  for (const parameter of evidence.parameters) {
    const entry = byId.get(parameter.parameterId);
    assert.ok(entry !== undefined, `parameter ${parameter.parameterId} missing from the catalog`);
    assert.equal(entry.value, parameter.value);
    assert.equal(entry.status, parameter.status);
    assert.equal(entry.derivation, parameter.derivation);
    assert.equal(entry.role, parameter.role);
    assert.equal(entry.relevance, parameter.relevance);
    assert.equal(entry.context, parameter.context);
    assert.equal(entry.selectedCandidate, parameter.selectedCandidate);
    assert.equal(entry.limitation, parameter.limitation);
    const fixtureIds = entry.fixtureSetId === null ? [] : (catalog.fixtureSets[entry.fixtureSetId] ?? []);
    assert.deepEqual(fixtureIds, parameter.fixtureIds);
  }
});

void test("CG5: every emitted number has provenance (a status, a derivation, a rule and a measurement digest)", () => {
  for (const family of geometry.GEOMETRY_POLICY_CATALOG_V1.families) {
    assert.match(family.measurementDigest, /^[0-9a-f]{64}$/, `family ${family.family}: measurement digest`);
    // A calibration rule of this protocol, or (only the rig-derived UNSPECIFIED raster) the named RSP-6G-C rig mechanics rule it follows.
    const namedRules = [`${geometry.GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION}#`, "rsp6g.gpvr.v1#"];
    assert.ok(namedRules.some((prefix) => family.selectionRule.startsWith(prefix)), `family ${family.family}: selection rule ${family.selectionRule}`);
    for (const entry of family.entries) {
      assert.ok(geometry.isGeometryPolicyCalibrationStatus(entry.status), `${entry.parameterId}: status`);
      assert.ok(geometry.isGeometryPolicyDerivation(entry.derivation), `${entry.parameterId}: derivation`);
      if (entry.status === "CALIBRATED") assert.ok(entry.value !== null, `${entry.parameterId}: CALIBRATED without a value`);
      assert.ok(geometry.findGeometryPolicyProvenance(geometry.GEOMETRY_POLICY_CATALOG_V1, entry.parameterId) !== undefined, `${entry.parameterId}: provenance`);
    }
  }
});

void test("CG6: the generator is deterministic", () => {
  assert.equal(renderCatalogModuleSource(generateCatalogFromEvidence(evidence)), renderCatalogModuleSource(generateCatalogFromEvidence(evidence)));
});

function withParameters(mutate: (parameters: DParameterRecord[]) => void): DCalibrationEvidence {
  const parameters = evidence.parameters.map((parameter) => ({ ...parameter }));
  mutate(parameters);
  return { ...evidence, parameters };
}

void test("CG7: the generator refuses evidence it cannot express faithfully", () => {
  assert.throws(
    () => generateCatalogFromEvidence(withParameters((parameters) => {
      const target = parameters[0];
      assert.ok(target !== undefined);
      parameters[0] = { ...target, units: `${target.units}_X` };
      // a second record of the same family keeps the original units: the family is now non-uniform
      const sibling = parameters.find((candidate, index) => index > 0 && candidate.family === target.family);
      assert.ok(sibling !== undefined);
    })),
    DCatalogGenerationError,
  );
  assert.throws(
    () => generateCatalogFromEvidence(withParameters((parameters) => {
      const target = parameters[0];
      assert.ok(target !== undefined);
      parameters[0] = { ...target, status: "MAYBE_CALIBRATED" as unknown as DParameterRecord["status"] };
    })),
    DCatalogGenerationError,
  );
  assert.throws(
    () => generateCatalogFromEvidence(withParameters((parameters) => {
      const index = parameters.findIndex((candidate) => candidate.role !== null);
      const target = parameters[index];
      assert.ok(target !== undefined);
      parameters[index] = { ...target, role: "HERO_PROP" as unknown as DParameterRecord["role"] };
    })),
    DCatalogGenerationError,
  );
});
