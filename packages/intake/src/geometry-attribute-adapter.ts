/**
 * RSP-6G-B2: the glTF-specific adapter for Stage-40 static ATTRIBUTE
 * quantization -- two real, physical responsibilities, both kept out of
 * `@retrostage-prep/geometry` (which stays glTF-unaware):
 *
 *  1. `resolveGeometryAttributeInputs` -- reads the primitive's own
 *     NORMAL / selected TEXCOORD_n accessors and PROVES each is a
 *     quantizable domain BEFORE any quantizer runs. Fail-closed, with
 *     stable codes, on: skinned/morphed primitives
 *     (`ATTRIBUTE_DOMAIN_NOT_ADMITTED`), a requested attribute that is
 *     absent (`ATTRIBUTE_UNAVAILABLE`), non-Float32 or normalized-integer
 *     storage (`ATTRIBUTE_STORAGE_NOT_FLOAT32` -- normalized-integer
 *     storage is NEVER rewritten: this slice quantizes VALUES in existing
 *     Float32 storage, it is not a storage encoding), the wrong element
 *     type, and a count that disagrees with the shared vertex domain
 *     (`INVALID_REQUEST`).
 *  2. `applyGeometryAttributeCandidateToPrimitive` -- the safe NORMAL /
 *     TEXCOORD_n accessor clone/rebind that applies a generated
 *     `GeometryAttributeCandidate` onto ONE selected primitive, mirroring
 *     `geometry-precision-adapter.ts`'s already-reviewed POSITION
 *     clone/rebind exactly: a possibly-shared accessor is NEVER mutated
 *     in place; a clone receives the quantized values and only the
 *     selected primitive is rebound to it; the original is disposed only
 *     when that rebind was its last real (non-`Root`) consumer.
 *
 * SCOPE: nothing here reads or writes POSITION, TANGENT, COLOR_n,
 * JOINTS_n/WEIGHTS_n, custom attributes, indices, materials, node
 * transforms, or skin/morph data. Every non-selected attribute stays
 * byte-untouched by construction, simply because nothing references it.
 */
import { Root, type Accessor, type Primitive } from "@gltf-transform/core";

import {
  classifyGeometryAttributeDomain,
  type GeometryAttributeCandidate,
  type GeometryAttributeNotAdmittedCategory,
  type NormalQuantizationPolicy,
  type NumericBuffer,
  type TexcoordQuantizationPolicy,
} from "@retrostage-prep/geometry";

/** The stable, machine-readable failure codes this adapter can produce. */
export type GeometryAttributeInputFailure =
  | { readonly kind: "ATTRIBUTE_DOMAIN_NOT_ADMITTED"; readonly category: GeometryAttributeNotAdmittedCategory; readonly semantic: string; readonly reason: string }
  | { readonly kind: "ATTRIBUTE_UNAVAILABLE"; readonly semantic: string; readonly reason: string }
  | { readonly kind: "ATTRIBUTE_STORAGE_NOT_FLOAT32"; readonly semantic: string; readonly reason: string }
  | { readonly kind: "INVALID_REQUEST"; readonly reason: string };

export type GeometryAttributeInputResolution =
  | {
      readonly kind: "READY";
      /** The number of vertices in the shared prepared vertex domain (POSITION count). */
      readonly vertexCount: number;
      readonly normals: NumericBuffer | undefined;
      readonly texcoordSets: readonly { readonly set: number; readonly values: NumericBuffer }[];
    }
  | GeometryAttributeInputFailure;

/**
 * Proves one accessor is the plain, dense-in-memory Float32 storage this
 * slice can quantize VALUES of. Returns a failure or `undefined`.
 */
function findFloat32StorageProblem(accessor: Accessor, semantic: string, expectedType: "VEC2" | "VEC3"): GeometryAttributeInputFailure | undefined {
  if (accessor.getComponentType() !== 5126 /* FLOAT */ || accessor.getNormalized()) {
    return {
      kind: "ATTRIBUTE_STORAGE_NOT_FLOAT32",
      semantic,
      reason:
        `${semantic} accessor uses componentType ${String(accessor.getComponentType())} with normalized=${String(accessor.getNormalized())}; ` +
        "only plain Float32 storage is quantized (normalized-integer storage is never rewritten -- static-value quantization is not a storage encoding), so it is preserved untouched.",
    };
  }
  if (accessor.getType() !== expectedType) {
    return { kind: "INVALID_REQUEST", reason: `${semantic} accessor has element type ${accessor.getType()}, expected ${expectedType}.` };
  }
  return undefined;
}

/**
 * Resolves and PROVES the inputs for one primitive's attribute
 * quantization request. Order: (1) skin/morph defense-in-depth block (a
 * skinned/morphed primitive never reaches Stage 40 through RSP-6B/6C
 * anyway; this proves the boundary again at the point of mutation),
 * (2) the vertex domain, (3) NORMAL, (4) each selected TEXCOORD set in
 * ascending order. Reads accessor arrays only after every cheap
 * structural check for that accessor has passed.
 */
export function resolveGeometryAttributeInputs(
  primitive: Primitive,
  normal: NormalQuantizationPolicy,
  texcoord: TexcoordQuantizationPolicy,
): GeometryAttributeInputResolution {
  for (const semantic of primitive.listSemantics()) {
    const classification = classifyGeometryAttributeDomain(semantic);
    if (classification.kind === "NOT_ADMITTED" && classification.category === "SKIN_JOINTS_WEIGHTS") {
      return {
        kind: "ATTRIBUTE_DOMAIN_NOT_ADMITTED",
        category: "SKIN_JOINTS_WEIGHTS",
        semantic,
        reason: `the primitive carries ${semantic}; skinned geometry is out of scope for attribute quantization and every attribute is preserved untouched.`,
      };
    }
  }
  if (primitive.listTargets().length > 0) {
    return {
      kind: "ATTRIBUTE_DOMAIN_NOT_ADMITTED",
      category: "MORPH_TARGET",
      semantic: "MORPH_TARGETS",
      reason: `the primitive carries ${String(primitive.listTargets().length)} morph target(s); morphed geometry is out of scope for attribute quantization and every attribute is preserved untouched.`,
    };
  }

  const positionAccessor = primitive.getAttribute("POSITION");
  if (positionAccessor === null) {
    return { kind: "INVALID_REQUEST", reason: "the primitive has no POSITION accessor, so there is no vertex domain to quantize attributes over." };
  }
  const vertexCount = positionAccessor.getCount();

  let normals: NumericBuffer | undefined;
  if (normal.kind === "QUANTIZE") {
    const normalAccessor = primitive.getAttribute("NORMAL");
    if (normalAccessor === null) {
      return { kind: "ATTRIBUTE_UNAVAILABLE", semantic: "NORMAL", reason: "NORMAL quantization was requested but the primitive has no NORMAL accessor." };
    }
    const storageProblem = findFloat32StorageProblem(normalAccessor, "NORMAL", "VEC3");
    if (storageProblem !== undefined) {
      return storageProblem;
    }
    if (normalAccessor.getCount() !== vertexCount) {
      return { kind: "INVALID_REQUEST", reason: `NORMAL accessor count (${String(normalAccessor.getCount())}) does not equal the POSITION vertex count (${String(vertexCount)}).` };
    }
    const array = normalAccessor.getArray();
    if (array === null) {
      return { kind: "ATTRIBUTE_UNAVAILABLE", semantic: "NORMAL", reason: "the NORMAL accessor has no backing array." };
    }
    normals = array;
  }

  const texcoordSets: { readonly set: number; readonly values: NumericBuffer }[] = [];
  if (texcoord.kind === "QUANTIZE") {
    for (const set of texcoord.sets) {
      const semantic = `TEXCOORD_${String(set)}`;
      const accessor = primitive.getAttribute(semantic);
      if (accessor === null) {
        return { kind: "ATTRIBUTE_UNAVAILABLE", semantic, reason: `${semantic} quantization was requested but the primitive has no ${semantic} accessor.` };
      }
      const storageProblem = findFloat32StorageProblem(accessor, semantic, "VEC2");
      if (storageProblem !== undefined) {
        return storageProblem;
      }
      if (accessor.getCount() !== vertexCount) {
        return { kind: "INVALID_REQUEST", reason: `${semantic} accessor count (${String(accessor.getCount())}) does not equal the POSITION vertex count (${String(vertexCount)}).` };
      }
      const array = accessor.getArray();
      if (array === null) {
        return { kind: "ATTRIBUTE_UNAVAILABLE", semantic, reason: `the ${semantic} accessor has no backing array.` };
      }
      texcoordSets.push({ set, values: array });
    }
  }

  return { kind: "READY", vertexCount, normals, texcoordSets };
}

/** Clone/rebind ONE attribute: never mutates a possibly-shared accessor in place. */
function cloneAndRebindAttribute(primitive: Primitive, semantic: string, values: Float32Array): void {
  const original = primitive.getAttribute(semantic);
  if (original === null) {
    throw new Error(`geometry-attribute-adapter: primitive has no ${semantic} accessor; caller must not invoke this for a candidate that never resolved it.`);
  }
  // `Property#clone()` returns an independent Accessor with its own
  // copied backing array; the candidate's values are written onto that
  // clone through an independent defensive copy (never the candidate's
  // own owned buffer reference), and ONLY `primitive` is rebound to it.
  const cloned = original.clone().setArray(new Float32Array(values));
  primitive.setAttribute(semantic, cloned);
  const remainingRealConsumers = original.listParents().filter((parent) => !(parent instanceof Root));
  if (remainingRealConsumers.length === 0) {
    original.dispose();
  }
}

/**
 * Applies a generated `GeometryAttributeCandidate` onto `primitive`:
 * NORMAL (when the candidate quantized it) and every quantized TEXCOORD_n
 * are cloned/rebound; every other accessor is left exactly as it was.
 */
export function applyGeometryAttributeCandidateToPrimitive(primitive: Primitive, candidate: GeometryAttributeCandidate): void {
  if (candidate.normal !== undefined) {
    cloneAndRebindAttribute(primitive, "NORMAL", candidate.normal.values);
  }
  for (const entry of candidate.texcoordSets) {
    cloneAndRebindAttribute(primitive, `TEXCOORD_${String(entry.set)}`, entry.values);
  }
}
