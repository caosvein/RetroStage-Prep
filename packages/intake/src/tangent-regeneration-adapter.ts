/**
 * RSP-6F-D: the safe TANGENT accessor clone/rebind (or create) that
 * applies a `REGENERATED` `TangentRegenerationCandidate`'s vertex-domain
 * tangents onto ONE selected primitive. Mirrors
 * `geometry-precision-adapter.ts`'s own already-reviewed POSITION
 * accessor clone/rebind pattern (itself mirroring
 * `geometry-candidate-adapter.ts`'s original index-accessor precedent)
 * exactly (CORR3 item 1's "never mutate a possibly-shared accessor in
 * place" discipline, applied here to TANGENT): when an existing TANGENT
 * accessor is present, the ORIGINAL -- which another, unrelated primitive
 * may still reference -- is never mutated via `setArray()` in place;
 * instead a CLONE receives the candidate's tangents and ONLY the
 * selected `primitive` is rebound to it, and the original is disposed
 * only when this rebind was its last real (non-`Root`) consumer.
 *
 * UNLIKE POSITION (always present -- required by glTF 2.0) or the index
 * accessor (this adapter is only ever called for an already-indexed
 * primitive), TANGENT is an OPTIONAL glTF attribute: RSP-6F-D's own
 * `evaluateTangentNecessity` truth table reaches `REGENERATION_REQUIRED`
 * both when NO existing TANGENT accessor is present at all (a material
 * that newly needs tangent-space detail) and when a STALE existing one
 * must be replaced -- so this adapter handles both: clone-and-rebind when
 * an accessor already exists, or CREATE a brand-new VEC4 FLOAT accessor,
 * on the same `Buffer` as the primitive's own POSITION accessor (keeping
 * the asset's binary data consolidated into the buffer(s) it already
 * uses, rather than spawning an unnecessary new one), when none does.
 *
 * TANGENT-only physical scope: this function never reads or touches
 * POSITION/NORMAL/TEXCOORD_n/COLOR_n/custom attributes, indices,
 * materials, node transforms, or skin/morph data -- those remain
 * byte/value-unchanged by construction, simply because nothing here
 * references them.
 */
import { Document, Root, type Primitive } from "@gltf-transform/core";

import type { TangentRegenerationCandidate } from "@retrostage-prep/geometry";

/**
 * Applies `candidate.tangents` (a real, vertex-domain, `vertexCount * 4`
 * `Float32Array` -- `collapseCornerTangentsToVertexDomain`'s own
 * `COLLAPSED` output shape) onto `primitive`'s TANGENT attribute. Caller
 * contract (mirrors every sibling apply-adapter in this package): only
 * ever call this for a `TangentRepairOutcome.kind === "REGENERATED"`
 * result: this function does not itself re-check necessity or
 * outcome kind, it only performs the accessor-binding mechanics.
 */
export function applyTangentRegenerationCandidateToPrimitive(primitive: Primitive, candidate: TangentRegenerationCandidate): void {
  const originalTangentAccessor = primitive.getAttribute("TANGENT");

  if (originalTangentAccessor !== null) {
    // Existing accessor: clone-and-rebind, identical discipline to
    // `geometry-precision-adapter.ts`'s own POSITION handling and
    // `geometry-candidate-adapter.ts`'s own index handling -- an
    // independent defensive copy of `candidate.tangents`, never the
    // candidate's own owned buffer reference directly.
    const clonedTangentAccessor = originalTangentAccessor.clone().setArray(new Float32Array(candidate.tangents));
    primitive.setAttribute("TANGENT", clonedTangentAccessor);

    const remainingRealConsumers = originalTangentAccessor.listParents().filter((parent) => !(parent instanceof Root));
    if (remainingRealConsumers.length === 0) {
      originalTangentAccessor.dispose();
    }
    return;
  }

  // No existing TANGENT accessor: create one from scratch. `Document.fromGraph`
  // (real `@gltf-transform/core@4.5.0` API) recovers the owning `Document`
  // from any live `Property`'s graph -- this adapter is never itself
  // handed a `Document` reference, only a `Primitive`, mirroring every
  // sibling adapter's "operate on exactly the Property the caller passed"
  // scope discipline.
  const document = Document.fromGraph(primitive.getGraph());
  if (document === null) {
    throw new Error(
      "tangent-regeneration-adapter: could not recover the owning Document from primitive's graph; primitive must belong to a live Document.",
    );
  }

  // Reuse the SAME Buffer the primitive's own POSITION accessor already
  // uses when one is resolvable (keeps the asset's binary data
  // consolidated rather than spawning an unnecessary additional buffer);
  // `Accessor#getBuffer()` may legitimately return `null` (an accessor
  // not yet bound to any buffer), in which case `createAccessor` falls
  // back to its own default (the Document's first/primary buffer, real
  // `@gltf-transform/core@4.5.0` `createAccessor(name?, buffer?)` default
  // behavior when `buffer` is omitted).
  const positionAccessor = primitive.getAttribute("POSITION");
  const sharedBuffer = positionAccessor?.getBuffer() ?? null;

  // `Accessor.Type` (real `@gltf-transform/core@4.5.0` API) is typed as
  // `Record<string, GLTF.AccessorType>`, so an indexed read like
  // `Accessor.Type.VEC4` types as `GLTF.AccessorType | undefined` under
  // this repository's `noUncheckedIndexedAccess` -- the literal string
  // `"VEC4"` (one of `GLTF.AccessorType`'s own closed union members,
  // confirmed directly against the installed package's own `.d.ts`) is
  // used instead, sidestepping that indexed-access widening entirely
  // rather than asserting away a real strictness check.
  const newTangentAccessor = document
    .createAccessor("tangent")
    .setType("VEC4")
    .setArray(new Float32Array(candidate.tangents));
  if (sharedBuffer !== null) {
    newTangentAccessor.setBuffer(sharedBuffer);
  }
  primitive.setAttribute("TANGENT", newTangentAccessor);
}
