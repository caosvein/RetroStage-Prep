/**
 * RSP-5 prompt §6 step 5 ("glTF-Transform read-only inspection
 * integration"): the worker-thread module that runs `@gltf-transform/core`
 * over already-admitted bytes and projects the result into
 * `@retrostage-prep/inspection`'s plain-data entry types.
 *
 * SECURITY / SAFETY DISCIPLINE (mirrors `validator-worker.ts`'s own):
 *
 * - This module NEVER touches the filesystem and NEVER performs network
 *   I/O. `NodeIO` is constructed and used ONLY through
 *   {@link PlatformIO.readJSON}/{@link PlatformIO.readBinary} -- both pure
 *   in-memory conversions (verified against `@gltf-transform/core`'s own
 *   type declarations: neither method calls the abstract `readURI`/
 *   `resolve`/`dirname` hooks that `NodeIO.read()`/`readAsJSON()` use for
 *   disk/network access). `NodeIO.read()`, `.readAsJSON()`, and
 *   `.setAllowNetwork()` are never called anywhere in this module.
 * - `registerDependencies({})` is called with a literally empty object:
 *   zero codec dependencies (no Draco, no meshoptimizer, no Basis/KTX2
 *   decoder) are ever admitted, per the standing RSP-5 prohibition.
 * - `registerExtensions(...)` registers exactly the four read-only,
 *   zero-decoder, zero-codec extension classes CORR1 admits --
 *   `KHRLightsPunctual`, `KHRMaterialsUnlit`,
 *   `KHRMaterialsPBRSpecularGlossiness`, `KHRTextureTransform` -- never
 *   Draco/meshopt/Basis-KTX2 or any other codec-backed class. See
 *   "EXTENSION HANDLING" below.
 * - Every byte this worker reads is already in its job payload, supplied
 *   by trusted host code (`gltf-transform-job.ts`), which itself only
 *   ever hands over bytes already admitted by `preflight.ts`'s bounded
 *   read and (for a `.gltf` root) `resource-graph.ts`'s governed,
 *   containment-checked resource resolution -- exactly
 *   `validator-worker.ts`'s own trust boundary.
 * - The live `Document`/`Property` object graph gltf-transform builds is
 *   entirely local to this worker's handler closure: it is read once,
 *   projected into plain, `@retrostage-prep/inspection`-shaped data (which
 *   IS structured-clone-compatible -- frozen objects of strings/numbers/
 *   booleans/plain nested objects only, never a class instance), and never
 *   stored anywhere this worker keeps alive or returned across the worker
 *   boundary. Once the handler returns, nothing keeps the `Document` (or
 *   any `Property` within it) reachable, so it becomes ordinary garbage --
 *   there is no `Document.dispose()` in this library's API (only
 *   individual `Property`-level `.dispose()`, meaningful for edits this
 *   worker never performs) for this module to call.
 *
 * EXTENSION HANDLING (CORR1-C correction, 2026-09-18, extended by a
 * further CORR1 correction the same day -- see "KHR_texture_transform"
 * below): this worker now registers exactly FOUR
 * `@gltf-transform/extensions` classes via `io.registerExtensions([...])`:
 * `KHRLightsPunctual`, `KHRMaterialsUnlit`,
 * `KHRMaterialsPBRSpecularGlossiness`, `KHRTextureTransform`. Each is a
 * plain-data, read-only extension with no codec/native/WASM/network
 * dependency (verified directly against their installed source: `Light`
 * is a marker `ExtensionProperty` carrying only numbers/strings/a fixed
 * three-value type enum; `Unlit` is an empty marker with no fields at
 * all; `PBRSpecularGlossiness` carries only numbers/vectors and optional
 * `TextureInfo` references its own `preread` resolves the same way core's
 * baseline material reading already resolves every other texture
 * reference, not a new capability; `Transform`, `KHRTextureTransform`'s
 * one `ExtensionProperty`, carries only numbers/a fixed-length vec2 pair/
 * an optional integer -- see "KHR_texture_transform" below). Registering
 * these four is also what makes a source that declares one of them in
 * `extensionsRequired` read successfully instead of hitting
 * `BLOCKED_MISSING_REQUIRED_EXTENSION` for an extension this worker
 * actually understands -- see `extension-gate.ts`'s own doc comment for
 * the SUPPORTED-implies-registered invariant this list must stay in
 * lockstep with by hand.
 *
 * Nothing else is registered. Verified directly against
 * `@gltf-transform/core`'s compiled reader (`dist/index.js`): a source
 * declaring an extension in `extensionsRequired` that has no registered
 * extension class causes `PlatformIO.readJSON`/`readBinary` to reject with
 * a clean `Error("Missing required extension, \"<name>\".")` --  exactly
 * the "unsupported required extension fails visibly" behavior RSP-5
 * requires, caught below and reported as `BLOCKED_MISSING_REQUIRED_EXTENSION`
 * rather than an opaque worker crash. A source declaring an extension only
 * in `extensionsUsed` (not required) does NOT fail: glTF-Transform silently
 * skips constructing that extension's data (only a host-invisible internal
 * logger warning), and the read otherwise succeeds. This worker therefore
 * never registers any of `@gltf-transform/extensions`' codec-backed
 * classes (`KHRDracoMeshCompression`, `EXTMeshoptCompression`,
 * `EXTTextureAVIF`/`WebP`, `KHRTextureBasisu`) -- keeping the registered
 * set to exactly the four names above is the single most direct way to
 * guarantee none of this milestone's "no codec/native/WASM admission"
 * prohibition can be violated by a future accidental registration.
 *
 * Data extraction still deliberately avoids `Texture`/`Image` object-model
 * traversal (`Root.listTextures()`'s own index-correspondence ambiguity --
 * empirically confirmed: a fixture with 3 declared `textures[]`, two
 * sharing one declared `source` image, produced `Root.listTextures().length
 * === 2`, and `Root.listImages()` does not even exist as a method on the
 * installed `@gltf-transform/core` version's `Root` class). CORR1's
 * textures/images population correction (2026-09-19) populates
 * `textures`/`images`/`InspectionMaterialEntry.textureSlots` WITHOUT
 * lifting this avoidance: `buildTextures`/`buildImages`/
 * `buildMaterialTextureSlots` below all read `gltfJson.textures[]`/
 * `gltfJson.images[]`/each material's raw declared texture-slot `.index`
 * directly, by true declared array position, never through
 * `Root.listTextures()`/a nonexistent `listImages()` -- see those three
 * functions' own doc comments for the full rationale, including how
 * texture/image sharing (RSP-5 prompt Part I §18-19) falls out for free
 * from reading the same declared index twice, with no dedup logic of this
 * worker's own required. Material model classification
 * (`KHR_materials_unlit`/`pbrSpecularGlossiness`) is likewise read from
 * the already-parsed raw declared JSON (`classifyMaterialModel` below),
 * exactly as before CORR1-C -- registering the two material extension
 * classes only serves the required-extension-gate reason above, their
 * data is not re-derived from the object model. Punctual lights ARE
 * read through the registered `KHRLightsPunctual` object model
 * (`node.getExtension<Light>(...)`), because lights attach to `Node`
 * (already walked in exact declared order below, with no dedup/ordering
 * ambiguity), never to `Texture`/`Image` -- see `buildLights` below for
 * how each `Light` object is bound back to its own true declared
 * `extensions.KHR_lights_punctual.lights[]` index via the same node's raw
 * declared JSON, never a guessed or re-derived one.
 *
 * `KHR_texture_transform` (CORR1 correction, 2026-09-18, registered here
 * for the first time) is the one deliberate exception to "avoids
 * `Texture`/`Image` object-model traversal" above: verified directly
 * against `@gltf-transform/extensions`' installed source
 * (`khr-texture-transform/texture-transform.ts`/`transform.ts`), the
 * `Transform` `ExtensionProperty` this extension defines attaches to
 * `TextureInfo` (`parentTypes: [PropertyType.TEXTURE_INFO]`), never to
 * `Texture`/`Image` -- so reading it has no dependency on
 * `Root.listTextures()`'s index-correspondence ambiguity at all.
 * `buildMaterialTextureTransforms` below reads each of a `Material`'s
 * five standard `TextureInfo` slots (`getBaseColorTextureInfo()` /
 * `getMetallicRoughnessTextureInfo()` / `getNormalTextureInfo()` /
 * `getOcclusionTextureInfo()` / `getEmissiveTextureInfo()`) directly
 * through the object model and, for each one present,
 * `textureInfo.getExtension<Transform>("KHR_texture_transform")`; when a
 * `Transform` is attached, its `getOffset()`/`getRotation()`/`getScale()`/
 * `getTexCoord()` getters (all pure, already-parsed numeric/vec2 reads --
 * verified against the same installed source, no lazy resolution, no
 * decoder) are projected into a bounded, Prep-owned
 * `InspectionMaterialTextureTransformEntry` keyed ONLY by the standard
 * slot name (`InspectionMaterialTextureSlot`), never by `textureId` --
 * see `extension-gate.ts`'s own doc comment for why this is a NEW,
 * independent field (`InspectionMaterialEntry.textureTransforms`) rather
 * than the pre-existing, `textureId`-dependent
 * `InspectionMaterialTextureSlotEntry.textureTransform` field. A material
 * with no `KHR_texture_transform` extension on any of its texture slots
 * projects an empty `textureTransforms` array -- never fabricated.
 *
 * `textures`/`images` are now populated (CORR1's textures/images
 * population correction, 2026-09-19) -- see `buildTextures`/`buildImages`
 * below and `gltf-transform-worker-protocol.ts`'s own, now-updated doc
 * comment (`GltfTransformProjectionData`) for what remains genuinely
 * undeterminable (`dimensions`/`hasAlpha`, which need real image
 * decoding this worker still never performs) versus what is populated.
 */

import { NodeIO } from "@gltf-transform/core";
import type {
  Animation,
  AnimationChannel,
  AnimationSampler,
  Camera,
  Document,
  GLTF,
  Material,
  Mesh,
  Node,
  Primitive,
  Skin,
  TextureInfo,
} from "@gltf-transform/core";
import { KHRLightsPunctual, KHRMaterialsPBRSpecularGlossiness, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRTextureTransform } from "@gltf-transform/extensions";
import type { Light, Specular, Transform } from "@gltf-transform/extensions";

import type { PreservationFeature } from "@retrostage-prep/asset-semantics";
import {
  createCameraStructuralLocator,
  createConfidenceTagged,
  createImageStructuralLocator,
  createInspectionAnimationChannelEntry,
  createInspectionAnimationClipEntry,
  createInspectionAnimationSamplerEntry,
  createInspectionAttributeEvidence,
  createInspectionBoundsEvidence,
  createInspectionCameraEntry,
  createInspectionImageEntry,
  createInspectionLightEntry,
  createInspectionMaterialEntry,
  createInspectionMaterialSpecularEvidence,
  createInspectionMaterialTextureSlotEntry,
  createInspectionMaterialTextureTransformEntry,
  createInspectionMeshEntry,
  createInspectionNodeEntry,
  createInspectionPreservationCoverage,
  createInspectionPrimitiveEntry,
  createInspectionSceneEntry,
  createInspectionSceneGraph,
  createInspectionSkinEntry,
  createInspectionTextureEntry,
  createInspectionTextureTransformEvidence,
  createMaterialStructuralLocator,
  createMeshStructuralLocator,
  createNodeStructuralLocator,
  createPrimitiveStructuralLocator,
  createSkinStructuralLocator,
  createTextureStructuralLocator,
  isInspectionAccessorType,
  isTriangleFamilyPrimitiveMode,
  type ConfidenceTagged,
  type EvidenceConfidence,
  type InspectionAccessorComponentType,
  type InspectionAnimationTargetPath,
  type InspectionBoundsQualifier,
  type InspectionCameraType,
  type InspectionStructuralLocator,
  type InspectionLightType,
  type InspectionMaterialModel,
  type InspectionMaterialTextureSlot,
  type InspectionNodeTransform,
  type InspectionPrimitiveMode,
  type InspectionSamplerMagFilter,
  type InspectionSamplerMinFilter,
  type InspectionSamplerWrapMode,
} from "@retrostage-prep/inspection";
import { runProcessingWorker } from "@retrostage-prep/processing-jobs";
import {
  analyzeGeometrySemantics,
  buildGeometryAnalysisInputsFromInspectionResult,
  type GeometryAnalysisInput,
  type GeometryAnalysisResourceBudget,
  type GeometryInspectionSource,
  type GeometryPrimitiveGeometry,
} from "@retrostage-prep/geometry";

import {
  isGltfTransformWorkerPayload,
  type GeometryAnalysisBudgetWire,
  type GltfTransformProjectionData,
  type GltfTransformProjectionDiagnostic,
  type GltfTransformWorkerResult,
  type PrimitiveGeometrySemanticsEntry,
} from "./gltf-transform-worker-protocol.ts";
import { INSPECTION_SUPPORTED_EXTENSION_NAMES } from "./extension-gate.ts";
import { glbJsonDocument } from "./glb-json-document.ts";
import { parseBoundedImageHeaderDimensions } from "./image-header-dimensions.ts";

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** RSP-5 correction §3: shape guard for a bounded-header-parsed image dimensions value, used only to satisfy createConfidenceTagged's runtime shape check before it is attached to an InspectionImageEntry. */
function isPlainDimensionsValue(value: unknown): value is { width: number; height: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { width?: unknown }).width === "number" &&
    typeof (value as { height?: unknown }).height === "number"
  );
}

function rawArrayAt(gltfJson: Record<string, unknown>, field: string, index: number): Record<string, unknown> | undefined {
  const arr = gltfJson[field];
  if (!Array.isArray(arr)) {
    return undefined;
  }
  const entry: unknown = arr[index];
  return isPlainRecord(entry) ? entry : undefined;
}

/** The declared length of `gltfJson[field]` when it is an array, else 0 -- a structural fact about the declared source (mirrors `materialCount`/`meshCount`'s own "length of the populated array" semantics for every OTHER declared array in this worker's output, since `buildTextures` always produces exactly one entry per declared `textures[]` index). Used for `counts.textureCount`/`counts.imageCount`, which intentionally reports the true declared count even where `buildImages` itself omits an individual uncharacterizable image from its returned array (that gap is disclosed per-image via `GLTF_TRANSFORM:IMAGE_NOT_CHARACTERIZED`, not by silently under-reporting how many images this source declares). */
function declaredArrayLength(gltfJson: Record<string, unknown>, field: string): number {
  const arr = gltfJson[field];
  return Array.isArray(arr) ? arr.length : 0;
}

function mustGet<T>(arr: readonly T[], index: number): T {
  const value = arr[index];
  if (value === undefined) {
    throw new Error(`gltf-transform-worker: internal index ${String(index)} out of bounds (length ${String(arr.length)}).`);
  }
  return value;
}

const REQUIRED_EXTENSION_MISSING_PATTERN = /^Missing required extension, "(.+)"\.$/;

// Numeric literals match the glTF 2.0 spec's fixed accessor.componentType
// WebGL enum values directly (never re-derived from
// `Accessor.ComponentType`'s own `Record<string, ...>` static lookup object,
// whose index-signature shape makes every property access
// `AccessorComponentType | undefined` under this project's
// `noUncheckedIndexedAccess` -- these are stable, spec-fixed constants, not
// runtime-discovered values).
const COMPONENT_TYPE_NAMES = new Map<number, InspectionAccessorComponentType>([
  [5120, "BYTE"],
  [5121, "UNSIGNED_BYTE"],
  [5122, "SHORT"],
  [5123, "UNSIGNED_SHORT"],
  [5125, "UNSIGNED_INT"],
  [5126, "FLOAT"],
]);

// Same rationale as COMPONENT_TYPE_NAMES above: stable glTF 2.0 spec
// primitive.mode integer values, not re-derived from `Primitive.Mode`'s
// own index-signature-shaped static lookup object.
const PRIMITIVE_MODE_NAMES = new Map<number, InspectionPrimitiveMode>([
  [0, "POINTS"],
  [1, "LINES"],
  [2, "LINE_LOOP"],
  [3, "LINE_STRIP"],
  [4, "TRIANGLES"],
  [5, "TRIANGLE_STRIP"],
  [6, "TRIANGLE_FAN"],
]);

const CAMERA_TYPE_NAMES: Readonly<Record<string, InspectionCameraType>> = {
  perspective: "PERSPECTIVE",
  orthographic: "ORTHOGRAPHIC",
};

// glTF 2.0 spec's own fixed WebGL enum values for sampler.magFilter/
// minFilter/wrapS/wrapT -- same rationale as COMPONENT_TYPE_NAMES/
// PRIMITIVE_MODE_NAMES above: stable spec constants, read directly from
// raw declared JSON (gltfJson.samplers[]), never through glTF-Transform's
// Texture/Image object model (see this module's own "Data extraction
// still deliberately avoids Texture/Image object-model traversal" doc
// comment, and buildTextures/buildImages below for why raw-JSON reads are
// what make textures[]/images[] population safe at all).
const SAMPLER_MAG_FILTER_NAMES = new Map<number, InspectionSamplerMagFilter>([
  [9728, "NEAREST"],
  [9729, "LINEAR"],
]);
const SAMPLER_MIN_FILTER_NAMES = new Map<number, InspectionSamplerMinFilter>([
  [9728, "NEAREST"],
  [9729, "LINEAR"],
  [9984, "NEAREST_MIPMAP_NEAREST"],
  [9985, "LINEAR_MIPMAP_NEAREST"],
  [9986, "NEAREST_MIPMAP_LINEAR"],
  [9987, "LINEAR_MIPMAP_LINEAR"],
]);
const SAMPLER_WRAP_MODE_NAMES = new Map<number, InspectionSamplerWrapMode>([
  [33071, "CLAMP_TO_EDGE"],
  [33648, "MIRRORED_REPEAT"],
  [10497, "REPEAT"],
]);
/** glTF 2.0 spec's own explicit default for sampler.wrapS/wrapT when a texture declares no sampler at all, or its sampler omits wrapS/wrapT -- REPEAT, GL enum 10497. This is the spec's own mandated rendering behavior, not a guess: filling it in is not fabrication the way an unknowable value would be. magFilter/minFilter have NO spec-mandated default (left to the renderer) and are therefore left `undefined`, never defaulted, when absent. */
const DEFAULT_SAMPLER_WRAP_MODE_GL = 10497;

const KNOWN_IMAGE_MIME_TYPES_BY_EXTENSION: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ktx2": "image/ktx2",
};

/** Infers a MIME type from a declared image URI's file extension -- DECLARED_ONLY confidence (the source's own declared URI text, no independent confirmation) -- used only as a last resort when the source declares neither `images[].mimeType` nor a `data:` URI's own embedded media type. */
function inferMimeTypeFromUriExtension(uri: string): string | undefined {
  const withoutQueryOrFragment = (uri.split(/[?#]/)[0] ?? uri).toLowerCase();
  const dotIndex = withoutQueryOrFragment.lastIndexOf(".");
  if (dotIndex < 0) {
    return undefined;
  }
  return KNOWN_IMAGE_MIME_TYPES_BY_EXTENSION[withoutQueryOrFragment.slice(dotIndex)];
}

const DATA_URI_PATTERN = /^data:([^;,]+)(?:;charset=[^;,]+)?;base64,([\s\S]*)$/i;

/** Parses a `data:` URI's own embedded media type, its REAL decoded byte length (an exact measurement -- `Buffer.from(base64, "base64").length` after decoding, never approximated from the base64 text's own character count, which overcounts by the base64 padding/encoding ratio), and the decoded bytes themselves (RSP-5 correction §3: threaded onward for bounded header-only dimension parsing -- image-header-dimensions.ts -- never for full pixel decoding). Returns `undefined` for a non-base64 or otherwise malformed `data:` URI (never throws). */
function parseDataUriMimeAndByteLength(
  uri: string,
): { readonly mimeType: string; readonly byteLength: number; readonly bytes: Uint8Array } | undefined {
  const match = DATA_URI_PATTERN.exec(uri);
  if (!match) {
    return undefined;
  }
  const mimeType = mustGet(match, 1);
  const base64 = mustGet(match, 2);
  const bytes = Buffer.from(base64, "base64");
  return { mimeType, byteLength: bytes.length, bytes };
}

const ANIMATION_TARGET_PATH_VALUES: readonly InspectionAnimationTargetPath[] = ["translation", "rotation", "scale", "weights"];
function isKnownAnimationTargetPath(value: string | null): value is InspectionAnimationTargetPath {
  return value !== null && (ANIMATION_TARGET_PATH_VALUES as readonly string[]).includes(value);
}

function declaredExtensionNames(gltfJson: Record<string, unknown>, field: "extensionsUsed" | "extensionsRequired"): readonly string[] {
  const value = gltfJson[field];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** The declared `extensions.KHR_lights_punctual.light` index a raw declared node JSON object points at, or `undefined` if the node declares no light -- read directly from raw JSON (never re-derived from object-model discovery order) so a `Light` ExtensionProperty can be bound back to its own TRUE declared `extensions.KHR_lights_punctual.lights[]` array position. See `buildLights` below. */
function rawNodeLightIndex(rawNode: Record<string, unknown> | undefined): number | undefined {
  const extensions = rawNode?.extensions;
  if (!isPlainRecord(extensions)) {
    return undefined;
  }
  const lightsPunctual = extensions[KHRLightsPunctual.EXTENSION_NAME];
  if (!isPlainRecord(lightsPunctual)) {
    return undefined;
  }
  const lightIndex = lightsPunctual.light;
  return typeof lightIndex === "number" && Number.isInteger(lightIndex) && lightIndex >= 0 ? lightIndex : undefined;
}

const LIGHT_TYPE_NAMES: Readonly<Record<string, InspectionLightType>> = {
  point: "POINT",
  spot: "SPOT",
  directional: "DIRECTIONAL",
};

/** Reads a material's `model` directly from raw declared JSON (never from glTF-Transform's object model, which cannot see unregistered extensions) -- see this module's "EXTENSION HANDLING" doc comment. */
function classifyMaterialModel(rawMaterial: Record<string, unknown> | undefined): InspectionMaterialModel {
  const extensions = rawMaterial?.extensions;
  if (isPlainRecord(extensions)) {
    if ("KHR_materials_unlit" in extensions) {
      return "UNLIT";
    }
    if ("KHR_materials_pbrSpecularGlossiness" in extensions) {
      return "PBR_SPECULAR_GLOSSINESS";
    }
  }
  return "PBR_METALLIC_ROUGHNESS";
}

function extractNodeTransform(rawNode: Record<string, unknown> | undefined, node: Node): InspectionNodeTransform {
  const matrixRaw = rawNode?.matrix;
  if (Array.isArray(matrixRaw) && matrixRaw.length === 16 && matrixRaw.every((v): v is number => typeof v === "number" && Number.isFinite(v))) {
    return { kind: "MATRIX", matrix: Object.freeze([...matrixRaw]) };
  }
  if (rawNode && ("translation" in rawNode || "rotation" in rawNode || "scale" in rawNode)) {
    const t = node.getTranslation();
    const r = node.getRotation();
    const s = node.getScale();
    return {
      kind: "TRS",
      translation: [t[0], t[1], t[2]],
      rotation: [r[0], r[1], r[2], r[3]],
      scale: [s[0], s[1], s[2]],
    };
  }
  return { kind: "IDENTITY" };
}

interface SceneGraphBuild {
  readonly sceneGraph: ReturnType<typeof createInspectionSceneGraph>;
  readonly nodeIds: readonly InspectionStructuralLocator[];
  readonly meshIndexOf: Map<Mesh, number>;
  readonly skinIndexOf: Map<Skin, number>;
  readonly cameraIndexOf: Map<Camera, number>;
  readonly skinnedMeshes: ReadonlySet<Mesh>;
  readonly instancedMeshCount: number;
  readonly skinnedMeshNodeIdsBySkinIndex: ReadonlyMap<number, readonly InspectionStructuralLocator[]>;
  readonly cameraNodeIdsByCameraIndex: ReadonlyMap<number, readonly InspectionStructuralLocator[]>;
  readonly lightIndexOf: ReadonlyMap<Light, number>;
  readonly lightNodeIdsByLightIndex: ReadonlyMap<number, readonly InspectionStructuralLocator[]>;
  readonly anyExtras: boolean;
}

function buildSceneGraph(document: Document, sourceGraphHash: string, gltfJson: Record<string, unknown>): SceneGraphBuild {
  const root = document.getRoot();
  const allNodes = root.listNodes();
  const meshes = root.listMeshes();
  const skins = root.listSkins();
  const cameras = root.listCameras();
  const scenes = root.listScenes();
  const defaultScene = root.getDefaultScene();

  const meshIndexOf = new Map<Mesh, number>();
  meshes.forEach((mesh, index) => meshIndexOf.set(mesh, index));
  const skinIndexOf = new Map<Skin, number>();
  skins.forEach((skin, index) => skinIndexOf.set(skin, index));
  const cameraIndexOf = new Map<Camera, number>();
  cameras.forEach((camera, index) => cameraIndexOf.set(camera, index));
  const nodeIndexOf = new Map<Node, number>();
  allNodes.forEach((node, index) => nodeIndexOf.set(node, index));

  const nodeIds = allNodes.map((_node, index) => createNodeStructuralLocator(sourceGraphHash, index));

  const meshInstanceCounts = new Map<Mesh, number>();
  const skinnedMeshes = new Set<Mesh>();
  const skinnedMeshNodeIdsBySkinIndex = new Map<number, InspectionStructuralLocator[]>();
  const cameraNodeIdsByCameraIndex = new Map<number, InspectionStructuralLocator[]>();
  const lightIndexOf = new Map<Light, number>();
  const lightNodeIdsByLightIndex = new Map<number, InspectionStructuralLocator[]>();
  let anyExtras = Object.keys(root.getExtras()).length > 0;

  const nodeEntries = allNodes.map((node, index) => {
    if (Object.keys(node.getExtras()).length > 0) {
      anyExtras = true;
    }
    const rawNode = rawArrayAt(gltfJson, "nodes", index);
    const transform = extractNodeTransform(rawNode, node);
    const parent = node.getParentNode();
    const parentIndex = parent ? nodeIndexOf.get(parent) : undefined;
    const childNodeIds = node
      .listChildren()
      .map((child) => nodeIndexOf.get(child))
      .filter((childIndex): childIndex is number => childIndex !== undefined)
      .map((childIndex) => mustGet(nodeIds, childIndex));
    const mesh = node.getMesh();
    const skin = node.getSkin();
    const camera = node.getCamera();
    const name = node.getName();

    if (mesh) {
      meshInstanceCounts.set(mesh, (meshInstanceCounts.get(mesh) ?? 0) + 1);
      if (skin) {
        skinnedMeshes.add(mesh);
      }
    }
    if (skin) {
      const skinIndex = skinIndexOf.get(skin);
      if (skinIndex !== undefined) {
        const list = skinnedMeshNodeIdsBySkinIndex.get(skinIndex) ?? [];
        list.push(mustGet(nodeIds, index));
        skinnedMeshNodeIdsBySkinIndex.set(skinIndex, list);
      }
    }
    if (camera) {
      const cameraIndex = cameraIndexOf.get(camera);
      if (cameraIndex !== undefined) {
        const list = cameraNodeIdsByCameraIndex.get(cameraIndex) ?? [];
        list.push(mustGet(nodeIds, index));
        cameraNodeIdsByCameraIndex.set(cameraIndex, list);
      }
    }
    const light = node.getExtension<Light>(KHRLightsPunctual.EXTENSION_NAME);
    if (light) {
      const rawLightIndex = rawNodeLightIndex(rawNode);
      if (rawLightIndex !== undefined && !lightIndexOf.has(light)) {
        lightIndexOf.set(light, rawLightIndex);
      }
      const resolvedLightIndex = lightIndexOf.get(light);
      if (resolvedLightIndex !== undefined) {
        const list = lightNodeIdsByLightIndex.get(resolvedLightIndex) ?? [];
        list.push(mustGet(nodeIds, index));
        lightNodeIdsByLightIndex.set(resolvedLightIndex, list);
      }
    }

    const meshId = mesh ? createMeshStructuralLocator(sourceGraphHash, mustGet2(meshIndexOf, mesh)) : undefined;
    const skinId = skin ? createSkinStructuralLocator(sourceGraphHash, mustGet2(skinIndexOf, skin)) : undefined;
    const cameraId = camera ? createCameraStructuralLocator(sourceGraphHash, mustGet2(cameraIndexOf, camera)) : undefined;

    return createInspectionNodeEntry({
      sourceGraphHash,
      nodeIndex: index,
      ...(name.length > 0 ? { name } : {}),
      ...(parentIndex !== undefined ? { parentNodeId: mustGet(nodeIds, parentIndex) } : {}),
      childNodeIds,
      transform,
      ...(meshId ? { meshId } : {}),
      ...(skinId ? { skinId } : {}),
      ...(cameraId ? { cameraId } : {}),
    });
  });

  const sceneEntries = scenes.map((scene, sceneIndex) => {
    const name = scene.getName();
    const rootNodeIds = scene
      .listChildren()
      .map((child) => nodeIndexOf.get(child))
      .filter((childIndex): childIndex is number => childIndex !== undefined)
      .map((childIndex) => mustGet(nodeIds, childIndex));
    return createInspectionSceneEntry({
      sceneIndex,
      ...(name.length > 0 ? { name } : {}),
      rootNodeIds,
    });
  });

  const defaultSceneIndex = defaultScene ? scenes.indexOf(defaultScene) : -1;

  const instancedMeshCount = [...meshInstanceCounts.values()].filter((count) => count > 1).length;

  return {
    sceneGraph: createInspectionSceneGraph({
      ...(defaultSceneIndex >= 0 ? { defaultSceneIndex } : {}),
      scenes: sceneEntries,
      nodes: nodeEntries,
    }),
    nodeIds,
    meshIndexOf,
    skinIndexOf,
    cameraIndexOf,
    skinnedMeshes,
    instancedMeshCount,
    skinnedMeshNodeIdsBySkinIndex,
    cameraNodeIdsByCameraIndex,
    lightIndexOf,
    lightNodeIdsByLightIndex,
    anyExtras,
  };
}

function mustGet2<K extends object, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) {
    throw new Error("gltf-transform-worker: internal object->index map lookup failed unexpectedly.");
  }
  return value;
}

function extractPrimitiveAttributes(primitive: Primitive): ReturnType<typeof createInspectionAttributeEvidence>[] {
  const semantics = primitive.listSemantics();
  const out: ReturnType<typeof createInspectionAttributeEvidence>[] = [];
  for (const semantic of semantics) {
    const accessor = primitive.getAttribute(semantic);
    if (!accessor) {
      continue;
    }
    const componentTypeName = COMPONENT_TYPE_NAMES.get(accessor.getComponentType());
    if (componentTypeName === undefined) {
      continue;
    }
    const accessorType = accessor.getType();
    if (!isInspectionAccessorType(accessorType)) {
      continue;
    }
    out.push(
      createInspectionAttributeEvidence({
        semantic,
        componentType: componentTypeName,
        accessorType,
        count: accessor.getCount(),
        normalized: accessor.getNormalized(),
        sparse: accessor.getSparse(),
      }),
    );
  }
  return out;
}

function buildMeshes(document: Document, sourceGraphHash: string, skinnedMeshes: ReadonlySet<Mesh>): ReturnType<typeof createInspectionMeshEntry>[] {
  const meshes = document.getRoot().listMeshes();
  return meshes.map((mesh, meshIndex) => {
    const name = mesh.getName();
    const primitives = mesh.listPrimitives().map((primitive, primitiveIndex) => {
      const modeNumber = primitive.getMode();
      const mode = PRIMITIVE_MODE_NAMES.get(modeNumber) ?? "TRIANGLES";
      const indices = primitive.getIndices();
      const positionAccessor = primitive.getAttribute("POSITION");
      const indexed = indices !== null;
      const vertexRawCount = positionAccessor ? positionAccessor.getCount() : 0;
      const vertexCount: ConfidenceTagged<number> = { value: vertexRawCount, confidence: "VALIDATED" };

      let triangleCount: ConfidenceTagged<number> | undefined;
      if (isTriangleFamilyPrimitiveMode(mode)) {
        const elementCount = indexed && indices ? indices.getCount() : vertexRawCount;
        const triangles = mode === "TRIANGLES" ? Math.floor(elementCount / 3) : Math.max(elementCount - 2, 0);
        triangleCount = { value: triangles, confidence: "VALIDATED" };
      }

      const attributes = extractPrimitiveAttributes(primitive);
      const material = primitive.getMaterial();
      const materialIndex = material ? document.getRoot().listMaterials().indexOf(material) : -1;
      const morphTargetCount = primitive.listTargets().length;

      let bounds: ReturnType<typeof createInspectionBoundsEvidence> | undefined;
      if (positionAccessor) {
        const min = positionAccessor.getMin([]);
        const max = positionAccessor.getMax([]);
        if (min.length > 0 && max.length > 0) {
          const qualifier: InspectionBoundsQualifier = morphTargetCount > 0 || skinnedMeshes.has(mesh) ? "BIND_POSE" : "STATIC";
          bounds = createInspectionBoundsEvidence({ min, max, qualifier, source: "VALIDATED" });
        }
      }

      return createInspectionPrimitiveEntry({
        sourceGraphHash,
        meshIndex,
        primitiveIndex,
        mode,
        indexed,
        vertexCount,
        ...(triangleCount ? { triangleCount } : {}),
        attributes,
        ...(materialIndex >= 0 ? { materialId: createMaterialStructuralLocator(sourceGraphHash, materialIndex) } : {}),
        morphTargetCount,
        ...(bounds ? { bounds } : {}),
      });
    });

    return createInspectionMeshEntry({
      sourceGraphHash,
      meshIndex,
      ...(name.length > 0 ? { name } : {}),
      primitives,
    });
  });
}

/**
 * CORR1 (2026-09-18): the exact five standard `TextureInfo` slots a
 * `Material` exposes, paired with the `InspectionMaterialTextureSlot`
 * name each one corresponds to -- see this module's own doc comment
 * ("KHR_texture_transform") for why reading `KHR_texture_transform` data
 * through these getters is safe (unlike `Texture`/`Image` traversal).
 */
/**
 * CORR1's textures/images population correction (2026-09-19, closing the
 * "textures/images index-alignment gap" this worker's own doc comment
 * and `gltf-transform-worker-protocol.ts`'s `GltfTransformProjectionData`
 * doc comment previously disclosed): reads `gltfJson.textures[]` directly
 * by declared array index -- exactly the fix both of those doc comments
 * already named ("reading gltfJson.textures/gltfJson.images directly,
 * not Root.listTextures()") -- never through glTF-Transform's merged
 * `Texture` object model. This has ZERO dependency on
 * `Root.listTextures()`'s own index-correspondence/deduplication
 * ambiguity: verified empirically (a real worker run against a source
 * whose declared `textures[]` had 3 entries, two of which shared the same
 * `source` image, showed `Root.listTextures().length === 2`, not 3 --
 * glTF-Transform deduplicates by image identity, discarding the
 * distinctness of the two declared texture entries that shared an image
 * entirely) -- this function never calls `listTextures()` at all, so that
 * ambiguity never enters its output. `InspectionTextureEntry.textureId`
 * is `createTextureStructuralLocator(sourceGraphHash, textureIndex)` for
 * `textureIndex` taken directly from `Array.prototype.map`'s own index
 * over the declared array -- the true declared position, never a
 * re-derived or guessed one. Two texture entries that share the same
 * declared `source` naturally get the same `imageId` (no dedup logic of
 * this function's own is needed for that -- it falls out directly from
 * both reading the same declared index), satisfying RSP-5 prompt
 * §18-19's "sharing" requirement for texture/image identity.
 */
function buildTextures(gltfJson: Record<string, unknown>, sourceGraphHash: string): ReturnType<typeof createInspectionTextureEntry>[] {
  const rawTextures = gltfJson.textures;
  if (!Array.isArray(rawTextures)) {
    return [];
  }
  return rawTextures.map((_, textureIndex) => {
    const rawTexture = rawArrayAt(gltfJson, "textures", textureIndex);
    const sourceImageIndex = rawTexture?.source;
    const imageId =
      typeof sourceImageIndex === "number" && Number.isInteger(sourceImageIndex) && sourceImageIndex >= 0
        ? createImageStructuralLocator(sourceGraphHash, sourceImageIndex)
        : undefined;

    const samplerIndex = rawTexture?.sampler;
    const rawSampler =
      typeof samplerIndex === "number" && Number.isInteger(samplerIndex) && samplerIndex >= 0
        ? rawArrayAt(gltfJson, "samplers", samplerIndex)
        : undefined;
    const magFilterRaw = rawSampler?.magFilter;
    const minFilterRaw = rawSampler?.minFilter;
    const magFilter = typeof magFilterRaw === "number" ? SAMPLER_MAG_FILTER_NAMES.get(magFilterRaw) : undefined;
    const minFilter = typeof minFilterRaw === "number" ? SAMPLER_MIN_FILTER_NAMES.get(minFilterRaw) : undefined;
    const wrapSRaw = typeof rawSampler?.wrapS === "number" ? rawSampler.wrapS : DEFAULT_SAMPLER_WRAP_MODE_GL;
    const wrapTRaw = typeof rawSampler?.wrapT === "number" ? rawSampler.wrapT : DEFAULT_SAMPLER_WRAP_MODE_GL;
    const wrapS = SAMPLER_WRAP_MODE_NAMES.get(wrapSRaw);
    const wrapT = SAMPLER_WRAP_MODE_NAMES.get(wrapTRaw);

    return createInspectionTextureEntry({
      sourceGraphHash,
      textureIndex,
      ...(imageId !== undefined ? { imageId } : {}),
      ...(magFilter !== undefined ? { magFilter } : {}),
      ...(minFilter !== undefined ? { minFilter } : {}),
      ...(wrapS !== undefined ? { wrapS } : {}),
      ...(wrapT !== undefined ? { wrapT } : {}),
    });
  });
}

/**
 * CORR1's textures/images population correction (2026-09-19): reads
 * `gltfJson.images[]` directly by declared array index -- same rationale
 * and same verified-empirically justification as `buildTextures` above.
 * `mimeType`/`byteLength` are `InspectionImageEntry`'s two MANDATORY
 * fields, so an image whose bytes/type cannot be safely determined from
 * this worker's own payload is never given a fabricated value for
 * either -- it is instead OMITTED from the returned array, with an
 * explicit `diagnostics` entry naming which declared image index and why
 * (RSP-5 prompt §21 "Metric safety": "If safety requires unavailable
 * dimensions, fail closed", applied here to mimeType/byteLength too). In
 * practice this omission path is narrow: it fires only for a GLB root
 * whose `images[]` entry references an external (non-`data:`) URI this
 * worker's payload never resolves (`resource-graph.ts` only resolves
 * external `buffers`/`images` references for a standalone `.gltf` root --
 * see `intake-inspection-candidate.ts`'s own `isGlb` branch) -- every
 * bufferView-embedded or `data:`-URI-embedded image, and every external
 * image on a standalone `.gltf` root, IS characterized. `byteLength` for
 * a bufferView-embedded image trusts the declared `bufferViews[].byteLength`
 * directly (VALIDATED confidence): by construction this worker only ever
 * runs after CORR1's validator-admission-gate correction has confirmed
 * the Khronos Validator's own report contains zero blocking errors for
 * this exact source, which includes bufferView-bounds-against-buffer-size
 * and image-magic-bytes-against-declared-mimeType consistency checks --
 * so trusting these declared fields here is not a bare, unconfirmed
 * assumption.
 *
 * RSP-5 correction §3 (2026-09-20, supersedes the older "dimensions/
 * hasAlpha are deliberately left unset for every image" note): `dimensions`/
 * `hasAlpha` are now populated via `image-header-dimensions.ts`'s bounded,
 * header-only PNG/JPEG parser whenever this function can also resolve the
 * image's own REAL bytes (a bufferView-embedded image's backing buffer --
 * the GLB's own embedded BIN chunk or a standalone `.gltf`'s real external
 * buffer, both already resolved into `resourceMap` by the time this
 * function runs; a `data:` URI's own decoded bytes; or an external image
 * resource already resolved into `resourceMap`). This is still never a
 * pixel decode -- only each format's own fixed-offset header fields are
 * read (see that module's own doc comment) -- and dimensions/hasAlpha
 * stay unset (never guessed) whenever the bytes are unreachable, the
 * format is not PNG/JPEG, or the header itself is truncated/malformed/
 * declares an out-of-range size.
 */
function buildImages(
  gltfJson: Record<string, unknown>,
  sourceGraphHash: string,
  resourceMap: Readonly<Record<string, Uint8Array>>,
  diagnostics: GltfTransformProjectionDiagnostic[],
): ReturnType<typeof createInspectionImageEntry>[] {
  const rawImages = gltfJson.images;
  if (!Array.isArray(rawImages)) {
    return [];
  }
  const entries: ReturnType<typeof createInspectionImageEntry>[] = [];
  rawImages.forEach((_, imageIndex) => {
    const rawImage = rawArrayAt(gltfJson, "images", imageIndex);
    const declaredMimeTypeRaw = rawImage?.mimeType;
    const declaredMimeType = typeof declaredMimeTypeRaw === "string" && declaredMimeTypeRaw.length > 0 ? declaredMimeTypeRaw : undefined;

    let mimeType: { readonly value: string; readonly confidence: EvidenceConfidence } | undefined;
    let byteLength: { readonly value: number; readonly confidence: EvidenceConfidence } | undefined;
    // RSP-5 correction §3: the image's own real bytes, when reachable --
    // used ONLY for bounded header dimension parsing below, never stored
    // on the returned InspectionImageEntry and never pixel-decoded.
    let imageBytesForHeaderParsing: Uint8Array | undefined;

    const bufferViewIndex = rawImage?.bufferView;
    if (typeof bufferViewIndex === "number" && Number.isInteger(bufferViewIndex) && bufferViewIndex >= 0) {
      const rawBufferView = rawArrayAt(gltfJson, "bufferViews", bufferViewIndex);
      const declaredByteLength = rawBufferView?.byteLength;
      if (typeof declaredByteLength === "number" && Number.isInteger(declaredByteLength) && declaredByteLength >= 0) {
        byteLength = { value: declaredByteLength, confidence: "VALIDATED" };
      }
      if (declaredMimeType !== undefined) {
        mimeType = { value: declaredMimeType, confidence: "VALIDATED" };
      }
      // RSP-5 correction §3: resolve the bufferView's own backing buffer
      // to real bytes when reachable (see this function's own doc
      // comment). Bounds-checked against the buffer's own actual length
      // -- never assumed from the declared byteLength alone.
      const bufferIndex = rawBufferView?.buffer;
      const rawBuffer =
        typeof bufferIndex === "number" && Number.isInteger(bufferIndex) && bufferIndex >= 0
          ? rawArrayAt(gltfJson, "buffers", bufferIndex)
          : undefined;
      const bufferUri = rawBuffer?.uri;
      const byteOffsetRaw = rawBufferView?.byteOffset;
      const byteOffset = typeof byteOffsetRaw === "number" && Number.isInteger(byteOffsetRaw) && byteOffsetRaw >= 0 ? byteOffsetRaw : 0;
      if (
        typeof bufferUri === "string" &&
        Object.hasOwn(resourceMap, bufferUri) &&
        byteLength !== undefined &&
        Number.isSafeInteger(byteOffset + byteLength.value)
      ) {
        const bufferBytes = resourceMap[bufferUri] as Uint8Array;
        const end = byteOffset + byteLength.value;
        if (end <= bufferBytes.byteLength) {
          imageBytesForHeaderParsing = bufferBytes.subarray(byteOffset, end);
        }
      }
    } else if (typeof rawImage?.uri === "string") {
      const dataUri = parseDataUriMimeAndByteLength(rawImage.uri);
      if (dataUri) {
        byteLength = { value: dataUri.byteLength, confidence: "VALIDATED" };
        mimeType =
          declaredMimeType !== undefined
            ? { value: declaredMimeType, confidence: "VALIDATED" }
            : { value: dataUri.mimeType, confidence: "HEADER_DERIVED" };
        imageBytesForHeaderParsing = dataUri.bytes;
      } else if (Object.hasOwn(resourceMap, rawImage.uri)) {
        const bytes = resourceMap[rawImage.uri] as Uint8Array;
        byteLength = { value: bytes.byteLength, confidence: "VALIDATED" };
        const extensionMimeType = inferMimeTypeFromUriExtension(rawImage.uri);
        mimeType =
          declaredMimeType !== undefined
            ? { value: declaredMimeType, confidence: "VALIDATED" }
            : extensionMimeType !== undefined
              ? { value: extensionMimeType, confidence: "DECLARED_ONLY" }
              : { value: "application/octet-stream", confidence: "UNKNOWN_OR_UNSAFE" };
        imageBytesForHeaderParsing = bytes;
      }
    }

    if (mimeType === undefined || byteLength === undefined) {
      diagnostics.push({
        code: "GLTF_TRANSFORM:IMAGE_NOT_CHARACTERIZED",
        message: `images[${String(imageIndex)}] could not be safely characterized from this worker's own admitted payload (e.g. an external, non-data: image URI declared on a GLB root, which this worker never resolves -- see resource-graph.ts's isGlb branch) and was omitted from the inspection result rather than given a fabricated mimeType/byteLength.`,
      });
      return;
    }

    const headerDimensions =
      imageBytesForHeaderParsing !== undefined ? parseBoundedImageHeaderDimensions(imageBytesForHeaderParsing) : undefined;
    const dimensions =
      headerDimensions !== undefined
        ? createConfidenceTagged(
            { value: { width: headerDimensions.width, height: headerDimensions.height }, confidence: "HEADER_DERIVED" as const },
            isPlainDimensionsValue,
          )
        : undefined;
    const hasAlpha =
      headerDimensions?.hasAlpha !== undefined
        ? createConfidenceTagged(
            { value: headerDimensions.hasAlpha, confidence: "HEADER_DERIVED" as const },
            (v): v is boolean => typeof v === "boolean",
          )
        : undefined;

    entries.push(
      createInspectionImageEntry({
        sourceGraphHash,
        imageIndex,
        mimeType: createConfidenceTagged(mimeType, (v): v is string => typeof v === "string" && v.length > 0),
        byteLength: createConfidenceTagged(byteLength, (v): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0),
        ...(dimensions !== undefined ? { dimensions } : {}),
        ...(hasAlpha !== undefined ? { hasAlpha } : {}),
      }),
    );
  });
  return entries;
}

const MATERIAL_TEXTURE_SLOT_GETTERS: ReadonlyArray<
  readonly [InspectionMaterialTextureSlot, (material: Material) => TextureInfo | null]
> = [
  ["baseColor", (material) => material.getBaseColorTextureInfo()],
  ["metallicRoughness", (material) => material.getMetallicRoughnessTextureInfo()],
  ["normal", (material) => material.getNormalTextureInfo()],
  ["occlusion", (material) => material.getOcclusionTextureInfo()],
  ["emissive", (material) => material.getEmissiveTextureInfo()],
];

/** Projects every `KHR_texture_transform` `Transform` attached to any of `material`'s five standard `TextureInfo` slots into bounded, Prep-owned evidence. Returns an empty array when the material declares no texture-transform data anywhere -- never fabricated. See this module's own doc comment ("KHR_texture_transform") for the full read-path rationale. */
function buildMaterialTextureTransforms(material: Material): ReturnType<typeof createInspectionMaterialTextureTransformEntry>[] {
  const entries: ReturnType<typeof createInspectionMaterialTextureTransformEntry>[] = [];
  for (const [slot, getTextureInfo] of MATERIAL_TEXTURE_SLOT_GETTERS) {
    const textureInfo = getTextureInfo(material);
    if (textureInfo === null) {
      continue;
    }
    const transform = textureInfo.getExtension<Transform>("KHR_texture_transform");
    if (transform === null) {
      continue;
    }
    const [offsetU, offsetV] = transform.getOffset();
    const [scaleU, scaleV] = transform.getScale();
    const texCoord = transform.getTexCoord();
    entries.push(
      createInspectionMaterialTextureTransformEntry({
        slot,
        transform: createInspectionTextureTransformEvidence({
          offset: [offsetU, offsetV],
          rotation: transform.getRotation(),
          scale: [scaleU, scaleV],
          ...(texCoord !== null ? { texCoord } : {}),
        }),
      }),
    );
  }
  return entries;
}

/**
 * RSP-5 task 15 correction (2026-09-21): projects `KHR_materials_specular`
 * evidence off `material`'s own registered `Specular` `ExtensionProperty`
 * (now that `KHRMaterialsSpecular` is registered below), or `undefined`
 * when the material declares no such extension at all -- never fabricated.
 * See `@retrostage-prep/inspection`'s `InspectionMaterialSpecularEvidence`
 * doc comment (material-inventory.ts) for why this deliberately carries no
 * `textureId` for either of the extension's two optional textures.
 */
function buildMaterialSpecular(material: Material): ReturnType<typeof createInspectionMaterialSpecularEvidence> | undefined {
  const specular = material.getExtension<Specular>(KHRMaterialsSpecular.EXTENSION_NAME);
  if (specular === null) {
    return undefined;
  }
  const [specularColorR, specularColorG, specularColorB] = specular.getSpecularColorFactor();
  return createInspectionMaterialSpecularEvidence({
    specularFactor: specular.getSpecularFactor(),
    specularColorFactor: [specularColorR, specularColorG, specularColorB],
    hasSpecularTexture: specular.getSpecularTexture() !== null,
    hasSpecularColorTexture: specular.getSpecularColorTexture() !== null,
  });
}

/**
 * Reads one material texture slot's declared `.index` (into `textures[]`)
 * directly from raw declared JSON, mirroring `classifyMaterialModel`'s own
 * "read raw JSON, never the object model, for anything the object model
 * cannot expose losslessly" rationale. Here the loss is glTF-Transform's
 * `Root.listTextures()` merge-by-image-identity behavior (see
 * `buildTextures`'s doc comment above), which this function's caller
 * (`buildMaterialTextureSlots`) must not inherit: `TextureInfo` itself
 * (returned by `material.get*TextureInfo()`) carries no exposed declared
 * `textures[]` index of its own, so the true declared index is read here,
 * straight from raw JSON, for the exact same five standard slots
 * `MATERIAL_TEXTURE_SLOT_GETTERS` enumerates. Returns `undefined` -- never
 * a guessed or synthesized index -- whenever the raw JSON for this slot is
 * missing, malformed, or declares no non-negative integer `index`.
 */
function rawMaterialTextureInfoIndex(rawMaterial: Record<string, unknown> | undefined, slot: InspectionMaterialTextureSlot): number | undefined {
  let rawTextureInfo: unknown;
  if (slot === "baseColor" || slot === "metallicRoughness") {
    const pbr = rawMaterial?.pbrMetallicRoughness;
    if (!isPlainRecord(pbr)) {
      return undefined;
    }
    rawTextureInfo = slot === "baseColor" ? pbr.baseColorTexture : pbr.metallicRoughnessTexture;
  } else if (slot === "normal") {
    rawTextureInfo = rawMaterial?.normalTexture;
  } else if (slot === "occlusion") {
    rawTextureInfo = rawMaterial?.occlusionTexture;
  } else {
    rawTextureInfo = rawMaterial?.emissiveTexture;
  }
  if (!isPlainRecord(rawTextureInfo)) {
    return undefined;
  }
  const index = rawTextureInfo.index;
  return typeof index === "number" && Number.isInteger(index) && index >= 0 ? index : undefined;
}

/**
 * CORR1's textures/images population correction (2026-09-19): populates
 * `InspectionMaterialEntry.textureSlots`, previously always `[]` (the
 * report's disclosed "textures/images index-alignment gap", RSP-5 prompt
 * Part I §18-19). Mirrors `buildMaterialTextureTransforms`'s own already-
 * reviewed pattern of reading a `TextureInfo` off
 * `material.get*TextureInfo()` for exactly `MATERIAL_TEXTURE_SLOT_GETTERS`'s
 * five standard slots -- safe for the same reason: `TextureInfo` attaches
 * to `Material`, never to `Texture`/`Image`, so it carries no dependency on
 * `Root.listTextures()`'s merge-by-image-identity ambiguity. The slot's
 * `textureId` is resolved from RAW declared JSON via
 * `rawMaterialTextureInfoIndex` (the true declared `textures[]` index),
 * never from any object-model-derived position -- a slot whose raw index
 * cannot be resolved is skipped entirely, never fabricated.
 * `textureTransform` is independently re-derived here rather than shared
 * with `buildMaterialTextureTransforms`'s own array -- accepted, bounded
 * duplication (at most five slots), consistent with this module's existing
 * style elsewhere (see e.g. `buildImages` vs `buildTextures`).
 */
function buildMaterialTextureSlots(
  material: Material,
  rawMaterial: Record<string, unknown> | undefined,
  sourceGraphHash: string,
): ReturnType<typeof createInspectionMaterialTextureSlotEntry>[] {
  const entries: ReturnType<typeof createInspectionMaterialTextureSlotEntry>[] = [];
  for (const [slot, getTextureInfo] of MATERIAL_TEXTURE_SLOT_GETTERS) {
    const textureInfo = getTextureInfo(material);
    if (textureInfo === null) {
      continue;
    }
    const rawIndex = rawMaterialTextureInfoIndex(rawMaterial, slot);
    if (rawIndex === undefined) {
      continue;
    }
    const transform = textureInfo.getExtension<Transform>("KHR_texture_transform");
    let textureTransform: ReturnType<typeof createInspectionTextureTransformEvidence> | undefined;
    if (transform !== null) {
      const [offsetU, offsetV] = transform.getOffset();
      const [scaleU, scaleV] = transform.getScale();
      const texCoord = transform.getTexCoord();
      textureTransform = createInspectionTextureTransformEvidence({
        offset: [offsetU, offsetV],
        rotation: transform.getRotation(),
        scale: [scaleU, scaleV],
        ...(texCoord !== null ? { texCoord } : {}),
      });
    }
    entries.push(
      createInspectionMaterialTextureSlotEntry({
        slot,
        textureId: createTextureStructuralLocator(sourceGraphHash, rawIndex),
        texCoordSet: textureInfo.getTexCoord(),
        ...(textureTransform !== undefined ? { textureTransform } : {}),
      }),
    );
  }
  return entries;
}

function buildMaterials(document: Document, sourceGraphHash: string, gltfJson: Record<string, unknown>): ReturnType<typeof createInspectionMaterialEntry>[] {
  const materials = document.getRoot().listMaterials();
  return materials.map((material: Material, materialIndex) => {
    const name = material.getName();
    const rawMaterial = rawArrayAt(gltfJson, "materials", materialIndex);
    const model = classifyMaterialModel(rawMaterial);
    const alphaMode = material.getAlphaMode();
    const alphaCutoff = alphaMode === "MASK" ? material.getAlphaCutoff() : undefined;
    const textureTransforms = buildMaterialTextureTransforms(material);
    const textureSlots = buildMaterialTextureSlots(material, rawMaterial, sourceGraphHash);
    const specular = buildMaterialSpecular(material);
    return createInspectionMaterialEntry({
      sourceGraphHash,
      materialIndex,
      ...(name.length > 0 ? { name } : {}),
      model,
      alphaMode,
      ...(alphaCutoff !== undefined ? { alphaCutoff } : {}),
      doubleSided: material.getDoubleSided(),
      textureTransforms,
      textureSlots,
      ...(specular !== undefined ? { specular } : {}),
    });
  });
}

function buildSkins(
  document: Document,
  sourceGraphHash: string,
  nodeIds: readonly InspectionStructuralLocator[],
  skinnedMeshNodeIdsBySkinIndex: ReadonlyMap<number, readonly InspectionStructuralLocator[]>,
): ReturnType<typeof createInspectionSkinEntry>[] {
  const skins = document.getRoot().listSkins();
  const allNodes = document.getRoot().listNodes();
  const nodeIndexOf = new Map<Node, number>();
  allNodes.forEach((node, index) => nodeIndexOf.set(node, index));

  return skins.map((skin: Skin, skinIndex) => {
    const name = skin.getName();
    const jointNodeIds = skin
      .listJoints()
      .map((joint) => nodeIndexOf.get(joint))
      .filter((index): index is number => index !== undefined)
      .map((index) => mustGet(nodeIds, index));
    const skeleton = skin.getSkeleton();
    const skeletonIndex = skeleton ? nodeIndexOf.get(skeleton) : undefined;
    return createInspectionSkinEntry({
      sourceGraphHash,
      skinIndex,
      ...(name.length > 0 ? { name } : {}),
      jointNodeIds,
      ...(skeletonIndex !== undefined ? { skeletonRootNodeId: mustGet(nodeIds, skeletonIndex) } : {}),
      hasInverseBindMatrices: skin.getInverseBindMatrices() !== null,
      skinnedMeshNodeIds: skinnedMeshNodeIdsBySkinIndex.get(skinIndex) ?? [],
    });
  });
}

function buildAnimations(document: Document, sourceGraphHash: string, nodeIds: readonly InspectionStructuralLocator[]): ReturnType<typeof createInspectionAnimationClipEntry>[] {
  const animations = document.getRoot().listAnimations();
  const allNodes = document.getRoot().listNodes();
  const nodeIndexOf = new Map<Node, number>();
  allNodes.forEach((node, index) => nodeIndexOf.set(node, index));

  return animations
    .map((animation: Animation, animationIndex) => {
      const name = animation.getName();
      const samplerList = animation.listSamplers();
      const samplerIndexOf = new Map<AnimationSampler, number>();
      samplerList.forEach((sampler, index) => samplerIndexOf.set(sampler, index));

      const samplers = samplerList
        .map((sampler: AnimationSampler, samplerIndex) => {
          const input = sampler.getInput();
          const interpolation = sampler.getInterpolation();
          const inputCount = input ? input.getCount() : 0;
          let durationValue = 0;
          if (input) {
            const max = input.getMax([]);
            if (max.length > 0) {
              durationValue = mustGet(max, 0);
            }
          }
          return createInspectionAnimationSamplerEntry({
            samplerIndex,
            interpolation,
            inputCount,
            duration: { value: durationValue, confidence: "VALIDATED" },
          });
        });

      const channels = animation
        .listChannels()
        .map((channel: AnimationChannel) => {
          const targetNode = channel.getTargetNode();
          const targetPath = channel.getTargetPath();
          const sampler = channel.getSampler();
          if (!targetNode || !isKnownAnimationTargetPath(targetPath) || !sampler) {
            return undefined;
          }
          const targetNodeIndex = nodeIndexOf.get(targetNode);
          const samplerIndex = samplerIndexOf.get(sampler);
          if (targetNodeIndex === undefined || samplerIndex === undefined) {
            return undefined;
          }
          return createInspectionAnimationChannelEntry({
            targetNodeId: mustGet(nodeIds, targetNodeIndex),
            targetPath,
            samplerIndex,
          });
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);

      if (channels.length === 0 || samplers.length === 0) {
        return undefined;
      }

      return createInspectionAnimationClipEntry({
        sourceGraphHash,
        animationIndex,
        ...(name.length > 0 ? { name } : {}),
        channels,
        samplers,
      });
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);
}

function buildCameras(
  document: Document,
  sourceGraphHash: string,
  cameraNodeIdsByCameraIndex: ReadonlyMap<number, readonly InspectionStructuralLocator[]>,
): ReturnType<typeof createInspectionCameraEntry>[] {
  const cameras = document.getRoot().listCameras();
  return cameras
    .map((camera: Camera, cameraIndex) => {
      const nodeIds = cameraNodeIdsByCameraIndex.get(cameraIndex);
      if (!nodeIds || nodeIds.length === 0) {
        return undefined;
      }
      const name = camera.getName();
      const type = CAMERA_TYPE_NAMES[camera.getType()] ?? "PERSPECTIVE";
      return createInspectionCameraEntry({
        sourceGraphHash,
        cameraIndex,
        ...(name.length > 0 ? { name } : {}),
        type,
        nodeIds,
      });
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);
}

/** Every `Light` this pass discovered, sorted by its own TRUE declared `extensions.KHR_lights_punctual.lights[]` index -- never object-model discovery order. A light with no referencing node is never discovered at all (this worker only walks nodes, never a root `KHR_lights_punctual.lights[]` enumeration) -- exactly the same, already-accepted convention `buildCameras` above already applies to declared-but-unreferenced cameras. */
function buildLights(
  sourceGraphHash: string,
  lightIndexOf: ReadonlyMap<Light, number>,
  lightNodeIdsByLightIndex: ReadonlyMap<number, readonly InspectionStructuralLocator[]>,
): ReturnType<typeof createInspectionLightEntry>[] {
  return [...lightIndexOf.entries()]
    .sort(([, indexA], [, indexB]) => indexA - indexB)
    .map(([light, lightIndex]) => {
      const nodeIds = lightNodeIdsByLightIndex.get(lightIndex);
      if (!nodeIds || nodeIds.length === 0) {
        return undefined;
      }
      const name = light.getName();
      const type = LIGHT_TYPE_NAMES[light.getType()] ?? "POINT";
      return createInspectionLightEntry({
        sourceGraphHash,
        lightIndex,
        ...(name.length > 0 ? { name } : {}),
        type,
        nodeIds,
      });
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);
}

function buildPreservationCoverage(
  gltfJson: Record<string, unknown>,
  facts: {
    readonly hasMorphTargets: boolean;
    readonly hasVertexColors: boolean;
    readonly hasCustomAttributes: boolean;
    readonly hasSkins: boolean;
    readonly hasAnimations: boolean;
    readonly hasCameras: boolean;
    readonly hasLights: boolean;
    readonly hasInstancing: boolean;
    readonly hasExtras: boolean;
  },
): ReturnType<typeof createInspectionPreservationCoverage> {
  const usedExtensions = declaredExtensionNames(gltfJson, "extensionsUsed");
  const coverage: Record<PreservationFeature, boolean> = {
    positions: true,
    normals: true,
    tangents: true,
    uvSets: true,
    vertexColors: facts.hasVertexColors,
    customAttributes: facts.hasCustomAttributes,
    skinJointsWeights: facts.hasSkins,
    morphTargets: facts.hasMorphTargets,
    animations: facts.hasAnimations,
    cameras: facts.hasCameras,
    lights: facts.hasLights,
    instancing: facts.hasInstancing,
    // CORR1-C: derived from the exact same
    // `INSPECTION_SUPPORTED_EXTENSION_NAMES` set `extension-gate.ts`'s own
    // classification uses -- never a second, independently-maintained
    // notion of "known".
    knownExtensions: usedExtensions.some((name) => INSPECTION_SUPPORTED_EXTENSION_NAMES.has(name)),
    unknownExtensions: usedExtensions.some((name) => !INSPECTION_SUPPORTED_EXTENSION_NAMES.has(name)),
    extrasMetadata: facts.hasExtras,
  };
  return createInspectionPreservationCoverage(coverage);
}

/**
 * CORR1-B: extracts this primitive's REAL POSITION/INDEX/NORMAL/TANGENT
 * accessor data, already decoded in memory by glTF-Transform as part of
 * this same worker's `Document` construction above -- never re-parsed,
 * never a second parser. Per the core glTF 2.0 spec, POSITION/NORMAL/
 * TANGENT accessors are always componentType FLOAT (no normalized-integer
 * alternative is legal for them), so `Accessor#getArray()` -- which
 * returns the accessor's own already-deinterleaved values as-is, with no
 * normalization applied -- is safe to use directly here; index accessors
 * are plain (never normalized) integers by definition. Returns `undefined`
 * only when no POSITION accessor is present at all (should not occur for
 * a structurally valid primitive, but this worker never assumes it).
 */
function extractRealPrimitiveGeometryBuffers(primitive: Primitive): GeometryPrimitiveGeometry | undefined {
  const positionAccessor = primitive.getAttribute("POSITION");
  const positions = positionAccessor?.getArray() ?? undefined;
  if (positions === undefined || positions === null) {
    return undefined;
  }
  const indices = primitive.getIndices()?.getArray() ?? undefined;
  const normals = primitive.getAttribute("NORMAL")?.getArray() ?? undefined;
  const tangents = primitive.getAttribute("TANGENT")?.getArray() ?? undefined;
  return {
    positions,
    ...(indices !== undefined && indices !== null ? { indices } : {}),
    ...(normals !== undefined && normals !== null ? { normals } : {}),
    ...(tangents !== undefined && tangents !== null ? { tangents } : {}),
  };
}

/**
 * CORR1-A/B: the real production integration point. Runs
 * `@retrostage-prep/geometry`'s `analyzeGeometrySemantics` for every
 * triangle-family primitive in this source, INSIDE this same bounded
 * worker_threads execution -- see `docs/architecture/
 * RSP-6A_GEOMETRY_SEMANTICS_ELIGIBILITY.md` ("CORR1: execution
 * architecture") for the full rationale. Two levels compose here, never
 * duplicated:
 *
 *  - Level-1 structural evidence (classification, occurrence transforms,
 *    declared bounds, attribute presence) is built by reusing
 *    `@retrostage-prep/geometry`'s OWN already-accepted
 *    `buildGeometryAnalysisInputsFromInspectionResult` adapter, fed this
 *    worker's own already-built `sceneGraphBuild.sceneGraph`/`meshes`/
 *    `skins` (a `GeometryInspectionSource`, not a full assembled
 *    `InspectionResult` -- materials/textures/etc. do not exist yet at
 *    this point in the handler, and this adapter never reads them). This
 *    is the exact same occurrence/world-transform resolution logic RSP-6A
 *    Phase 1 already implemented and tested -- never re-derived here.
 *  - Level-2 buffer-backed evidence is unlocked per primitive by
 *    attaching REAL POSITION/INDEX/NORMAL/TANGENT accessor data (see
 *    `extractRealPrimitiveGeometryBuffers`), looked up by the exact same
 *    `InspectionStructuralLocator.value` string `buildMeshes` already
 *    computes for that primitive (`createPrimitiveStructuralLocator`) --
 *    never a second, independently-derived identity/matching scheme.
 *
 * `budget` is always supplied by the trusted caller (`gltf-transform-
 * job.ts`'s `startGltfTransformJob`, which always populates
 * `payload.geometryAnalysisBudget` before this payload ever reaches this
 * worker -- see that module's own doc comment) -- this worker never
 * invents or falls back to a budget of its own.
 *
 * The raw accessor buffers extracted here NEVER leave this function or
 * cross the worker->host boundary: only each primitive's small,
 * serializable `GeometrySemanticReport` (produced by
 * `analyzeGeometrySemantics`) is collected into the returned array, which
 * becomes part of this worker's ordinary `processing-jobs/result`
 * message -- exactly the same bounded, structured-clone-validated wire
 * path every other piece of this worker's projection already uses (see
 * `worker-runtime.ts`'s `runProcessingWorker`).
 */
function buildPrimitiveGeometrySemantics(
  document: Document,
  sourceGraphHash: string,
  geometryInspectionSource: GeometryInspectionSource,
  budget: GeometryAnalysisBudgetWire,
  materialUsesNormalMapByLocatorValue: ReadonlyMap<string, boolean>,
): readonly PrimitiveGeometrySemanticsEntry[] {
  // CORR2 (blocker D): `materialUsesNormalMapByLocatorValue` is real
  // production material evidence this worker already built (see
  // `buildMaterials`'s own `textureSlots`, computed before this function
  // is called), keyed by the exact same `InspectionStructuralLocator.value`
  // `primitive.materialId` already carries -- this adapter option has
  // existed and been threaded through since Phase 1
  // (`GeometryAnalysisInput.materialUsesNormalMap`, already consumed by
  // `normal-tangent-analysis.ts`/`eligibility.ts`'s existing
  // `GEOMETRY_TANGENTS_INVALID` REVIEW_REQUIRED check), but this worker
  // never actually supplied it in production before now. No pixel
  // inspection, no material translator, no MikkTSpace: this is a
  // structural "does this material declare a normal texture slot" fact,
  // already computed by real, accepted CORR1 code.
  const structuralInputs = buildGeometryAnalysisInputsFromInspectionResult(geometryInspectionSource, {
    materialUsesNormalMapByLocatorValue,
  });

  // Mirrors buildMeshes' own mesh/primitive iteration order and index
  // computation exactly (same document.getRoot().listMeshes()/
  // .listPrimitives() traversal, same createPrimitiveStructuralLocator
  // call), guaranteeing a 1:1 match against every primitiveId
  // buildGeometryAnalysisInputsFromInspectionResult's inputs already carry.
  const primitiveByLocatorValue = new Map<string, Primitive>();
  document.getRoot().listMeshes().forEach((mesh, meshIndex) => {
    mesh.listPrimitives().forEach((primitive, primitiveIndex) => {
      const locatorValue = createPrimitiveStructuralLocator(sourceGraphHash, meshIndex, primitiveIndex).value;
      primitiveByLocatorValue.set(locatorValue, primitive);
    });
  });

  const entries: PrimitiveGeometrySemanticsEntry[] = [];
  // CORR2 (blocker E): a SOURCE-LEVEL cumulative deep-topology work
  // tracker, owned entirely HERE -- never inside
  // `@retrostage-prep/geometry`, which stays a single-primitive, unaware-
  // of-siblings pure function and does not become a second generic job
  // scheduler. Each primitive's EFFECTIVE per-call budget is the smaller
  // of the caller's own per-primitive ceiling and whatever remains of the
  // source-level cumulative ceiling; once the cumulative ceiling is
  // exhausted, every remaining primitive's deep topology/orientation
  // evidence deterministically reports `SKIPPED_RESOURCE_LIMIT` (its
  // other, cheaper structural evidence is entirely unaffected -- see
  // `analyzeGeometrySemantics`'s own per-category independence). Spend is
  // tracked from `trianglesScanned`, the actual measured triangle count
  // the deep scan processed for that primitive (`0` for
  // `NOT_APPLICABLE`/`SKIPPED_RESOURCE_LIMIT`/`UNAVAILABLE` outcomes,
  // which correctly spend nothing).
  let remainingCumulativeDeepTopologyBudget = budget.maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource;
  for (const structuralInput of structuralInputs) {
    const primitive = primitiveByLocatorValue.get(structuralInput.identity.primitiveLocatorValue);
    const geometry = primitive !== undefined ? extractRealPrimitiveGeometryBuffers(primitive) : undefined;
    const fullInput: GeometryAnalysisInput = geometry !== undefined ? { ...structuralInput, geometry } : structuralInput;
    const effectiveBudget: GeometryAnalysisResourceBudget = {
      maxTriangleCountForDeepTopologyAnalysis: Math.min(
        budget.maxTriangleCountForDeepTopologyAnalysis,
        Math.max(0, remainingCumulativeDeepTopologyBudget),
      ),
    };
    const report = analyzeGeometrySemantics(fullInput, effectiveBudget);
    if (report.orientation.topology.completeness === "MEASURED") {
      remainingCumulativeDeepTopologyBudget -= report.orientation.topology.value.trianglesScanned;
    }
    entries.push({
      primitiveLocatorValue: structuralInput.identity.primitiveLocatorValue,
      meshLocatorValue: structuralInput.identity.meshLocatorValue,
      report,
    });
  }
  return entries;
}

runProcessingWorker(async (context) => {
  if (!isGltfTransformWorkerPayload(context.payload)) {
    throw new Error("gltf-transform-worker received a payload that does not match the expected GltfTransformWorkerPayload contract.");
  }
  const payload = context.payload;
  const io = new NodeIO();
  io.registerDependencies({});
  // CORR1 (extended 2026-09-18 by KHR_texture_transform, 2026-09-21 task 15
  // correction by KHR_materials_specular): exactly the five read-only,
  // zero-decoder extension classes this worker's own "EXTENSION HANDLING"
  // doc comment documents -- never add a class here without also adding
  // its name to `extension-gate.ts`'s `INSPECTION_SUPPORTED_EXTENSION_NAMES`
  // (and vice versa).
  io.registerExtensions([
    KHRLightsPunctual,
    KHRMaterialsUnlit,
    KHRMaterialsPBRSpecularGlossiness,
    KHRTextureTransform,
    KHRMaterialsSpecular,
  ]);

  let document: Document;
  // RSP-5 correction §3: for a GLB root, glbJsonDocument's own resolution
  // (the embedded BIN chunk mapped into a synthetic resource entry, with
  // json.buffers[0].uri rewritten to point at it) is the ONLY place this
  // worker can reach a bufferView-embedded image's real bytes, needed
  // below for bounded header dimension parsing. Captured here (inside the
  // same try/catch glbJsonDocument's own possible throw was already
  // covered by, so error handling is unchanged) and reused by buildImages
  // further down instead of re-deriving it a second time.
  let glbDoc: ReturnType<typeof glbJsonDocument> | undefined;
  try {
    if (payload.format === "glb") {
      glbDoc = glbJsonDocument(payload.glbBytes, payload.gltfJson, payload.resourceMap ?? {});
      document = await io.readJSON(glbDoc);
    } else {
      document = await io.readJSON({
        // Bridging already-admitted, already-parsed JSON (validated upstream by
        // preflight.ts, never re-trusted structurally beyond what readJSON itself
        // enforces) and this payload's real Uint8Array<ArrayBufferLike> values across
        // glTF-Transform's own Uint8Array<ArrayBuffer>-branded JSONDocument type --
        // a TypeScript-only generic-branding mismatch, not a runtime one. Routed
        // through `unknown` rather than `any` so this stays an explicit, checked cast.
        json: payload.gltfJson as unknown as GLTF.IGLTF,
        resources: payload.resourceMap as unknown as Record<string, Uint8Array<ArrayBuffer>>,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const match = REQUIRED_EXTENSION_MISSING_PATTERN.exec(message);
    if (match) {
      const result: GltfTransformWorkerResult = {
        outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION",
        extensionName: mustGet(match, 1),
      };
      return result;
    }
    const result: GltfTransformWorkerResult = { outcome: "READ_FAILED", reason: message };
    return result;
  }

  // CORR1's textures/images population correction (2026-09-19): this pass
  // now populates `textures`/`images` via `buildTextures`/`buildImages`
  // (raw-declared-JSON-by-index reads, never `Root.listTextures()`/an
  // object-model traversal -- see those functions' own doc comments) --
  // there is deliberately no unconditional "not inspected" diagnostic
  // pushed here anymore. `buildImages` still pushes its own bounded,
  // per-image `GLTF_TRANSFORM:IMAGE_NOT_CHARACTERIZED` diagnostic for the
  // narrow declared-image-this-worker-cannot-safely-characterize case
  // (see that function's doc comment), so a genuine gap is still always
  // disclosed -- just scoped to the specific image it affects, not
  // asserted blindly against every source regardless of whether textures
  // exist at all.
  const diagnostics: GltfTransformProjectionDiagnostic[] = [];
  const textures = buildTextures(payload.gltfJson, payload.sourceGraphHash);
  // RSP-5 correction §3: for a GLB root, buildImages reads from glbDoc's
  // own resolution (embedded BIN chunk mapped into `resources`,
  // buffers[0].uri rewritten to match) rather than the raw, unrewritten
  // payload.gltfJson/payload.resourceMap -- see the glbDoc declaration
  // above and buildImages's own doc comment for why this is required to
  // reach a bufferView-embedded image's real bytes. A standalone .gltf
  // root (no glbDoc) already carries real uris directly resolvable
  // against payload.resourceMap, so no rewriting is needed there.
  const images = buildImages(
    (glbDoc?.json as unknown as Record<string, unknown> | undefined) ?? payload.gltfJson,
    payload.sourceGraphHash,
    (glbDoc?.resources as unknown as Readonly<Record<string, Uint8Array>> | undefined) ?? payload.resourceMap ?? {},
    diagnostics,
  );

  const sceneGraphBuild = buildSceneGraph(document, payload.sourceGraphHash, payload.gltfJson);
  const meshes = buildMeshes(document, payload.sourceGraphHash, sceneGraphBuild.skinnedMeshes);
  const materials = buildMaterials(document, payload.sourceGraphHash, payload.gltfJson);
  const skins = buildSkins(document, payload.sourceGraphHash, sceneGraphBuild.nodeIds, sceneGraphBuild.skinnedMeshNodeIdsBySkinIndex);

  // CORR2 (blocker D): real material evidence this worker already built
  // (buildMaterials, above), reused rather than re-derived -- see
  // buildPrimitiveGeometrySemantics's own doc comment on its new
  // `materialUsesNormalMapByLocatorValue` parameter.
  const materialUsesNormalMapByLocatorValue = new Map<string, boolean>(
    materials.map((material) => [material.materialId.value, material.textureSlots.some((slot) => slot.slot === "normal")]),
  );

  // CORR1-A/B: real deep geometry-semantics analysis, computed here,
  // inside this same bounded worker_threads execution -- see
  // buildPrimitiveGeometrySemantics's own doc comment. Never on the
  // Electron renderer/UI thread; never a second parser; raw buffers never
  // leave this worker.
  const geometrySemantics = buildPrimitiveGeometrySemantics(
    document,
    payload.sourceGraphHash,
    { sourceGraphHash: payload.sourceGraphHash, sceneGraph: sceneGraphBuild.sceneGraph, meshes, skins },
    payload.geometryAnalysisBudget,
    materialUsesNormalMapByLocatorValue,
  );

  const animations = buildAnimations(document, payload.sourceGraphHash, sceneGraphBuild.nodeIds);
  const cameras = buildCameras(document, payload.sourceGraphHash, sceneGraphBuild.cameraNodeIdsByCameraIndex);
  const lights = buildLights(payload.sourceGraphHash, sceneGraphBuild.lightIndexOf, sceneGraphBuild.lightNodeIdsByLightIndex);

  const hasVertexColors = meshes.some((mesh) => mesh.primitives.some((p) => p.attributes.some((a) => a.semantic.startsWith("COLOR_"))));
  const hasCustomAttributes = meshes.some((mesh) => mesh.primitives.some((p) => p.attributes.some((a) => a.semantic.startsWith("_"))));
  const hasMorphTargets = meshes.some((mesh) => mesh.primitives.some((p) => p.morphTargetCount > 0));
  // CORR1-E (RSP-5 prompt §18: "cameras, punctual lights, extras/unknown
  // metadata evidence, extension classifications"): `sceneGraphBuild.anyExtras`
  // already covers the document root and every node; mesh- and
  // material-level `extras` are equally real glTF content (glTF's `extras`
  // is valid on nearly every object type) and must not be silently missed
  // by this same evidence flag just because meshes/materials are built by
  // separate functions below rather than during the scene-graph walk.
  const hasExtras =
    sceneGraphBuild.anyExtras ||
    document.getRoot().listMeshes().some((mesh) => Object.keys(mesh.getExtras()).length > 0) ||
    document.getRoot().listMaterials().some((material) => Object.keys(material.getExtras()).length > 0);

  const preservationCoverage = buildPreservationCoverage(payload.gltfJson, {
    hasMorphTargets,
    hasVertexColors,
    hasCustomAttributes,
    hasSkins: skins.length > 0,
    hasAnimations: animations.length > 0,
    hasCameras: cameras.length > 0,
    hasLights: lights.length > 0,
    hasInstancing: sceneGraphBuild.instancedMeshCount > 0,
    hasExtras,
  });

  const root = document.getRoot();
  const accessorCount = root.listAccessors().length;
  const vertexCount = meshes.reduce((sum, mesh) => sum + mesh.primitives.reduce((s, p) => s + p.vertexCount.value, 0), 0);
  const triangleCount = meshes.reduce((sum, mesh) => sum + mesh.primitives.reduce((s, p) => s + (p.triangleCount?.value ?? 0), 0), 0);
  const primitiveCount = meshes.reduce((sum, mesh) => sum + mesh.primitives.length, 0);
  const morphTargetTotal = meshes.reduce((sum, mesh) => sum + mesh.primitives.reduce((s, p) => s + p.morphTargetCount, 0), 0);
  const jointCount = skins.reduce((sum, skin) => sum + skin.jointNodeIds.length, 0);
  const animationChannelCount = animations.reduce((sum, animation) => sum + animation.channels.length, 0);
  const animationSamplerCount = animations.reduce((sum, animation) => sum + animation.samplers.length, 0);

  const projection: GltfTransformProjectionData = {
    sceneGraph: sceneGraphBuild.sceneGraph,
    meshes,
    materials,
    textures,
    images,
    skins,
    animations,
    cameras,
    lights,
    preservationCoverage,
    counts: {
      resolvedResourceCount: Object.keys(payload.resourceMap ?? {}).length,
      nodeCount: sceneGraphBuild.nodeIds.length,
      meshCount: meshes.length,
      primitiveCount,
      accessorCount,
      materialCount: materials.length,
      textureCount: declaredArrayLength(payload.gltfJson, "textures"),
      imageCount: declaredArrayLength(payload.gltfJson, "images"),
      animationCount: animations.length,
      animationChannelCount,
      animationSamplerCount,
      skinCount: skins.length,
      jointCount,
      morphTargetCount: morphTargetTotal,
    },
    geometry: { vertexCount, triangleCount },
    geometrySemantics,
    diagnostics,
  };

  const result: GltfTransformWorkerResult = { outcome: "INSPECTED", projection };
  return result;
});
