/**
 * RSP-6G-C (C7): historical-evidence compatibility projection.
 *
 * RSP-6G-C introduced geometry-preservation evaluator `geometry-preservation-evaluator-v3` (and the evaluation shape `...Evaluation.v2`). The
 * evaluator's implementation version is part of the ToolchainIdentity, and the ToolchainIdentity flows into every LogicalOutputIdentity and into the
 * output bytes' provenance digest. So the RSP-6G-A standard record (recorded digest `aff97c42...`) and the RSP-6G-B completeness record
 * (`2ab5e62f...`) change on purpose when they are regenerated from the RSP-6G-C build: that is an explicit, accepted versioning, NOT a legacy
 * regression, and the old evidence is never rewritten to force equality.
 *
 * What must NOT move is everything else. This module makes that claim checkable: it compares a recorded historical logical record with a freshly
 * generated one, lists every differing path, and classifies each as identity-bearing (expected) or not (a `LEGACY_COMPATIBILITY_REGRESSION`).
 * Pure functions over plain JSON; nothing here measures geometry and nothing is a gate, a default or a recommendation.
 */
import { sha256OfCanonicalJson } from "./canonical-json.ts";

export const HISTORICAL_COMPAT_VERSION = "rsp6gc.historicalCompat.v1" as const;

export type HistoricalMode = "RSP_6G_A_STANDARD" | "RSP_6G_B_COMPLETENESS";

/**
 * The keys whose values derive from the ToolchainIdentity (and therefore from the evaluator implementation version) in each historical record.
 * A: the harness toolchain identity, the topology / precision LogicalOutputIdentity values and the output digests that embed the identity
 * (`outputSha256` per tier, and the `outputSha256ByTier` lists of the M6 integrity record, which are the same per-tier digests).
 * B: the harness toolchain identity only.
 */
export const IDENTITY_BEARING_KEYS: Readonly<Record<HistoricalMode, readonly string[]>> = {
  RSP_6G_A_STANDARD: ["harnessToolchainIdentity", "topologyLogicalOutputIdentity", "precisionLogicalOutputIdentity", "outputSha256", "outputSha256ByTier"],
  RSP_6G_B_COMPLETENESS: ["harnessToolchainIdentity"],
};

export interface HistoricalComparison {
  readonly version: typeof HISTORICAL_COMPAT_VERSION;
  readonly mode: HistoricalMode;
  readonly identityBearingKeys: readonly string[];
  /** Every path at which the two records differ, in deterministic (sorted) order. */
  readonly differingPaths: readonly string[];
  /** The differing paths whose last segment is an identity-bearing key (expected to differ after the evaluator version bump). */
  readonly identityDifferingPaths: readonly string[];
  /** The differing paths that are NOT identity-bearing: any entry here is a `LEGACY_COMPATIBILITY_REGRESSION`. */
  readonly nonIdentityDifferingPaths: readonly string[];
  /** The two records are canonical-JSON equal once the identity-bearing keys are removed from both. */
  readonly equalAfterIdentityProjection: boolean;
  readonly historicalDigest: string;
  readonly currentDigest: string;
  readonly historicalIdentityNeutralDigest: string;
  readonly currentIdentityNeutralDigest: string;
}

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

const isRecord = (value: unknown): value is { readonly [key: string]: Json } => typeof value === "object" && value !== null && !Array.isArray(value);

/** Deep copy without the identity-bearing keys (at any depth). */
export function projectIdentityNeutral(mode: HistoricalMode, value: Json): Json {
  const keys = IDENTITY_BEARING_KEYS[mode];
  if (Array.isArray(value)) return (value as readonly Json[]).map((entry) => projectIdentityNeutral(mode, entry));
  if (isRecord(value)) {
    const result: { [key: string]: Json } = {};
    for (const [key, entry] of Object.entries(value)) {
      if (keys.includes(key)) continue;
      result[key] = projectIdentityNeutral(mode, entry);
    }
    return result;
  }
  return value;
}

function collectDifferences(historical: Json | undefined, current: Json | undefined, path: string, into: string[]): void {
  if (historical === undefined || current === undefined) {
    if (historical !== current) into.push(path);
    return;
  }
  if (Array.isArray(historical) && Array.isArray(current)) {
    const left = historical as readonly Json[];
    const right = current as readonly Json[];
    if (left.length !== right.length) into.push(`${path}.length`);
    const shared = Math.min(left.length, right.length);
    for (let index = 0; index < shared; index += 1) collectDifferences(left[index], right[index], `${path}[${String(index)}]`, into);
    return;
  }
  if (isRecord(historical) && isRecord(current)) {
    const keys = [...new Set([...Object.keys(historical), ...Object.keys(current)])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (const key of keys) collectDifferences(historical[key], current[key], path === "" ? key : `${path}.${key}`, into);
    return;
  }
  if (historical !== current) into.push(path);
}

const lastSegment = (path: string): string => {
  const afterDot = path.slice(path.lastIndexOf(".") + 1);
  const bracket = afterDot.indexOf("[");
  return bracket < 0 ? afterDot : afterDot.slice(0, bracket);
};

/** Compares a recorded historical logical record with a regenerated one (both plain JSON). */
export function compareHistoricalLogical(mode: HistoricalMode, historical: Json, current: Json): HistoricalComparison {
  const differing: string[] = [];
  collectDifferences(historical, current, "", differing);
  const keys = IDENTITY_BEARING_KEYS[mode];
  const differingPaths = [...differing].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const identityDifferingPaths = differingPaths.filter((path) => keys.includes(lastSegment(path)));
  const nonIdentityDifferingPaths = differingPaths.filter((path) => !keys.includes(lastSegment(path)));
  const historicalNeutral = sha256OfCanonicalJson(projectIdentityNeutral(mode, historical));
  const currentNeutral = sha256OfCanonicalJson(projectIdentityNeutral(mode, current));
  return {
    version: HISTORICAL_COMPAT_VERSION,
    mode,
    identityBearingKeys: keys,
    differingPaths,
    identityDifferingPaths,
    nonIdentityDifferingPaths,
    equalAfterIdentityProjection: historicalNeutral === currentNeutral,
    historicalDigest: sha256OfCanonicalJson(historical),
    currentDigest: sha256OfCanonicalJson(current),
    historicalIdentityNeutralDigest: historicalNeutral,
    currentIdentityNeutralDigest: currentNeutral,
  };
}
