/**
 * RSP-6G-D CORR1 (Blocker 1): the bounded, deterministic, TEST_ONLY SCALE PROBE.
 *
 * WHAT IT MEASURES. The position quantizer is MESH-LOCAL: it snaps the prepared mesh's own positions to an isotropic step that is a fraction of the mesh-local
 * bounds diagonal, and the candidate bytes are the same whatever the mesh is later instanced at. D calibrated every position step in the IDENTITY scale context
 * only, so the effect of that mesh-local step on a SCALED instance (uniform enlargement / reduction, a non-uniform scale, the same geometry instanced at several
 * scales) was never measured. This probe measures it with the REAL quantizer and the REAL final-geometry integrity measurement, and runs the REAL scale-risk
 * evidence builder (`buildMeshLocalPrecisionScaleEvidence`) over the same scale contexts, so the diagnostic is checked against a measurement and not against
 * itself.
 *
 * DECLARED BEFORE IT RUNS. The cases, the scale contexts, the step fractions and the meshes below are constants of this module; nothing is chosen from a
 * result. Every number is a TEST_ONLY probe value, not a calibrated product number: nothing here selects, changes or validates a catalog value, and the
 * probe never reads the catalog.
 *
 * WHAT IT DOES NOT DO (and the product does not do either). It does not make the quantizer world-space, bake a transform into a mesh, duplicate a mesh, change
 * hierarchy or topology, add runtime wobble or screen-space snapping, create a profile rule, reject or strengthen or disable anything automatically, or
 * recalibrate a step. It reports evidence.
 *
 * PURE. No clock, no file, no environment; the corpus fixtures are read through the corpus module's own deterministic builders. Equal code gives an equal block.
 * Scale risk is not RecipeHash / ToolchainIdentity / catalog numeric material: every row carries the candidate-bytes digest so the probe itself proves the
 * candidate (and therefore LogicalOutputIdentity) does not depend on the instance scale.
 *
 * LIMITATION (stated in the block): the Reference View Rig measures the prepared mesh-LOCAL silhouette, so a silhouette of the SCALED instance is NOT measured
 * here (baking an instance transform into a mesh is out of scope). Only the integrity evidence (exact zero-area triangles / collapsed edges) is measured
 * under the scale. Nothing here claims the scale problem is solved aesthetically.
 */
import { geometry } from "./built-packages.ts";
import { sha256OfCanonicalJson, sha256OfTypedArray } from "./canonical-json.ts";
import { findCorpusEntry } from "./corpus.ts";
import { sig9 } from "./d-selection.ts";
import type { SourceSpec } from "./gltf-source.ts";
import * as gen from "./mesh-generators.ts";

export const D_SCALE_PROBE_VERSION = "rsp6gd.scaleProbe.v1" as const;

type Scale3 = readonly [number, number, number];

/** TEST_ONLY isotropic step fractions of the mesh-local bounds diagonal (all members of the D position-step candidate grid). */
export const D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS: readonly number[] = [2 ** -4, 2 ** -6, 2 ** -8];

export interface DScaleProbeCaseDeclaration {
  readonly caseId: string;
  readonly description: string;
  /** The mesh the case quantizes: the declared synthetic sphere, or the first primitive of a corpus fixture. */
  readonly mesh: { readonly kind: "SYNTHETIC_SPHERE"; readonly rings: number; readonly segments: number } | { readonly kind: "CORPUS_FIXTURE"; readonly corpusEntryId: string };
  /** `NOT_SUPPLIED`: the scale is not available (the evidence must say NOT_MEASURED). `FROM_CORPUS_NODES`: the scale of every node that references the fixture's mesh. */
  readonly scales: readonly Scale3[] | "NOT_SUPPLIED" | "FROM_CORPUS_NODES";
}

const SPHERE = { kind: "SYNTHETIC_SPHERE", rings: 12, segments: 16 } as const;

export const D_SCALE_PROBE_CASES: readonly DScaleProbeCaseDeclaration[] = [
  { caseId: "IDENTITY", description: "the identity scale context D calibrated in", mesh: SPHERE, scales: [[1, 1, 1]] },
  { caseId: "UNIFORM_ENLARGEMENT_X8", description: "one uniform enlargement", mesh: SPHERE, scales: [[8, 8, 8]] },
  { caseId: "UNIFORM_REDUCTION_X0_125", description: "one uniform reduction", mesh: SPHERE, scales: [[0.125, 0.125, 0.125]] },
  { caseId: "NON_UNIFORM_1_4_0_25", description: "one non-uniform scale", mesh: SPHERE, scales: [[1, 4, 0.25]] },
  {
    caseId: "SAME_MESH_MULTI_CONTEXT",
    description: "the same mesh (one candidate) under identity, a uniform enlargement and a non-uniform scale",
    mesh: SPHERE,
    scales: [
      [1, 1, 1],
      [8, 8, 8],
      [1, 4, 0.25],
    ],
  },
  { caseId: "SCALE_NOT_SUPPLIED", description: "no occurrence transform is available (scale cannot be measured)", mesh: SPHERE, scales: "NOT_SUPPLIED" },
  {
    caseId: "CORPUS_INSTANCED_SCALED_NODES",
    description: "corpus fixture L0-instanced-scaled-nodes: one mesh referenced by two nodes, the second scaled non-uniformly",
    mesh: { kind: "CORPUS_FIXTURE", corpusEntryId: "L0-instanced-scaled-nodes" },
    scales: "FROM_CORPUS_NODES",
  },
  {
    caseId: "CORPUS_NON_UNIFORM_SCALE_TORUS",
    description: "corpus fixture L1-nonuniform-scale-torus-2k: a torus under a node with a strongly non-uniform scale",
    mesh: { kind: "CORPUS_FIXTURE", corpusEntryId: "L1-nonuniform-scale-torus-2k" },
    scales: "FROM_CORPUS_NODES",
  },
];

interface ProbeMesh {
  readonly meshId: string;
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  /** The node scales declared by a corpus fixture for this mesh (empty for a synthetic mesh). */
  readonly nodeScales: readonly Scale3[];
}

export interface DScaleProbeOccurrenceMeasurement {
  readonly scale: Scale3;
  readonly contextKind: string;
  /** The evidence's world-space step per axis (local step x axis scale). */
  readonly worldStepPerAxis: Scale3;
  /** MEASURED: the largest world-space vertex displacement of the quantized mesh under this occurrence's scale, `max |S (q - p)|`. */
  readonly worldMaxDisplacement: number;
  readonly worldMeanDisplacement: number;
  /** `worldMaxDisplacement / localMaxDisplacement` (identity scale = 1); `null` when the local displacement is 0. */
  readonly amplificationVsIdentity: number | null;
  /** The evidence's predicted largest amplification (the largest axis scale). */
  readonly predictedMaxAmplification: number;
  /** The most any vertex can move in world space under half-step snapping: `hypot(s_i * step / 2)`. */
  readonly worldDisplacementBound: number;
  readonly measuredWithinBound: boolean;
  readonly measuredWithinPrediction: boolean;
  /** Real final-geometry integrity of the SCALED source / candidate pair (exact zero-area triangles / collapsed edges introduced). */
  readonly integrityWorld: DScaleProbeIntegrity;
  readonly integrityMatchesLocal: boolean;
}

export interface DScaleProbeIntegrity {
  readonly introducedZeroAreaTriangleCount: number;
  readonly introducedCollapsedEdgeCount: number;
}

export interface DScaleProbeRow {
  readonly caseId: string;
  readonly stepDiagonalFraction: number;
  readonly localStep: number;
  /** The real quantizer's mesh-local displacement (identical for every scale context of the mesh). */
  readonly localMaxDisplacement: number;
  readonly localMeanDisplacement: number;
  readonly candidatePositionsSha256: string;
  readonly integrityLocal: DScaleProbeIntegrity;
  readonly scaleEvidenceStatus: string;
  readonly scaleEvidenceAvailability: string;
  readonly diagnosticCodes: readonly string[];
  readonly diagnosticReasons: readonly string[];
  readonly distinctScaleContextCount: number | null;
  readonly multipleScaleContextsOnSameGeometry: boolean | number | null;
  readonly worldAmplificationRange: { readonly min: number; readonly max: number } | null;
  /** `null` exactly when the scale was not supplied: a world displacement is then NOT MEASURED (never 0). */
  readonly occurrences: readonly DScaleProbeOccurrenceMeasurement[] | null;
}

export interface DScaleProbeMeshFacts {
  readonly meshId: string;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly boundsDiagonal: number;
  readonly sourcePositionsSha256: string;
}

export interface DScaleRiskCalibrationBlock {
  readonly probeVersion: typeof D_SCALE_PROBE_VERSION;
  readonly scaleEvidenceVersion: typeof geometry.GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION;
  readonly testOnly: true;
  readonly declaration: {
    readonly stepDiagonalFractions: readonly number[];
    readonly cases: readonly { readonly caseId: string; readonly description: string; readonly mesh: DScaleProbeCaseDeclaration["mesh"]; readonly scales: readonly Scale3[] | "NOT_SUPPLIED" }[];
    readonly meshes: readonly DScaleProbeMeshFacts[];
    readonly quantizer: string;
  };
  readonly rows: readonly DScaleProbeRow[];
  readonly invariants: {
    /** Per (mesh, fraction): every scale context of the mesh produced byte-identical candidate positions (the candidate does not depend on the instance scale). */
    readonly candidateBytesIdenticalAcrossScaleContexts: boolean;
    readonly sourceBuffersUnchanged: boolean;
    readonly repeatable: boolean;
    readonly measuredDisplacementWithinBound: boolean;
    readonly measuredAmplificationWithinPrediction: boolean;
    readonly unitScaleIsBenign: boolean;
    readonly everyNonUnitScaleReportsReview: boolean;
    readonly unsuppliedScaleIsNotMeasured: boolean;
  };
  readonly silhouettePreservationUnderScale: "NOT_MEASURED";
  readonly limitations: readonly string[];
  readonly findings: readonly string[];
}

const QUANTIZER_DESCRIPTION =
  "geometry.quantizePositions (round-half-away-from-zero, mesh-shared per-axis minimum origin, one isotropic mesh-local step = diagonal x fraction via resolveGeometryAbsolutePositionStep); world displacement measured in the probe as max |S (q - p)| for a pure axis scale S";

const LIMITATIONS: readonly string[] = [
  "TEST_ONLY probe: every number is a declared probe value, not a calibrated product number; nothing here selects or changes a catalog value, and the probe never reads the catalog",
  "pure axis scales only: a rotated non-uniform (sheared) instance transform is not probed",
  "the silhouette preservation of the SCALED instance is NOT measured: the Reference View Rig measures the prepared mesh-local silhouette and baking an instance transform into a mesh is out of scope; only exact zero-area / collapsed-edge integrity is measured under the scale",
  "no claim that the scale problem is solved aesthetically: the evidence carries MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED for every non-unit, non-uniform, multiple-context or unmeasured scale and changes no policy",
];

function syntheticMesh(rings: number, segments: number): ProbeMesh {
  const mesh = gen.uvSphereWelded({ rings, segments });
  return { meshId: `uvSphereWelded(${String(rings)},${String(segments)})`, positions: mesh.positions, indices: mesh.indices, nodeScales: [] };
}

function corpusMesh(corpusEntryId: string): ProbeMesh {
  const spec: SourceSpec = findCorpusEntry(corpusEntryId).build();
  const primitive = spec.meshes[0]?.primitives[0];
  if (primitive === undefined || primitive.indices === undefined) throw new RangeError(`corpus fixture ${corpusEntryId} has no indexed primitive to probe`);
  const nodes = (spec.nodes ?? []).filter((node) => node.mesh === 0);
  const nodeScales: Scale3[] = nodes.map((node) => node.scale ?? [1, 1, 1]);
  return { meshId: `corpus:${corpusEntryId}`, positions: primitive.positions, indices: primitive.indices, nodeScales };
}

function meshOf(declaration: DScaleProbeCaseDeclaration): ProbeMesh {
  return declaration.mesh.kind === "SYNTHETIC_SPHERE" ? syntheticMesh(declaration.mesh.rings, declaration.mesh.segments) : corpusMesh(declaration.mesh.corpusEntryId);
}

function boundsOf(positions: Float32Array): { readonly min: Scale3; readonly max: Scale3; readonly diagonal: number } {
  const lo: [number, number, number] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const hi: [number, number, number] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (let offset = 0; offset + 2 < positions.length; offset += 3) {
    const x = positions[offset] ?? 0;
    const y = positions[offset + 1] ?? 0;
    const z = positions[offset + 2] ?? 0;
    lo[0] = Math.min(lo[0], x);
    lo[1] = Math.min(lo[1], y);
    lo[2] = Math.min(lo[2], z);
    hi[0] = Math.max(hi[0], x);
    hi[1] = Math.max(hi[1], y);
    hi[2] = Math.max(hi[2], z);
  }
  return { min: lo, max: hi, diagonal: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) };
}

function scaledCopy(positions: Float32Array, scale: Scale3): Float32Array {
  const out = new Float32Array(positions.length);
  for (let offset = 0; offset + 2 < positions.length; offset += 3) {
    out[offset] = (positions[offset] ?? 0) * scale[0];
    out[offset + 1] = (positions[offset + 1] ?? 0) * scale[1];
    out[offset + 2] = (positions[offset + 2] ?? 0) * scale[2];
  }
  return out;
}

function occurrenceOf(id: string, scale: Scale3): geometry.GeometryOccurrenceTransform {
  return { occurrenceId: id, localMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], worldMatrix: [scale[0], 0, 0, 0, 0, scale[1], 0, 0, 0, 0, scale[2], 0, 0, 0, 0, 1] };
}

/** True when a context's axis scales equal a declared scale within the evidence's own relative tolerance (1e-3). */
function sameScale(axisScales: readonly number[], scale: Scale3): boolean {
  return axisScales.length === 3 && [0, 1, 2].every((axis) => Math.abs((axisScales[axis] ?? Number.NaN) - (scale[axis as 0 | 1 | 2])) <= Math.abs(scale[axis as 0 | 1 | 2]) * 1e-3 + 1e-12);
}

function integrityOf(indices: Uint32Array, source: Float32Array, candidate: Float32Array): DScaleProbeIntegrity {
  const evidence = geometry.computeFinalGeometryDegeneracy(indices, source, candidate, Math.floor(indices.length / 3), 0);
  if (evidence.completeness !== "MEASURED") throw new RangeError(`the integrity measurement did not complete: ${evidence.completeness}`);
  return { introducedZeroAreaTriangleCount: evidence.value.introducedZeroAreaTriangleCount, introducedCollapsedEdgeCount: evidence.value.introducedCollapsedEdgeCount };
}

function worldDisplacement(source: Float32Array, candidate: Float32Array, scale: Scale3): { readonly max: number; readonly mean: number } {
  const vertexCount = Math.floor(source.length / 3);
  let max = 0;
  let sum = 0;
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const base = vertex * 3;
    const dx = ((candidate[base] ?? 0) - (source[base] ?? 0)) * scale[0];
    const dy = ((candidate[base + 1] ?? 0) - (source[base + 1] ?? 0)) * scale[1];
    const dz = ((candidate[base + 2] ?? 0) - (source[base + 2] ?? 0)) * scale[2];
    const length = Math.hypot(dx, dy, dz);
    max = Math.max(max, length);
    sum += length;
  }
  return { max, mean: vertexCount === 0 ? 0 : sum / vertexCount };
}

function quantizeLocal(mesh: ProbeMesh, bounds: ReturnType<typeof boundsOf>, step: number): { readonly positions: Float32Array; readonly maxDisplacement: number; readonly meanDisplacement: number } {
  const axis = (index: 0 | 1 | 2): { readonly origin: number; readonly step: number } => ({ origin: bounds.min[index], step });
  const outcome = geometry.quantizePositions({
    positions: mesh.positions,
    policy: { kind: "QUANTIZE", basis: { x: axis(0), y: axis(1), z: axis(2) } },
    resourceBudget: { maxVertexCount: mesh.positions.length / 3, maxScalarCount: mesh.positions.length, maxOutputBufferBytes: mesh.positions.length * Float32Array.BYTES_PER_ELEMENT },
  });
  if (outcome.kind !== "SUCCESS") throw new RangeError(`the probe quantization did not succeed: ${outcome.kind}: ${outcome.reason}`);
  return { positions: outcome.result.positions, maxDisplacement: outcome.result.metrics.maxPositionDisplacement, meanDisplacement: outcome.result.metrics.meanPositionDisplacement };
}

function resolvedScales(declaration: DScaleProbeCaseDeclaration, mesh: ProbeMesh): readonly Scale3[] | "NOT_SUPPLIED" {
  if (declaration.scales === "NOT_SUPPLIED") return "NOT_SUPPLIED";
  if (declaration.scales === "FROM_CORPUS_NODES") return mesh.nodeScales;
  return declaration.scales;
}

function rowFor(declaration: DScaleProbeCaseDeclaration, mesh: ProbeMesh, bounds: ReturnType<typeof boundsOf>, fraction: number): DScaleProbeRow {
  const localStep = geometry.resolveGeometryAbsolutePositionStep(bounds.diagonal, fraction);
  const quantized = quantizeLocal(mesh, bounds, localStep);
  const scales = resolvedScales(declaration, mesh);
  const occurrences = scales === "NOT_SUPPLIED" ? undefined : scales.map((scale, index) => occurrenceOf(`${declaration.caseId}/${String(index)}`, scale));
  const evidence = geometry.buildMeshLocalPrecisionScaleEvidence({ position: { policy: "QUANTIZE", step: localStep }, occurrences });
  const integrityLocal = integrityOf(mesh.indices, mesh.positions, quantized.positions);

  let measuredOccurrences: DScaleProbeOccurrenceMeasurement[] | null = null;
  if (scales !== "NOT_SUPPLIED") {
    measuredOccurrences = scales.map((scale) => {
      const context = evidence.contexts.find((candidate) => sameScale(candidate.axisScales, scale));
      const displacement = worldDisplacement(mesh.positions, quantized.positions, scale);
      const bound = Math.hypot((scale[0] * localStep) / 2, (scale[1] * localStep) / 2, (scale[2] * localStep) / 2);
      // The emitted positions are Float32: the half-step bound holds up to Float32 rounding of a coordinate no larger than the diagonal (documented tolerance).
      const roundingAllowance = 1e-6 * bounds.diagonal * Math.hypot(scale[0], scale[1], scale[2]);
      const predicted = Math.max(scale[0], scale[1], scale[2]);
      const amplification = quantized.maxDisplacement > 0 ? displacement.max / quantized.maxDisplacement : null;
      const integrityWorld = integrityOf(mesh.indices, scaledCopy(mesh.positions, scale), scaledCopy(quantized.positions, scale));
      return {
        scale,
        contextKind: context === undefined ? "NOT_FOUND" : context.kind,
        worldStepPerAxis: [sig9(scale[0] * localStep), sig9(scale[1] * localStep), sig9(scale[2] * localStep)],
        worldMaxDisplacement: sig9(displacement.max),
        worldMeanDisplacement: sig9(displacement.mean),
        amplificationVsIdentity: amplification === null ? null : sig9(amplification),
        predictedMaxAmplification: sig9(predicted),
        worldDisplacementBound: sig9(bound),
        measuredWithinBound: displacement.max <= bound + roundingAllowance,
        measuredWithinPrediction: amplification === null || amplification <= predicted * (1 + 1e-6),
        integrityWorld,
        integrityMatchesLocal: integrityWorld.introducedZeroAreaTriangleCount === integrityLocal.introducedZeroAreaTriangleCount && integrityWorld.introducedCollapsedEdgeCount === integrityLocal.introducedCollapsedEdgeCount,
      };
    });
  }

  return {
    caseId: declaration.caseId,
    stepDiagonalFraction: fraction,
    localStep,
    localMaxDisplacement: sig9(quantized.maxDisplacement),
    localMeanDisplacement: sig9(quantized.meanDisplacement),
    candidatePositionsSha256: sha256OfTypedArray(quantized.positions),
    integrityLocal,
    scaleEvidenceStatus: evidence.status,
    scaleEvidenceAvailability: evidence.scaleEvidence,
    diagnosticCodes: evidence.diagnostics.map((diagnostic) => diagnostic.code),
    diagnosticReasons: evidence.diagnostics.flatMap((diagnostic) => diagnostic.reasons),
    distinctScaleContextCount: evidence.distinctScaleContextCount,
    multipleScaleContextsOnSameGeometry: evidence.multipleScaleContextsOnSameGeometry,
    worldAmplificationRange: evidence.worldStep === null ? null : { min: evidence.worldStep.minAmplification, max: evidence.worldStep.maxAmplification },
    occurrences: measuredOccurrences,
  };
}

interface ProbeRun {
  readonly rows: readonly DScaleProbeRow[];
  readonly meshes: readonly DScaleProbeMeshFacts[];
  readonly sourceBuffersUnchanged: boolean;
}

function runProbeOnce(): ProbeRun {
  const rows: DScaleProbeRow[] = [];
  const meshes = new Map<string, DScaleProbeMeshFacts>();
  let sourceBuffersUnchanged = true;
  for (const declaration of D_SCALE_PROBE_CASES) {
    const mesh = meshOf(declaration);
    const bounds = boundsOf(mesh.positions);
    const before = sha256OfTypedArray(mesh.positions);
    const beforeIndices = sha256OfTypedArray(mesh.indices);
    if (!meshes.has(mesh.meshId)) {
      meshes.set(mesh.meshId, { meshId: mesh.meshId, vertexCount: mesh.positions.length / 3, triangleCount: mesh.indices.length / 3, boundsDiagonal: sig9(bounds.diagonal), sourcePositionsSha256: before });
    }
    for (const fraction of D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS) rows.push(rowFor(declaration, mesh, bounds, fraction));
    if (sha256OfTypedArray(mesh.positions) !== before || sha256OfTypedArray(mesh.indices) !== beforeIndices) sourceBuffersUnchanged = false;
  }
  return { rows, meshes: [...meshes.values()], sourceBuffersUnchanged };
}

function meshIdOfCase(caseId: string): string {
  const declaration = D_SCALE_PROBE_CASES.find((candidate) => candidate.caseId === caseId);
  if (declaration === undefined) throw new RangeError(`unknown probe case ${caseId}`);
  return declaration.mesh.kind === "SYNTHETIC_SPHERE" ? `uvSphereWelded(${String(declaration.mesh.rings)},${String(declaration.mesh.segments)})` : `corpus:${declaration.mesh.corpusEntryId}`;
}

function candidateBytesIdentical(rows: readonly DScaleProbeRow[]): boolean {
  const byKey = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = `${meshIdOfCase(row.caseId)}|${String(row.stepDiagonalFraction)}`;
    const digests = byKey.get(key) ?? new Set<string>();
    digests.add(row.candidatePositionsSha256);
    byKey.set(key, digests);
  }
  return [...byKey.values()].every((digests) => digests.size === 1);
}

const isNonUnit = (scale: Scale3): boolean => scale.some((value) => Math.abs(value - 1) > 1e-3);

function summarize(rows: readonly DScaleProbeRow[]): readonly string[] {
  const finest = D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS[0];
  const pick = (caseId: string): DScaleProbeRow | undefined => rows.find((row) => row.caseId === caseId && row.stepDiagonalFraction === finest);
  const amplification = (row: DScaleProbeRow | undefined): string => {
    const values = (row?.occurrences ?? []).flatMap((occurrence) => (occurrence.amplificationVsIdentity === null ? [] : [occurrence.amplificationVsIdentity]));
    if (values.length === 0) return "not measured";
    return values.length === 1 ? `${String(values[0])}x` : `${String(Math.min(...values))}x..${String(Math.max(...values))}x`;
  };
  const predicted = (row: DScaleProbeRow | undefined): string => (row === undefined || row.worldAmplificationRange === null ? "n/a" : `<=${String(row.worldAmplificationRange.max)}x`);
  const parts = [
    "UNIFORM_ENLARGEMENT_X8",
    "UNIFORM_REDUCTION_X0_125",
    "NON_UNIFORM_1_4_0_25",
    "SAME_MESH_MULTI_CONTEXT",
    "CORPUS_INSTANCED_SCALED_NODES",
    "CORPUS_NON_UNIFORM_SCALE_TORUS",
  ].map((caseId) => {
    const row = pick(caseId);
    return `${caseId} ${amplification(row)} (predicted ${predicted(row)})`;
  });
  return [
    `SCALED_INSTANCE_FINDING: MEASURED (TEST_ONLY scale probe ${D_SCALE_PROBE_VERSION}, ${String(rows.length)} rows over ${String(D_SCALE_PROBE_CASES.length)} declared cases incl. 2 corpus fixtures with real node scales): the mesh-local position step is applied to the mesh once, so the candidate positions are byte-identical under every instance scale, while the world-space effect scales with the instance: world displacement relative to the identity context at fraction 2^-4 -- ${parts.join("; ")}`,
    "SCALE_RISK_NOT_CALIBRATED: every position step was calibrated in the IDENTITY scale context only; for any non-unit, non-uniform, multiple-context or unmeasured scale the evidence carries MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED and no policy is changed, no step is strengthened or disabled, and no asset is rejected (the scale problem is NOT claimed solved aesthetically)",
    "SCALE_SILHOUETTE_NOT_MEASURED: the Reference View Rig measures the prepared mesh-local silhouette, so the silhouette of a scaled instance is not measured (only exact zero-area / collapsed-edge integrity is, and it is carried per row)",
  ];
}

/** Runs the declared probe (twice, to prove repeatability) and returns the evidence block. Pure. */
export function measureScaleRiskCalibration(): DScaleRiskCalibrationBlock {
  const first = runProbeOnce();
  const second = runProbeOnce();
  const repeatable = sha256OfCanonicalJson(first.rows) === sha256OfCanonicalJson(second.rows) && sha256OfCanonicalJson(first.meshes) === sha256OfCanonicalJson(second.meshes);
  const rows = first.rows;
  const occurrenceRows = rows.flatMap((row) => row.occurrences ?? []);
  const unitRows = rows.filter((row) => row.occurrences !== null && row.occurrences.length > 0 && row.occurrences.every((occurrence) => !isNonUnit(occurrence.scale)));
  const nonUnitRows = rows.filter((row) => (row.occurrences ?? []).some((occurrence) => isNonUnit(occurrence.scale)));
  const unsuppliedRows = rows.filter((row) => row.occurrences === null);
  const cases = D_SCALE_PROBE_CASES.map((declaration) => {
    const mesh = meshOf(declaration);
    return { caseId: declaration.caseId, description: declaration.description, mesh: declaration.mesh, scales: resolvedScales(declaration, mesh) };
  });
  return {
    probeVersion: D_SCALE_PROBE_VERSION,
    scaleEvidenceVersion: geometry.GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION,
    testOnly: true,
    declaration: { stepDiagonalFractions: D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS, cases, meshes: first.meshes, quantizer: QUANTIZER_DESCRIPTION },
    rows,
    invariants: {
      candidateBytesIdenticalAcrossScaleContexts: candidateBytesIdentical(rows),
      sourceBuffersUnchanged: first.sourceBuffersUnchanged && second.sourceBuffersUnchanged,
      repeatable,
      measuredDisplacementWithinBound: occurrenceRows.every((occurrence) => occurrence.measuredWithinBound),
      measuredAmplificationWithinPrediction: occurrenceRows.every((occurrence) => occurrence.measuredWithinPrediction),
      unitScaleIsBenign: unitRows.length > 0 && unitRows.every((row) => row.scaleEvidenceStatus === "SCALE_MEASURED_UNIT" && row.diagnosticCodes.length === 0),
      everyNonUnitScaleReportsReview: nonUnitRows.length > 0 && nonUnitRows.every((row) => row.diagnosticCodes.includes(geometry.MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE)),
      unsuppliedScaleIsNotMeasured: unsuppliedRows.length > 0 && unsuppliedRows.every((row) => row.scaleEvidenceStatus === "SCALE_NOT_MEASURED" && row.scaleEvidenceAvailability === "NOT_MEASURED" && row.diagnosticCodes.includes(geometry.MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE)),
    },
    silhouettePreservationUnderScale: "NOT_MEASURED",
    limitations: LIMITATIONS,
    findings: summarize(rows),
  };
}
