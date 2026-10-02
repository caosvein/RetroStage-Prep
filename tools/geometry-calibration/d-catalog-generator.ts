/**
 * RSP-6G-D (D9): the PURE generator of the calibrated Geometry Policy Catalog V1 from the calibration evidence.
 *
 * The catalog is DATA. Nothing here chooses a number: every entry is copied from an evidence parameter record (which carries its provenance), grouped into
 * the catalog's families, with the per-family constants (units, rule, measurement digest, candidate grid) checked for uniformity and the fixture lists
 * interned into content-addressed sets. The same evidence always produces the byte-identical module source (`renderCatalogModuleSource`), so the committed
 * `packages/geometry/src/geometry-policy-catalog.ts` is provably the evidence's image and can be regenerated and compared in a test.
 *
 * Pure: no clock, no I/O (writing the module is the D CLI's job).
 */
import { geometry } from "./built-packages.ts";
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import type { DCalibrationEvidence, DParameterRecord } from "./d-evidence.ts";

export const D_CATALOG_GENERATOR_VERSION = "rsp6gd.catalogGenerator.v1" as const;
/** Where the generated module lives (relative to the repository root); the CLI writes it, a test regenerates and compares it. */
export const D_CATALOG_MODULE_RELATIVE_PATH = "packages/geometry/src/geometry-policy-catalog.ts" as const;
export const D_CATALOG_EXPORT_NAME = "GEOMETRY_POLICY_CATALOG_V1" as const;

export class DCatalogGenerationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "DCatalogGenerationError";
  }
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function fixtureSetIdOf(ids: readonly string[]): string {
  return `fixtures.${sha256OfCanonicalJson(ids).slice(0, 12)}`;
}

/** Evidence -> catalog data. Throws `DCatalogGenerationError` when the evidence cannot be expressed faithfully (a non-uniform family, an unknown vocabulary value). */
export function generateCatalogFromEvidence(evidence: DCalibrationEvidence): geometry.GeometryPolicyCatalog {
  const familyOrder: string[] = [];
  const byFamily = new Map<string, DParameterRecord[]>();
  for (const record of evidence.parameters) {
    const list = byFamily.get(record.family);
    if (list === undefined) {
      byFamily.set(record.family, [record]);
      familyOrder.push(record.family);
    } else {
      list.push(record);
    }
  }

  const grids: Record<string, readonly number[]> = {};
  const gridIdByContent = new Map<string, string>();
  const fixtureSets: Record<string, readonly string[]> = {};
  const namedGrids = Object.entries(evidence.candidateGrids).sort(([a], [b]) => a.localeCompare(b));

  const gridIdFor = (family: string, values: readonly number[]): string | null => {
    if (values.length === 0) return null;
    const content = JSON.stringify(values);
    const existing = gridIdByContent.get(content);
    if (existing !== undefined) return existing;
    const named = namedGrids.find(([, candidate]) => sameJson(candidate, values));
    const id = named === undefined ? `grid.${family}` : named[0];
    if (grids[id] !== undefined && !sameJson(grids[id], values)) throw new DCatalogGenerationError(`grid id ${id} would name two different grids`);
    grids[id] = values;
    gridIdByContent.set(content, id);
    return id;
  };
  const fixtureSetFor = (ids: readonly string[]): string | null => {
    if (ids.length === 0) return null;
    const id = fixtureSetIdOf(ids);
    fixtureSets[id] = ids;
    return id;
  };

  const families: geometry.GeometryPolicyCatalogFamily[] = familyOrder.map((family) => {
    const records = byFamily.get(family) ?? [];
    const first = records[0];
    if (first === undefined) throw new DCatalogGenerationError(`family ${family} has no records`);
    for (const record of records) {
      if (record.units !== first.units) throw new DCatalogGenerationError(`family ${family}: non-uniform units (${first.units} / ${record.units})`);
      if (record.selectionRule !== first.selectionRule) throw new DCatalogGenerationError(`family ${family}: non-uniform selection rule`);
      if (record.measurementDigest !== first.measurementDigest) throw new DCatalogGenerationError(`family ${family}: non-uniform measurement digest`);
      if (!sameJson(record.testedCandidateValues, first.testedCandidateValues)) throw new DCatalogGenerationError(`family ${family}: non-uniform tested candidate grid`);
      if (!geometry.isGeometryPolicyCalibrationStatus(record.status)) throw new DCatalogGenerationError(`${record.parameterId}: unknown status ${String(record.status)}`);
      if (!geometry.isGeometryPolicyDerivation(record.derivation)) throw new DCatalogGenerationError(`${record.parameterId}: unknown derivation ${String(record.derivation)}`);
      if (record.role !== null && !geometry.isGeometryAssetRole(record.role)) throw new DCatalogGenerationError(`${record.parameterId}: unknown role ${String(record.role)}`);
      if (record.relevance !== null && !geometry.isGeometryRelevanceHint(record.relevance)) throw new DCatalogGenerationError(`${record.parameterId}: unknown relevance ${String(record.relevance)}`);
    }
    const entries: geometry.GeometryPolicyCatalogEntry[] = records.map((record) => ({
      parameterId: record.parameterId,
      role: record.role,
      relevance: record.relevance,
      context: record.context,
      value: record.value,
      status: record.status,
      derivation: record.derivation,
      fixtureSetId: fixtureSetFor(record.fixtureIds),
      bindingFixtureSetId: fixtureSetFor(record.bindingFixtureIds),
      selectedCandidate: record.selectedCandidate,
      limitation: record.limitation,
    }));
    return { family, units: first.units, selectionRule: first.selectionRule, measurementDigest: first.measurementDigest, gridId: gridIdFor(family, first.testedCandidateValues), entries };
  });

  return {
    catalogVersion: geometry.GEOMETRY_POLICY_CATALOG_VERSION,
    statusLabel: geometry.GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
    selectionRuleVersion: geometry.GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION,
    protocolVersion: evidence.protocolVersion,
    gridVersion: evidence.gridVersion,
    evidenceDigest: evidence.logicalDigest,
    grids,
    fixtureSets,
    families,
  };
}

// ---------------------------------------------------------------------------
// Module source
// ---------------------------------------------------------------------------

const q = (value: unknown): string => JSON.stringify(value);
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const key = (name: string): string => (IDENTIFIER.test(name) ? name : q(name));

function renderEntry(entry: geometry.GeometryPolicyCatalogEntry): string {
  return `        { parameterId: ${q(entry.parameterId)}, role: ${q(entry.role)}, relevance: ${q(entry.relevance)}, context: ${q(entry.context)}, value: ${q(entry.value)}, status: ${q(entry.status)}, derivation: ${q(entry.derivation)}, fixtureSetId: ${q(entry.fixtureSetId)}, bindingFixtureSetId: ${q(entry.bindingFixtureSetId)}, selectedCandidate: ${q(entry.selectedCandidate)}, limitation: ${q(entry.limitation)} },`;
}

/** The exact source text of the generated catalog module (a pure function of the catalog data). */
export function renderCatalogModuleSource(catalog: geometry.GeometryPolicyCatalog): string {
  const lines: string[] = [];
  lines.push("/**");
  lines.push(" * RSP-6G-D: the calibrated Geometry Policy Catalog V1.");
  lines.push(" *");
  lines.push(" * GENERATED FILE. Do not edit by hand: it is the byte-for-byte image of the calibration evidence");
  lines.push(` * (tools/geometry-calibration/rsp6g-d-calibrated-catalog-evidence.json, D_LOGICAL_DIGEST ${catalog.evidenceDigest}),`);
  lines.push(` * produced by ${D_CATALOG_GENERATOR_VERSION} (tools/geometry-calibration/d-catalog-generator.ts). A test regenerates it from the committed evidence and compares.`);
  lines.push(" *");
  lines.push(` * Status: ${catalog.statusLabel}. The label claims nothing beyond the RSP-6 geometry golden subset (the L0 + L1 corpus): no other corpus, engine target,`);
  lines.push(" * product profile or creator-facing default. Every entry carries its calibration status and derivation; entries whose status is not CALIBRATED are");
  lines.push(" * honest about it (INSUFFICIENT_EVIDENCE, NONE_WITH_EVIDENCE, UNCHANGED_FROM_EXISTING_WITH_EVIDENCE, NOT_APPLICABLE). No hand-chosen number lives here.");
  lines.push(" */");
  lines.push('import type { GeometryPolicyCatalog } from "./geometry-policy-types.ts";');
  lines.push("");
  lines.push(`export const ${D_CATALOG_EXPORT_NAME}: GeometryPolicyCatalog = {`);
  lines.push(`  catalogVersion: ${q(catalog.catalogVersion)},`);
  lines.push(`  statusLabel: ${q(catalog.statusLabel)},`);
  lines.push(`  selectionRuleVersion: ${q(catalog.selectionRuleVersion)},`);
  lines.push(`  protocolVersion: ${q(catalog.protocolVersion)},`);
  lines.push(`  gridVersion: ${q(catalog.gridVersion)},`);
  lines.push(`  evidenceDigest: ${q(catalog.evidenceDigest)},`);
  lines.push("  grids: {");
  for (const [id, values] of Object.entries(catalog.grids)) lines.push(`    ${key(id)}: ${q(values)},`);
  lines.push("  },");
  lines.push("  fixtureSets: {");
  for (const [id, ids] of Object.entries(catalog.fixtureSets)) lines.push(`    ${key(id)}: ${q(ids)},`);
  lines.push("  },");
  lines.push("  families: [");
  for (const family of catalog.families) {
    lines.push("    {");
    lines.push(`      family: ${q(family.family)},`);
    lines.push(`      units: ${q(family.units)},`);
    lines.push(`      selectionRule: ${q(family.selectionRule)},`);
    lines.push(`      measurementDigest: ${q(family.measurementDigest)},`);
    lines.push(`      gridId: ${q(family.gridId)},`);
    lines.push("      entries: [");
    for (const entry of family.entries) lines.push(renderEntry(entry));
    lines.push("      ],");
    lines.push("    },");
  }
  lines.push("  ],");
  lines.push("};");
  lines.push("");
  return lines.join("\n");
}
