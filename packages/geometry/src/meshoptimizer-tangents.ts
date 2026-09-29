/**
 * RSP-6F-D: the SECOND file in this package -- alongside
 * `meshoptimizer-simplifier.ts` -- that imports the third-party
 * `meshoptimizer` package directly. Extends, rather than replaces,
 * RSP-6C §16's "packages/geometry is the ONLY direct meshoptimizer-facing
 * adapter in the repository" boundary: this file imports EXCLUSIVELY
 * from the package's own dedicated `"meshoptimizer/tangents"` export
 * subpath -- verified directly against the real, already-installed
 * `meshoptimizer@1.2.0` package's own `exports` map AND its own
 * `meshopt_tangents.d.ts` (both re-checked from the actual installed
 * `node_modules` tree on the canonical bridge VM, not merely the
 * upstream repository's `master` branch, which currently declares a
 * newer `generateNormals` export the installed 1.2.0 release does NOT
 * ship -- this file therefore calls `generateTangents` only). Never
 * imports `"meshoptimizer/decoder"`, `"meshoptimizer/encoder"`,
 * `"meshoptimizer/clusterizer"`, or the bare `"."` entry point.
 *
 * No `pnpm add`, no `package.json` change, no `pnpm-lock.yaml` change:
 * `meshoptimizer@1.2.0` was already an admitted, installed direct
 * dependency of this package before RSP-6F-D (RSP-6C, 2026-09-24) --
 * this file loads a second real capability of that SAME already-admitted
 * package. See
 * `docs/dependency-admission/RSP-6F-D_MIKKTSPACE_ADMISSION_CHECKPOINT.md`
 * for the full admission record, including why the standalone
 * `mikktspace` npm package (the task's own pre-briefed Candidate A) was
 * independently re-verified and REJECTED in favor of this already-
 * admitted package's own `'Compatible'`-flagged MikkTSpace-compatible
 * path (Candidate B, ADMITTED).
 *
 * SIGN CONVENTION (independently verified against TWO sources, never
 * blindly trusted from either alone -- RSP-6F-D §40/§41): the real,
 * installed package's own `js/README.md` states the bitangent is
 * reconstructed as `cross(normal, tangent.xyz) * tangent.w`; the official
 * Khronos glTF 2.0 specification states the IDENTICAL formula
 * (`bitangent = cross(normal.xyz, tangent.xyz) * tangent.w`,
 * normative). No sign flip is applied anywhere in this adapter or in
 * `tangent-regeneration.ts` -- the raw `w` component `generateTangents`
 * returns is passed through UNCHANGED as the glTF `TANGENT.w` value.
 * `tangent-regeneration.test.ts`'s own analytically-known-handedness
 * fixture pair (a flat quad with UV aligned to the surface basis, and its
 * mirrored-UV counterpart) is the required double-flip-detection
 * regression this convention rests on -- it would fail if this adapter
 * ever silently flipped `w` once (or twice).
 *
 * STABLE, NARROW API ONLY: calls exactly one third-party function
 * (`MeshoptTangents.generateTangents`) with exactly one flag
 * (`'Compatible'`, per the package's own documented MikkTSpace-
 * compatibility opt-in). Never passes `'ZeroFallback'` (RSP-6F-D never
 * authorizes silently fabricating a fallback tangent for a degenerate
 * UV/position configuration -- a degenerate corner is this slice's own
 * `collapseCornerTangentsToVertexDomain`/output-validation
 * responsibility to detect and fail closed on, never the third-party
 * call's job to paper over).
 */
import { MeshoptTangents } from "meshoptimizer/tangents";

import {
  MESHOPTIMIZER_TANGENTS_PACKAGE_VERSION,
  RSP6FD_TANGENTS_ADAPTER_VERSION,
  TANGENT_REGENERATION_IMPLEMENTATION_VERSION,
} from "./tangent-regeneration-version.ts";

export { MESHOPTIMIZER_TANGENTS_PACKAGE_VERSION, RSP6FD_TANGENTS_ADAPTER_VERSION, TANGENT_REGENERATION_IMPLEMENTATION_VERSION };

/**
 * Awaits the real `MeshoptTangents.ready` promise and returns the real
 * `.supported` flag -- mirrors `ensureMeshoptimizerSimplifierReady()`
 * exactly. Must be awaited and checked before any
 * `generateCornerTangents` call; `tangent-regeneration.ts` treats a
 * `false` result as the explicit `CAPABILITY_UNAVAILABLE` outcome, never
 * a thrown exception.
 */
export async function ensureMeshoptimizerTangentsReady(): Promise<{ readonly supported: boolean }> {
  await MeshoptTangents.ready;
  return { supported: MeshoptTangents.supported === true };
}

/**
 * The narrow, Prep-owned request shape for a single corner-tangent
 * generation call. Every buffer is expected to already be a defensive
 * copy / validated array made by the caller (`tangent-regeneration.ts`)
 * -- this adapter never mutates any of them and never hands one back by
 * reference. Strides match the real installed package's own documented
 * and test-verified convention (`meshopt_tangents.test.js` itself always
 * passes stride 3 for positions/normals and stride 2 for UVs -- tightly
 * packed, never assumed from a byte-stride C-API convention).
 */
export interface CornerTangentGenerationRequest {
  /** `null` is a real, supported call shape (`generateTangents` degrades to an implicit sequential 0..N-1 index when `indices` is `null`) -- but RSP-6F-D always supplies a real `Uint32Array` (this slice's own indexed vertex-domain discipline never omits it). */
  readonly indices: Uint32Array;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
}

/**
 * Invokes the real, admitted `MeshoptTangents.generateTangents(...)`
 * exactly once, with exactly the `'Compatible'` flag. Returns the raw,
 * unvalidated, per-CORNER (length = `request.indices.length * 4`)
 * output buffer verbatim -- validation (finiteness, VEC4 shape, `w`
 * exactness, corner-to-vertex-domain collapse or split detection) is
 * entirely `tangent-regeneration.ts`'s own responsibility; this function
 * performs none of it and is a pure, single-purpose wrapper around
 * exactly one third-party call, mirroring `simplifyStaticTriangleMesh`'s
 * own division of responsibility.
 *
 * The caller is responsible for calling
 * `ensureMeshoptimizerTangentsReady()` first -- this function does not
 * check readiness itself.
 */
export function generateCornerTangents(request: CornerTangentGenerationRequest): Float32Array {
  const positionsStride = 3;
  const normalsStride = 3;
  const uvsStride = 2;
  return MeshoptTangents.generateTangents(
    request.indices,
    request.positions,
    positionsStride,
    request.normals,
    normalsStride,
    request.uvs,
    uvsStride,
    ["Compatible"],
  );
}
