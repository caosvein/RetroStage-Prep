/**
 * RSP-6F-D: `evaluateTangentNecessity` -- the single, pure, synchronous
 * decision function implementing Source-16's tangent rule (see
 * `tangent-necessity-types.ts`'s own doc comment for the full restated
 * rule). Deliberately a plain boolean truth table, not a scored/weighted
 * heuristic -- every branch is traceable to one governing-task anti-
 * heuristic regression (named in each branch's own comment below), and
 * `tangent-necessity.test.ts`'s TN1-TN7 group exercises each one
 * directly against this function, with no third-party call, no glTF
 * concept, and no I/O anywhere in this file.
 */
import type { TangentNecessityDecision, TangentNecessityEvidence } from "./tangent-necessity-types.ts";

export function evaluateTangentNecessity(evidence: TangentNecessityEvidence): TangentNecessityDecision {
  // TN1: material does not use tangent-space detail at all -- NOT_REQUIRED
  // regardless of existingTangentPresent/topologyChanged/positionsChanged.
  // This is the governing task's own explicit anti-heuristic regression:
  // "normal-texture-absent + TANGENT-present + topology-changed -> must
  // NOT auto-regenerate." An existing TANGENT accessor is left completely
  // untouched here -- this function never recommends removing it either;
  // RSP-6F-D has no material/profile policy authority over that decision
  // (out of scope -- governing task, no PS1/PS2-style always-delete-or-
  // keep policy).
  if (!evidence.materialUsesTangentSpaceDetail) {
    return {
      kind: "NOT_REQUIRED",
      reason:
        "The primitive's actually-bound material has no normal-texture usage requiring tangent-space detail; existing tangent data (if any) is left untouched.",
    };
  }

  // From here on, tangent-space detail IS relevant to this primitive.

  // TN7: a hard precondition for generation is missing. Checked BEFORE
  // deciding whether regeneration would even be required by
  // topology/position/absence evidence, because "required but cannot be
  // attempted" must be reported honestly regardless of which specific
  // topology/position combination triggered the requirement -- the
  // caller needs to know inputs are unavailable either way.
  const hardPreconditionsAvailable = evidence.normalSemanticAvailable && evidence.effectiveTexcoordSemanticAvailable;

  // TN2/TN3: no existing tangent at all -- must be generated regardless
  // of topology/position change (governing task's own regression:
  // "normal-texture-present + TANGENT-missing + valid inputs + capability
  // available -> regeneration required with a real generated accessor").
  if (!evidence.existingTangentPresent) {
    if (!hardPreconditionsAvailable) {
      return {
        kind: "REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE",
        reason: describeMissingPreconditions(evidence, "no existing TANGENT accessor is present, so it must be generated"),
      };
    }
    return {
      kind: "REGENERATION_REQUIRED",
      reason: "The bound material uses tangent-space detail and no existing TANGENT accessor is present; a real tangent accessor must be generated.",
    };
  }

  // From here: an existing TANGENT accessor IS present, and the material
  // needs tangent-space detail. The only question left is whether that
  // existing tangent can still be trusted for the CURRENT topology and
  // positions.
  // RSP-6G-B2: the two ADDITIVE facts are optional (absent === false), so
  // a legacy evidence value with only the original four change facts
  // decides byte-for-byte as before.
  const existingTangentStillTrusted =
    !evidence.topologyChanged && !evidence.positionsChanged && evidence.normalsChanged !== true && evidence.effectiveUvChanged !== true;

  if (existingTangentStillTrusted) {
    // TN4: NO_REDUCTION + no real position change -- do not regenerate
    // merely because Geometry Precision was requested (governing task's
    // own regression). The existing tangent is preserved as-is.
    return {
      kind: "PRESERVED",
      reason:
        "The bound material uses tangent-space detail, an existing TANGENT accessor is present, and neither topology nor final positions changed for this candidate; the existing tangent data remains valid and is preserved unchanged.",
    };
  }

  // TN5/TN6 (+ RSP-6G-B2 TN8/TN9): topology changed (regardless of position change -- governing
  // task's own regression: "GENERATED topology + Geometry Precision NONE
  // + normal texture present -> regen still required from topology change
  // alone") and/or positions changed (governing task's own regression:
  // "NO_REDUCTION + Geometry Precision GENERATED with real position
  // change -> regen may be required from positions changing") both
  // invalidate the existing tangent.
  if (!hardPreconditionsAvailable) {
    return {
      kind: "REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE",
      reason: describeMissingPreconditions(
        evidence,
        `the existing TANGENT accessor is stale (${describeStaleness(evidence)}) and must be regenerated`,
      ),
    };
  }
  return {
    kind: "REGENERATION_REQUIRED",
    reason: `The bound material uses tangent-space detail and the existing TANGENT accessor is stale (${describeStaleness(evidence)}); it must be regenerated against the final candidate geometry.`,
  };
}

function describeStaleness(evidence: TangentNecessityEvidence): string {
  const causes: string[] = [];
  if (evidence.topologyChanged) {
    causes.push("topology changed");
  }
  if (evidence.positionsChanged) {
    causes.push("final positions changed");
  }
  if (evidence.normalsChanged === true) {
    causes.push("final normals changed");
  }
  if (evidence.effectiveUvChanged === true) {
    causes.push("the effective normal-texture UV set changed");
  }
  return causes.length > 0 ? causes.join(" and ") : "staleness evidence was required but not recorded";
}

function describeMissingPreconditions(evidence: TangentNecessityEvidence, becauseClause: string): string {
  const missing: string[] = [];
  if (!evidence.normalSemanticAvailable) {
    missing.push("a NORMAL accessor is not available");
  }
  if (!evidence.effectiveTexcoordSemanticAvailable) {
    missing.push("no safely-resolvable effective normal-texture UV set is available");
  }
  return `Tangent regeneration is required because ${becauseClause}, but ${missing.join(" and ")}; generation cannot be attempted.`;
}
