/**
 * RSP-6C §5/§7/§8/§16: the ONLY file in this package -- and, per RSP-6C
 * §16 ("packages/geometry is the ONLY direct meshoptimizer-facing
 * adapter"), the only file in the whole repository -- that imports the
 * third-party `meshoptimizer` package directly. Every other RSP-6C file
 * consumes this module's own narrow, Prep-owned surface instead: no
 * `MeshoptSimplifier` object, no raw `[Uint32Array, number]` tuple, and
 * no other third-party type or value ever escapes this file (RSP-6C §16
 * "Do not let meshoptimizer objects escape into the rest of the
 * codebase").
 *
 * RSP-6C §7 (capability scope -- simplifier only): admitting
 * meshoptimizer admits ONLY mesh simplification. This file imports
 * EXCLUSIVELY from the package's own dedicated `"meshoptimizer/simplifier"`
 * export subpath -- verified directly against the real, installed
 * package's `exports` map (`{"./simplifier": {"types":
 * "./meshopt_simplifier.d.ts", "default": "./meshopt_simplifier.js"}}`),
 * never guessed. It never imports `"meshoptimizer/decoder"`
 * (`MeshoptDecoder`) or `"meshoptimizer/encoder"` (`MeshoptEncoder`),
 * never touches `EXT_meshopt_compression` decode/encode support, and
 * never imports the package's bare `"."` entry point. RSP-6C's own
 * dependency-scope regression coverage proves this statically and
 * proves `EXT_meshopt_compression` remains governed exactly as before by
 * RSP-5's existing, already-reviewed admission policy.
 *
 * RSP-6C §8 (stable baseline API only): calls ONLY
 * `MeshoptSimplifier.ready` / `.supported` / `.simplify(...)` -- the
 * single documented baseline entry point. Never calls `simplifySloppy`,
 * `simplifyWithAttributes`, `simplifyWithUpdate`, `simplifyPrune`,
 * `simplifyPoints`, `compactMesh` (RSP-6C §21: no vertex compaction in
 * 6C), or `generatePositionRemap`, and never passes an
 * experimental/permissive flag. If the baseline call cannot reach the
 * requested target, the ACTUAL achieved result is reported honestly by
 * the caller (`static-candidate.ts`) -- this adapter never loops,
 * retries with a different flag set, or silently falls back to a more
 * destructive algorithm to force a smaller output (RSP-6C §8/§37).
 */
import { MeshoptSimplifier } from "meshoptimizer/simplifier";

/**
 * RSP-6C §19: the exact admitted upstream package version -- verified
 * directly against the real npm registry metadata and the real installed
 * package's own `package.json` (`"version": "1.2.0"`), never assumed.
 */
export const MESHOPTIMIZER_PACKAGE_VERSION = "1.2.0" as const;

/**
 * RSP-6C §19: this package's own adapter implementation version --
 * bumped whenever this file's own simplification behavior (call
 * sequence, flags, validation) changes materially, independent of the
 * admitted upstream package version.
 */
export const RSP6C_SIMPLIFIER_ADAPTER_VERSION = "v1" as const;

/**
 * RSP-6C §19: the combined, version-distinguishing implementation string
 * carried on every generated candidate's
 * `StaticGeometryCandidateSimplifierEvidence.implementationVersion` --
 * never a bare, unversioned `"meshoptimizer"` string (RSP-6C §19
 * explicit instruction). Changes whenever EITHER the admitted upstream
 * version OR this adapter's own version changes, so `ToolchainIdentity`
 * (and therefore `LogicalOutputIdentity`) can never silently collide
 * across either kind of upgrade.
 */
export const STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION =
  `meshoptimizer@${MESHOPTIMIZER_PACKAGE_VERSION}+rsp6c-adapter-${RSP6C_SIMPLIFIER_ADAPTER_VERSION}` as const;

/**
 * RSP-6C §8: awaits the real `MeshoptSimplifier.ready` promise and
 * returns the real `.supported` flag. Must be awaited and checked BEFORE
 * any `simplifyStaticTriangleMesh` call -- `static-candidate.ts` treats a
 * `false` result as the explicit, expected `SIMPLIFIER_UNSUPPORTED`
 * outcome (RSP-6C §22), never a thrown exception.
 */
export async function ensureMeshoptimizerSimplifierReady(): Promise<{ readonly supported: boolean }> {
  await MeshoptSimplifier.ready;
  return { supported: MeshoptSimplifier.supported === true };
}

/**
 * RSP-6C §16 step "invoke baseline simplify once": the narrow,
 * Prep-owned request shape for a single baseline `simplify()` call. Both
 * buffers are expected to already be defensive copies made by the caller
 * (RSP-6C §15) -- this adapter never mutates either and never hands
 * either back by reference.
 */
export interface BaselineSimplifyRequest {
  readonly indices: Uint32Array;
  /** Tightly packed xyz positions, stride 3 float elements -- matches the upstream package's own documented and test-verified convention (`meshopt_simplifier.test.js` itself always passes stride `3` for tightly-packed xyz), never assumed from byte-stride C-API conventions. */
  readonly positions: Float32Array;
  readonly targetIndexCount: number;
  readonly targetError: number;
}

/**
 * RSP-6C §16/§17: the narrow, Prep-owned result of a single baseline
 * `simplify()` call -- a plain object, never the third-party
 * `[Uint32Array, number]` tuple.
 */
export interface BaselineSimplifyResult {
  readonly indices: Uint32Array;
  readonly resultError: number;
}

/**
 * RSP-6C §8/§16: invokes the real, admitted baseline
 * `MeshoptSimplifier.simplify(...)` exactly once, with no flags -- the
 * plain baseline call. RSP-6C §11/§13 do not admit a `flags` field on
 * the public request contract, so none is threaded through here either;
 * a flags parameter (e.g. permissive/sparse/prune modes) is explicitly
 * out of this slice's scope (RSP-6C §8).
 *
 * The caller (`static-candidate.ts`) is responsible for calling
 * `ensureMeshoptimizerSimplifierReady()` first and for every validation
 * step surrounding this call (RSP-6C §16's 12-step flow) -- this
 * function performs no request/identity/readiness/budget validation of
 * its own; it is a pure, single-purpose wrapper around exactly one
 * third-party call.
 */
export function simplifyStaticTriangleMesh(request: BaselineSimplifyRequest): BaselineSimplifyResult {
  const positionsStride = 3;
  const [resultIndices, resultError] = MeshoptSimplifier.simplify(
    request.indices,
    request.positions,
    positionsStride,
    request.targetIndexCount,
    request.targetError,
  );
  return { indices: resultIndices, resultError };
}
