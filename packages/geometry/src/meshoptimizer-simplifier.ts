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
import type { SimplifierFlags } from "meshoptimizer/simplifier";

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

// ---------------------------------------------------------------------------
// RSP-6E: preservation-aware simplification. Extends this SAME narrow
// adapter (RSP-6E §10 "extend the existing narrow wrapper") -- still the
// ONLY file in the repository that imports `meshoptimizer` directly. Adds
// exactly three more real, admitted, already-installed baseline API
// members this file did not use before: `simplify`'s own optional
// `flags` parameter, `simplifyWithAttributes`, and the `'LockBorder'`/
// `'Permissive'` flag values -- all verified directly against the real,
// installed `meshoptimizer@1.2.0` package's own
// `meshopt_simplifier.d.ts`/`meshopt_simplifier.js` (RSP-6E §10 "only
// after checking the exact installed v1.2.0 declarations/documentation"),
// never guessed. Still never calls `simplifyWithUpdate`, `simplifySloppy`,
// `compactMesh`, `simplifyPrune`, the point-cloud/vertex-fetch API, or the
// encoder/decoder subpaths (RSP-6E §10), and never opportunistically
// enables `'Sparse'`/`'ErrorAbsolute'`/`'Prune'`/`'Regularize'`/
// `'RegularizeLight'` -- only `'LockBorder'` and (only when a genuine
// fallback retry actually runs) `'Permissive'` are ever passed.
// ---------------------------------------------------------------------------

/**
 * RSP-6E §33: this adapter's own preservation-aware call-path version --
 * DELIBERATELY SEPARATE from `RSP6C_SIMPLIFIER_ADAPTER_VERSION`/
 * `STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION` above,
 * which continue to identify ONLY the legacy, unchanged, no-preservation-
 * intent baseline call (`simplifyStaticTriangleMesh`) -- a legacy recipe
 * with no `preservation` key therefore keeps the EXACT same simplifier
 * evidence, `ToolchainIdentity`, and `LogicalOutputIdentity` it always
 * has (RSP-6E §8 "existing pre-RSP-6E recipes ... must remain valid and
 * behavior-compatible"). This second version string is reported ONLY on
 * a candidate produced via `simplifyStaticTriangleMeshWithPreservation`
 * below, so identity changes only for the requests that actually opt in.
 */
export const RSP6E_PRESERVATION_SIMPLIFIER_ADAPTER_VERSION = "v1" as const;

/** RSP-6E §33: combined, version-distinguishing implementation string for a preservation-aware candidate -- see this module's own doc comment above and `RSP6E_PRESERVATION_SIMPLIFIER_ADAPTER_VERSION`'s own doc comment for why this is separate from `STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION`. */
export const STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION =
  `meshoptimizer@${MESHOPTIMIZER_PACKAGE_VERSION}+rsp6e-preservation-adapter-${RSP6E_PRESERVATION_SIMPLIFIER_ADAPTER_VERSION}` as const;

/** RSP-6E §12: one real per-vertex attribute channel, over the SAME prepared vertex domain as `positions` -- real `componentCount`, never assumed. */
export interface PreservationAwareAttributeChannel {
  readonly semantic: string;
  readonly componentCount: number;
  readonly values: Float32Array;
}

/**
 * RSP-6E §9/§10/§13: the narrow, Prep-owned preservation-aware request.
 * `attributeChannels`/`attributeWeights` are used ONLY when `mode ===
 * "ATTRIBUTE_AWARE"` (RSP-6E §9 "BASELINE preserves existing RSP-6C
 * behavior, no fabricated attribute-aware behavior") -- under `BASELINE`
 * mode, this adapter never builds a `vertex_attributes` buffer from them,
 * even if the caller happened to supply some (the caller -- `static-
 * candidate.ts` -- is expected not to populate them for a `BASELINE`
 * request, but this adapter does not trust that and simply never reads
 * them outside `ATTRIBUTE_AWARE` mode, as defense in depth).
 * `uvSeamLockedVertexIndices` is used whenever `protectUvSeams` is true,
 * REGARDLESS of `mode` -- explicit per-vertex locking requires
 * `simplifyWithAttributes`'s own `vertex_lock` parameter (the real,
 * installed baseline `simplify()` has no such parameter), so this
 * adapter transparently routes a `BASELINE + protectUvSeams` request
 * through `simplifyWithAttributes` with an EMPTY attribute buffer
 * (`stride 0`, real, verified-valid per the installed package's own
 * assertions) -- no attribute error is fed to the algorithm in that case,
 * only the explicit vertex lock.
 *
 * CORR1 item 6: `uvSeamLockedVertexIndices` is `readonly number[]`, never
 * `ReadonlySet<number>` -- this is a public/wire-facing contract field
 * (it flows in from `StaticGeometryCandidateRequest`, which in turn is
 * the shape the intake worker/job layer will eventually serialize over a
 * plain-data wire boundary), and `Set` does not survive that boundary.
 * The caller (`static-candidate.ts`) validates the array (integers,
 * `>= 0`, `< vertexCount`, strictly ascending, so implicitly deduplicated)
 * before it ever reaches this module; `buildVertexLock` below builds its
 * own internal `Uint8Array` lock mask directly from the array with no
 * intermediate `Set` at all.
 */
export interface PreservationAwareSimplifyRequest {
  readonly indices: Uint32Array;
  readonly positions: Float32Array;
  readonly targetIndexCount: number;
  readonly targetError: number;
  readonly mode: "BASELINE" | "ATTRIBUTE_AWARE";
  readonly protectPrimitiveBorders: boolean;
  readonly protectUvSeams: boolean;
  readonly attributeWeights: readonly { readonly semantic: string; readonly weight: number }[];
  readonly attributeChannels: readonly PreservationAwareAttributeChannel[];
  readonly uvSeamLockedVertexIndices: readonly number[];
  readonly fallback: "NONE" | "PERMISSIVE_IF_TARGET_NOT_REACHED";
}

export interface PreservationAwareSimplifyPathEvidence {
  readonly mode: "BASELINE" | "ATTRIBUTE_AWARE";
  readonly lockBorderActive: boolean;
  readonly uvSeamProtectionActive: boolean;
  readonly attributeSemanticsUsed: readonly string[];
  readonly attributeWeightsUsed: readonly { readonly semantic: string; readonly weight: number }[];
  readonly permissiveFallbackRequested: boolean;
  readonly permissiveFallbackActuallyUsed: boolean;
}

export interface PreservationAwareSimplifyResult {
  readonly indices: Uint32Array;
  readonly resultError: number;
  readonly pathEvidence: PreservationAwareSimplifyPathEvidence;
}

function buildFlags(protectPrimitiveBorders: boolean, includePermissive: boolean): SimplifierFlags[] {
  const flags: SimplifierFlags[] = [];
  if (protectPrimitiveBorders) {
    flags.push("LockBorder");
  }
  if (includePermissive) {
    flags.push("Permissive");
  }
  return flags;
}

function buildVertexLock(vertexCount: number, lockedVertexIndices: readonly number[]): Uint8Array | null {
  if (lockedVertexIndices.length === 0) {
    return null;
  }
  const lock = new Uint8Array(vertexCount);
  for (const index of lockedVertexIndices) {
    lock[index] = 1;
  }
  return lock;
}

/**
 * RSP-6E §9/§10/§30/§31: invokes the real, admitted meshoptimizer
 * simplifier with preservation-aware behavior -- attribute-aware error
 * (`ATTRIBUTE_AWARE` mode), real primitive-border locking
 * (`protectPrimitiveBorders` -> `'LockBorder'`), real explicit UV-seam
 * vertex locking (`protectUvSeams` -> `vertex_lock`), and an explicit-
 * only permissive fallback (`fallback === "PERMISSIVE_IF_TARGET_NOT_REACHED"`
 * -- attempted WITHOUT `'Permissive'` first; only retried WITH
 * `'Permissive'` when the first attempt did not reach
 * `targetIndexCount`, and only then is `permissiveFallbackActuallyUsed`
 * true -- RSP-6E §9/§31 "never occurs as a hidden retry", "if the
 * fallback runs, record it ran; if not, record it did not").
 *
 * The caller (`static-candidate.ts`) remains responsible for every
 * request/identity/readiness/budget validation step, exactly as
 * `simplifyStaticTriangleMesh` above already documents -- this function
 * performs none of its own beyond what the real, installed package's own
 * runtime assertions already enforce.
 */
export function simplifyStaticTriangleMeshWithPreservation(request: PreservationAwareSimplifyRequest): PreservationAwareSimplifyResult {
  const positionsStride = 3;
  const vertexCount = request.positions.length / positionsStride;
  const needsAttributesOrLock = request.mode === "ATTRIBUTE_AWARE" || request.protectUvSeams;

  const attributeSemanticsUsed = request.mode === "ATTRIBUTE_AWARE" ? request.attributeWeights.map((w) => w.semantic) : [];
  const attributeWeightsUsed = request.mode === "ATTRIBUTE_AWARE" ? request.attributeWeights : [];

  function runOnce(includePermissive: boolean): readonly [Uint32Array, number] {
    const flags = buildFlags(request.protectPrimitiveBorders, includePermissive);
    if (!needsAttributesOrLock) {
      return MeshoptSimplifier.simplify(
        request.indices,
        request.positions,
        positionsStride,
        request.targetIndexCount,
        request.targetError,
        flags.length > 0 ? flags : undefined,
      );
    }

    let stride = 0;
    const orderedChannels: PreservationAwareAttributeChannel[] = [];
    if (request.mode === "ATTRIBUTE_AWARE") {
      for (const weight of request.attributeWeights) {
        const channel = request.attributeChannels.find((c) => c.semantic === weight.semantic);
        if (channel === undefined) {
          throw new Error(
            `meshoptimizer-simplifier (RSP-6E): attributeWeights names semantic "${weight.semantic}" but no matching attributeChannels entry was supplied.`,
          );
        }
        orderedChannels.push(channel);
        stride += channel.componentCount;
      }
    }

    const vertexAttributes = new Float32Array(vertexCount * stride);
    const attributeWeightsFlat: number[] = [];
    let offset = 0;
    for (let c = 0; c < orderedChannels.length; c += 1) {
      const channel = orderedChannels[c];
      const weightEntry = request.attributeWeights[c];
      if (channel === undefined || weightEntry === undefined) {
        continue;
      }
      for (let v = 0; v < vertexCount; v += 1) {
        for (let k = 0; k < channel.componentCount; k += 1) {
          const value = channel.values[v * channel.componentCount + k];
          vertexAttributes[v * stride + offset + k] = value === undefined ? 0 : value;
        }
      }
      for (let k = 0; k < channel.componentCount; k += 1) {
        attributeWeightsFlat.push(weightEntry.weight);
      }
      offset += channel.componentCount;
    }

    const vertexLock = request.protectUvSeams ? buildVertexLock(vertexCount, request.uvSeamLockedVertexIndices) : null;

    return MeshoptSimplifier.simplifyWithAttributes(
      request.indices,
      request.positions,
      positionsStride,
      vertexAttributes,
      stride,
      attributeWeightsFlat,
      vertexLock,
      request.targetIndexCount,
      request.targetError,
      flags.length > 0 ? flags : undefined,
    );
  }

  const permissiveFallbackRequested = request.fallback === "PERMISSIVE_IF_TARGET_NOT_REACHED";
  const [firstIndices, firstError] = runOnce(false);
  const firstReachedTarget = firstIndices.length <= request.targetIndexCount;

  let finalIndices = firstIndices;
  let finalError = firstError;
  let permissiveFallbackActuallyUsed = false;
  if (permissiveFallbackRequested && !firstReachedTarget) {
    const [retryIndices, retryError] = runOnce(true);
    finalIndices = retryIndices;
    finalError = retryError;
    permissiveFallbackActuallyUsed = true;
  }

  return {
    indices: finalIndices,
    resultError: finalError,
    pathEvidence: {
      mode: request.mode,
      lockBorderActive: request.protectPrimitiveBorders,
      uvSeamProtectionActive: request.protectUvSeams && request.uvSeamLockedVertexIndices.length > 0,
      attributeSemanticsUsed,
      attributeWeightsUsed,
      permissiveFallbackRequested,
      permissiveFallbackActuallyUsed,
    },
  };
}
