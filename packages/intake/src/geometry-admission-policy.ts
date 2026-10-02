/**
 * RSP-6G-D: the pure HEAVY-SOURCE ADMISSION policy -- given a few cheap facts
 * about one source and a set of explicit, evidence-backed SAFE BOUNDS, it
 * answers one question: may this source be processed here, at what evidence
 * level, or not?
 *
 * VOCABULARY (closed; deliberately NOT the RSP-6G-E candidate disposition
 * vocabulary -- admission decides whether processing may START, a candidate
 * disposition judges a finished candidate):
 *  - `PROCESS`                  every fact is within the bounds proven safe with FULL evidence;
 *  - `PROCESS_REDUCED_EVIDENCE` within the bounds proven safe only with REDUCED evidence (a primitive above the deep-analysis budget is processed with its
 *                               analysis honestly reported incomplete, which the full-coverage gate treats as a review-class event, never a pass);
 *  - `DEFER_TO_SUBSET`          whole-source processing is not proven (bytes and/or triangles) but a STRICT SUBSET of the triangle-carrying primitives is within the
 *                               FULL-evidence geometry bounds (two or more primitives, and at least one strict subset fits). A CONTINUATION decision, not a safety claim
 *                               about any particular subset; nothing here picks, creates, extracts, estimates (in bytes) or starts a subset -- RSP-5 owns intake and
 *                               subset identity, and the caller / creator decides;
 *  - `REJECT_WITH_DIAGNOSTIC`   nothing is proven safe, or the facts / bounds are unusable.
 *
 * SCOPE OF `maxSourceBytes`. It is a FULL-SOURCE geometry-processing evidence bound (the largest source size that completed on the measured host class), not a
 * universal import ceiling and not a statement about any subset: intake and subset identity stay with RSP-5, and this policy governs only whether
 * geometry processing of the FULL source may start.
 *
 * FAIL CLOSED. A bound that is `null` means "no evidence that any size is safe" and is never satisfied (not even by an empty source). A non-positive, non-finite or mis-ordered bound makes
 * the POLICY invalid and the outcome `REJECT_WITH_DIAGNOSTIC`; invalid FACTS do the same. A tiny bound therefore never lets a large source through.
 *
 * WHAT THIS MODULE DOES NOT DO. No retry, no relaxation, no automatic subsetting, no recommendation, no ranking, no universal polygon claim (a bound is
 * the largest size that completed on the measured host class under isolated execution -- see the calibration evidence), no I/O, no clock, no memory probe
 * and no default bounds: the caller supplies the bounds (the shipped values come from the calibrated catalog via
 * {@link resolveGeometryAdmissionBoundsFromCatalog}). The outcome is plain data.
 */
import { findGeometryPolicyProvenance, geometryPolicyParameterId, type GeometryPolicyCatalog } from "@retrostage-prep/geometry";

/** Evidence-only version of the admission mechanics (never hashed, never part of any identity). */
export const GEOMETRY_ADMISSION_VERSION = "rsp6g.heavySourceAdmission.v1" as const;

export const GEOMETRY_ADMISSION_OUTCOMES = ["PROCESS", "PROCESS_REDUCED_EVIDENCE", "DEFER_TO_SUBSET", "REJECT_WITH_DIAGNOSTIC"] as const;
export type GeometryAdmissionOutcome = (typeof GEOMETRY_ADMISSION_OUTCOMES)[number];
export function isGeometryAdmissionOutcome(value: unknown): value is GeometryAdmissionOutcome {
  return typeof value === "string" && (GEOMETRY_ADMISSION_OUTCOMES as readonly string[]).includes(value);
}

/** The bound names, in the fixed order they are checked and reported. Each is a count (triangles / bytes) or `null` (nothing proven). */
export const GEOMETRY_ADMISSION_BOUND_NAMES = [
  "maxSourceBytes",
  "fullEvidenceMaxSourceTriangles",
  "fullEvidenceMaxPrimitiveTriangles",
  "reducedEvidenceMaxSourceTriangles",
  "reducedEvidenceMaxPrimitiveTriangles",
] as const;
export type GeometryAdmissionBoundName = (typeof GEOMETRY_ADMISSION_BOUND_NAMES)[number];

export type GeometryAdmissionBounds = Readonly<Record<GeometryAdmissionBoundName, number | null>>;

/** The cheap, pre-processing facts of one source (from preflight / inspection; never from a full analysis). */
export interface GeometryAdmissionFacts {
  readonly sourceBytes: number;
  /** One non-negative integer per primitive that carries triangles (a primitive without triangles is not a processing unit). */
  readonly primitiveTriangleCounts: readonly number[];
}

export const GEOMETRY_ADMISSION_REASON_CODES = [
  "WITHIN_FULL_EVIDENCE_BOUNDS",
  "SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND",
  "PRIMITIVE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND",
  "SOURCE_TRIANGLES_ABOVE_REDUCED_EVIDENCE_BOUND",
  "PRIMITIVE_TRIANGLES_ABOVE_REDUCED_EVIDENCE_BOUND",
  "SOURCE_BYTES_ABOVE_SAFE_BOUND",
  "STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS",
  "NO_PROCESSABLE_SUBSET",
  "BOUND_NOT_PROVEN",
  "INVALID_FACTS",
  "INVALID_POLICY",
] as const;
export type GeometryAdmissionReasonCode = (typeof GEOMETRY_ADMISSION_REASON_CODES)[number];

export interface GeometryAdmissionReason {
  readonly code: GeometryAdmissionReasonCode;
  /** The bound the reason is about, when it is about one. */
  readonly bound?: GeometryAdmissionBoundName;
  /** The fact value compared, when the reason is a comparison. */
  readonly observed?: number;
  /** The bound value compared (`null` = not proven), when the reason is a comparison. */
  readonly limit?: number | null;
  readonly detail?: string;
}

export interface GeometryAdmissionDecision {
  readonly version: typeof GEOMETRY_ADMISSION_VERSION;
  readonly outcome: GeometryAdmissionOutcome;
  readonly reasons: readonly GeometryAdmissionReason[];
  /** Aggregates of the facts the decision read (counts only; no primitive is named or chosen). */
  readonly facts: {
    readonly sourceBytes: number;
    readonly primitiveCount: number;
    readonly sourceTriangleCount: number;
    readonly largestPrimitiveTriangleCount: number;
    /** The smallest triangle-carrying primitive's triangle count (0 when there is none) -- the only primitive-level fact the strict-subset predicate needs. */
    readonly smallestPrimitiveTriangleCount: number;
    readonly primitivesWithinFullEvidenceBoundCount: number;
  };
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** The first invalidity of the facts, or `undefined`. */
export function findGeometryAdmissionFactsInvalidity(facts: GeometryAdmissionFacts): string | undefined {
  if (facts === null || typeof facts !== "object") return "facts must be an object.";
  if (!isNonNegativeInteger(facts.sourceBytes)) return `facts.sourceBytes must be a non-negative integer; got ${String(facts.sourceBytes)}.`;
  if (!Array.isArray(facts.primitiveTriangleCounts)) return "facts.primitiveTriangleCounts must be an array.";
  for (const [index, count] of facts.primitiveTriangleCounts.entries()) {
    if (!isNonNegativeInteger(count)) return `facts.primitiveTriangleCounts[${String(index)}] must be a non-negative integer; got ${String(count)}.`;
  }
  return undefined;
}

/**
 * The first invalidity of the bounds, or `undefined`. A bound is `null` (not
 * proven) or a positive integer; the reduced-evidence bounds may not be BELOW
 * the full-evidence ones (reduced evidence admits at least what full evidence
 * admits), and a primitive bound may not exceed its source bound.
 */
export function findGeometryAdmissionBoundsInvalidity(bounds: GeometryAdmissionBounds): string | undefined {
  if (bounds === null || typeof bounds !== "object") return "bounds must be an object.";
  for (const name of GEOMETRY_ADMISSION_BOUND_NAMES) {
    const value = bounds[name];
    if (value !== null && (typeof value !== "number" || !Number.isInteger(value) || value <= 0)) {
      return `bounds.${name} must be null (not proven) or a positive integer; got ${String(value)}.`;
    }
  }
  const lessThan = (a: number | null, b: number | null): boolean => (a ?? 0) < (b ?? 0);
  if (lessThan(bounds.reducedEvidenceMaxSourceTriangles, bounds.fullEvidenceMaxSourceTriangles)) return "reducedEvidenceMaxSourceTriangles must not be below fullEvidenceMaxSourceTriangles.";
  if (lessThan(bounds.reducedEvidenceMaxPrimitiveTriangles, bounds.fullEvidenceMaxPrimitiveTriangles)) return "reducedEvidenceMaxPrimitiveTriangles must not be below fullEvidenceMaxPrimitiveTriangles.";
  if (lessThan(bounds.fullEvidenceMaxSourceTriangles, bounds.fullEvidenceMaxPrimitiveTriangles)) return "fullEvidenceMaxSourceTriangles must not be below fullEvidenceMaxPrimitiveTriangles.";
  if (lessThan(bounds.reducedEvidenceMaxSourceTriangles, bounds.reducedEvidenceMaxPrimitiveTriangles)) return "reducedEvidenceMaxSourceTriangles must not be below reducedEvidenceMaxPrimitiveTriangles.";
  return undefined;
}

function reject(reasons: readonly GeometryAdmissionReason[], facts: GeometryAdmissionDecision["facts"]): GeometryAdmissionDecision {
  return { version: GEOMETRY_ADMISSION_VERSION, outcome: "REJECT_WITH_DIAGNOSTIC", reasons, facts };
}

const EMPTY_FACTS: GeometryAdmissionDecision["facts"] = { sourceBytes: 0, primitiveCount: 0, sourceTriangleCount: 0, largestPrimitiveTriangleCount: 0, smallestPrimitiveTriangleCount: 0, primitivesWithinFullEvidenceBoundCount: 0 };

/**
 * Evaluates one source against explicit bounds. Pure and deterministic; the
 * check order is fixed: invalid policy, invalid facts, FULL-SOURCE eligibility
 * (source bytes, full-evidence triangle bounds, reduced-evidence triangle
 * bounds), then the strict-subset continuation, otherwise reject.
 *
 * The byte bound only decides whether FULL-SOURCE processing is proven: a
 * source above it (or with no byte proof) can never be `PROCESS` /
 * `PROCESS_REDUCED_EVIDENCE`, but it still gets `DEFER_TO_SUBSET` when two or
 * more triangle-carrying primitives exist and a strict subset is within the
 * full-evidence geometry bounds. Byte size therefore does NOT always outrank
 * subset availability. `DEFER_TO_SUBSET` is a continuation decision, not a
 * safety claim about any particular subset.
 */
export function evaluateGeometryAdmission(facts: GeometryAdmissionFacts, bounds: GeometryAdmissionBounds): GeometryAdmissionDecision {
  const boundsInvalidity = findGeometryAdmissionBoundsInvalidity(bounds);
  if (boundsInvalidity !== undefined) {
    return reject([{ code: "INVALID_POLICY", detail: boundsInvalidity }], EMPTY_FACTS);
  }
  const factsInvalidity = findGeometryAdmissionFactsInvalidity(facts);
  if (factsInvalidity !== undefined) {
    return reject([{ code: "INVALID_FACTS", detail: factsInvalidity }], EMPTY_FACTS);
  }

  const counts = facts.primitiveTriangleCounts.filter((count) => count > 0);
  const sourceTriangleCount = counts.reduce((sum, count) => sum + count, 0);
  const largestPrimitiveTriangleCount = counts.reduce((max, count) => Math.max(max, count), 0);
  const smallestPrimitiveTriangleCount = counts.length === 0 ? 0 : counts.reduce((min, count) => Math.min(min, count), Number.POSITIVE_INFINITY);
  const fullPrimitiveBound = bounds.fullEvidenceMaxPrimitiveTriangles ?? 0;
  const primitivesWithinFullEvidenceBoundCount = counts.filter((count) => count <= fullPrimitiveBound).length;
  const summary = { sourceBytes: facts.sourceBytes, primitiveCount: counts.length, sourceTriangleCount, largestPrimitiveTriangleCount, smallestPrimitiveTriangleCount, primitivesWithinFullEvidenceBoundCount };

  const reasons: GeometryAdmissionReason[] = [];
  const compare = (bound: GeometryAdmissionBoundName, observed: number, code: GeometryAdmissionReasonCode): boolean => {
    const limit = bounds[bound];
    if (limit === null) {
      // Not proven: never satisfied, not even by an empty source.
      reasons.push({ code: "BOUND_NOT_PROVEN", bound, observed, limit });
      return true;
    }
    const exceeded = observed > limit;
    if (exceeded) reasons.push({ code, bound, observed, limit });
    return exceeded;
  };

  // 1. Is FULL-SOURCE geometry processing proven for the byte size? The byte bound is evidence about processing the WHOLE source; exceeding it (or having
  //    no proof of it) means whole-source processing is not proven. It must never yield PROCESS / PROCESS_REDUCED_EVIDENCE below, but it is not by
  //    itself a reason to refuse a valid strict-subset continuation (RSP-5 owns subset identity; the subset's own cost is not estimated from bytes here).
  const bytesNotProven = compare("maxSourceBytes", facts.sourceBytes, "SOURCE_BYTES_ABOVE_SAFE_BOUND");

  // 2. Full-evidence triangle bounds, then (only when full evidence is exceeded) the reduced-evidence ones.
  const fullSourceExceeded = compare("fullEvidenceMaxSourceTriangles", sourceTriangleCount, "SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND");
  const fullPrimitiveExceeded = compare("fullEvidenceMaxPrimitiveTriangles", largestPrimitiveTriangleCount, "PRIMITIVE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND");
  const fullEvidenceFits = !fullSourceExceeded && !fullPrimitiveExceeded;
  if (fullEvidenceFits && !bytesNotProven) {
    return { version: GEOMETRY_ADMISSION_VERSION, outcome: "PROCESS", reasons: [{ code: "WITHIN_FULL_EVIDENCE_BOUNDS" }], facts: summary };
  }
  if (!fullEvidenceFits) {
    const reducedSourceExceeded = compare("reducedEvidenceMaxSourceTriangles", sourceTriangleCount, "SOURCE_TRIANGLES_ABOVE_REDUCED_EVIDENCE_BOUND");
    const reducedPrimitiveExceeded = compare("reducedEvidenceMaxPrimitiveTriangles", largestPrimitiveTriangleCount, "PRIMITIVE_TRIANGLES_ABOVE_REDUCED_EVIDENCE_BOUND");
    if (!reducedSourceExceeded && !reducedPrimitiveExceeded && !bytesNotProven) {
      return { version: GEOMETRY_ADMISSION_VERSION, outcome: "PROCESS_REDUCED_EVIDENCE", reasons, facts: summary };
    }
  }

  // 3. Whole-source processing is not available (bytes and/or triangles). A STRICT SUBSET of the triangle-carrying primitives that is within the FULL-evidence
  //    bounds is a valid continuation: at least two primitives, and some non-empty strict subset whose triangle total is within fullEvidenceMaxSourceTriangles
  //    and whose every primitive is within fullEvidenceMaxPrimitiveTriangles. Any such subset contains its own smallest primitive, and that primitive alone
  //    is itself a strict subset satisfying both bounds -- so the predicate is exactly "two or more primitives and the smallest one fits both bounds" (a null
  //    bound is never satisfied). Counts only: no subset is picked, created, estimated in bytes or started here.
  const fullSourceBound = bounds.fullEvidenceMaxSourceTriangles;
  const fullPrimitiveBoundProven = bounds.fullEvidenceMaxPrimitiveTriangles;
  const strictSubsetWithinFullEvidenceBoundsExists =
    counts.length >= 2 &&
    fullSourceBound !== null &&
    fullPrimitiveBoundProven !== null &&
    smallestPrimitiveTriangleCount <= fullPrimitiveBoundProven &&
    smallestPrimitiveTriangleCount <= fullSourceBound;
  if (strictSubsetWithinFullEvidenceBoundsExists) {
    return {
      version: GEOMETRY_ADMISSION_VERSION,
      outcome: "DEFER_TO_SUBSET",
      reasons: [
        ...reasons,
        {
          code: "STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS",
          bound: "fullEvidenceMaxPrimitiveTriangles",
          observed: smallestPrimitiveTriangleCount,
          limit: fullPrimitiveBoundProven,
          detail: `${String(counts.length)} triangle-carrying primitives; the smallest alone (${String(smallestPrimitiveTriangleCount)} triangles) is a strict subset within both full-evidence triangle bounds. A continuation decision only: nothing here picks, creates or starts a subset.`,
        },
      ],
      facts: summary,
    };
  }
  const noSubsetDetail =
    counts.length < 2
      ? `${String(counts.length)} triangle-carrying primitive(s): there is no strict subset to continue with.`
      : fullSourceBound === null || fullPrimitiveBoundProven === null
        ? "A full-evidence triangle bound is not proven, so no strict subset is proven processable."
        : `Even the smallest triangle-carrying primitive (${String(smallestPrimitiveTriangleCount)} triangles) is not within both full-evidence triangle bounds.`;
  return reject([...reasons, { code: "NO_PROCESSABLE_SUBSET", observed: counts.length, detail: noSubsetDetail }], summary);
}

/** The catalog family key under which a bound is stored: `admission.<boundName>`. */
export function geometryAdmissionBoundParameterId(name: GeometryAdmissionBoundName): string {
  return geometryPolicyParameterId(`admission.${name}`);
}

export type GeometryAdmissionBoundsFromCatalogOutcome =
  | { readonly kind: "RESOLVED"; readonly bounds: GeometryAdmissionBounds; readonly statusByBound: Readonly<Record<GeometryAdmissionBoundName, string>> }
  | { readonly kind: "CATALOG_INCOMPLETE"; readonly missing: readonly GeometryAdmissionBoundName[] };

/**
 * Reads the admission bounds out of a calibrated catalog. A bound whose entry
 * is not `CALIBRATED` (or carries no value) resolves to `null` -- "not
 * proven" -- and therefore fails closed in {@link evaluateGeometryAdmission};
 * an entry that does not exist at all is a `CATALOG_INCOMPLETE` refusal (there
 * is no default). Pure.
 */
export function resolveGeometryAdmissionBoundsFromCatalog(catalog: GeometryPolicyCatalog): GeometryAdmissionBoundsFromCatalogOutcome {
  const bounds: Partial<Record<GeometryAdmissionBoundName, number | null>> = {};
  const statusByBound: Partial<Record<GeometryAdmissionBoundName, string>> = {};
  const missing: GeometryAdmissionBoundName[] = [];
  for (const name of GEOMETRY_ADMISSION_BOUND_NAMES) {
    const provenance = findGeometryPolicyProvenance(catalog, geometryAdmissionBoundParameterId(name));
    if (provenance === undefined) {
      missing.push(name);
      continue;
    }
    statusByBound[name] = provenance.status;
    bounds[name] = provenance.status === "CALIBRATED" && typeof provenance.value === "number" ? provenance.value : null;
  }
  if (missing.length > 0) return { kind: "CATALOG_INCOMPLETE", missing };
  return { kind: "RESOLVED", bounds: bounds as GeometryAdmissionBounds, statusByBound: statusByBound as Record<GeometryAdmissionBoundName, string> };
}
