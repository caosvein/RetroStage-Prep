/**
 * RSP-6G-B1 test groups ASC-D (Document level) and ASC-J (job level): Asset-Safe Cleanup exercised against
 * REAL glTF-Transform Documents parsed from real (hand-built, in-memory)
 * glTF sources, and through the REAL bounded worker/job boundary.
 *
 * What this file proves (RSP-6G-B "prove safe or leave the resource
 * untouched"): every prune/dedup class of the proof table, every
 * NOT_PROVEN_SAFE fail-closed branch, the opaque-extension block, report-
 * only classes staying untouched, deterministic ordering, idempotence,
 * source-bytes/source-JSON immutability, derived-Document re-parse +
 * Khronos-validator acceptance, "original inventory minus exactly the
 * removed safe items", downstream RSP-6B geometry equivalence, and the
 * job's terminal states. Fixtures are synthetic and generic -- image "bytes"
 * are arbitrary because cleanup never decodes pixels.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { crc32, deflateSync } from "node:zlib";

import { Logger, NodeIO, Primitive, Root } from "@gltf-transform/core";
import type { Accessor, Document, GLTF } from "@gltf-transform/core";
import { KHRLightsPunctual, KHRMaterialsPBRSpecularGlossiness, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRTextureTransform } from "@gltf-transform/extensions";

import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import { findAssetSafeCleanupEvidenceInvalidity, listAssetSafeCleanupMutations, planAssetSafeCleanup } from "@retrostage-prep/geometry";
import type { AssetSafeCleanupEvidence, AssetSafeCleanupSnapshot } from "@retrostage-prep/geometry";

import {
  applyAssetSafeCleanupPlan,
  ASSET_SAFE_CLEANUP_REGISTERED_EXTENSION_NAMES,
  buildAssetSafeCleanupSnapshot,
  runAssetSafeCleanupOnDocument,
} from "./asset-safe-cleanup-adapter.ts";
import {
  ASSET_SAFE_CLEANUP_WORKER_ENTRYPOINT,
  createAssetSafeCleanupOnlyTrustedWorkerEntrypoints,
  startAssetSafeCleanupJob,
} from "./asset-safe-cleanup-job.ts";
import type { AssetSafeCleanupWorkerPayload } from "./asset-safe-cleanup-protocol.ts";
import { isAssetSafeCleanupWorkerPayload, isAssetSafeCleanupWorkerResult } from "./asset-safe-cleanup-protocol.ts";
import { prepareGeometryForPrimitive } from "./geometry-preparation-adapter.ts";
import { createIntakeTrustedWorkerEntrypoints, startGltfValidatorJob } from "./index.ts";

const GENEROUS_TIMEOUT_MS = 20_000;
const BUDGET = { maxResourceCount: 10_000, maxHashedBytes: 1_000_000_000 } as const;
const IDENTITY = { sourceGraphHash: "sha256:asc-test-source" } as const;

// ---------------------------------------------------------------------------
// Fixture builder: a real glTF JSON + resource map, hand-assembled.
// ---------------------------------------------------------------------------

type JsonObject = Record<string, unknown>;
interface Built {
  readonly json: JsonObject;
  readonly resources: Record<string, Uint8Array>;
  readonly bin: Uint8Array;
}

const COMPONENTS_OF: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

class Fx {
  readonly views: JsonObject[] = [];
  readonly accessors: JsonObject[] = [];
  readonly images: JsonObject[] = [];
  readonly textures: JsonObject[] = [];
  readonly samplers: JsonObject[] = [];
  readonly materials: JsonObject[] = [];
  readonly meshes: JsonObject[] = [];
  readonly nodes: JsonObject[] = [];
  readonly skins: JsonObject[] = [];
  readonly animations: JsonObject[] = [];
  readonly cameras: JsonObject[] = [];
  extensionsUsed: string[] = [];
  extensionsRequired: string[] = [];
  private readonly chunks: Buffer[] = [];
  private size = 0;

  private push(bytes: Uint8Array): number {
    const pad = (4 - (this.size % 4)) % 4;
    if (pad > 0) {
      this.chunks.push(Buffer.alloc(pad));
      this.size += pad;
    }
    const offset = this.size;
    this.chunks.push(Buffer.from(bytes));
    this.size += bytes.byteLength;
    this.views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength });
    return this.views.length - 1;
  }

  /** A FLOAT accessor of `type` (min/max computed). */
  vec(values: readonly number[], type: keyof typeof COMPONENTS_OF = "VEC3", extra: JsonObject = {}): number {
    const width = COMPONENTS_OF[type] ?? 1;
    const array = new Float32Array(values);
    const count = values.length / width;
    const min = Array.from({ length: width }, (_, c) => Math.min(...Array.from({ length: count }, (_, i) => array[i * width + c] ?? 0)));
    const max = Array.from({ length: width }, (_, c) => Math.max(...Array.from({ length: count }, (_, i) => array[i * width + c] ?? 0)));
    const view = this.push(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    this.accessors.push({ bufferView: view, componentType: 5126, count, type, min, max, ...extra });
    return this.accessors.length - 1;
  }

  /** An UNSIGNED_SHORT SCALAR index accessor. */
  idx(values: readonly number[], extra: JsonObject = {}): number {
    const array = new Uint16Array(values);
    const view = this.push(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    this.accessors.push({ bufferView: view, componentType: 5123, count: values.length, type: "SCALAR", min: [Math.min(...values)], max: [Math.max(...values)], ...extra });
    return this.accessors.length - 1;
  }

  /** A sparse VEC3 FLOAT accessor whose DENSE value equals `dense` (all-zero except element `at`). */
  sparseVec3(count: number, at: number, value: readonly [number, number, number]): number {
    const indexView = this.push(new Uint8Array(new Uint16Array([at]).buffer));
    const valueView = this.push(new Uint8Array(new Float32Array(value).buffer));
    const min = [0, 0, 0].map((zero, c) => Math.min(zero, value[c] ?? 0));
    const max = [0, 0, 0].map((zero, c) => Math.max(zero, value[c] ?? 0));
    this.accessors.push({
      componentType: 5126,
      count,
      type: "VEC3",
      min,
      max,
      sparse: { count: 1, indices: { bufferView: indexView, componentType: 5123 }, values: { bufferView: valueView } },
    });
    return this.accessors.length - 1;
  }

  image(bytes: string | Uint8Array, extra: JsonObject = {}): number {
    const view = this.push(typeof bytes === "string" ? Buffer.from(bytes, "utf8") : bytes);
    this.images.push({ bufferView: view, mimeType: "image/png", ...extra });
    return this.images.length - 1;
  }

  texture(source: number, sampler?: number): number {
    this.textures.push({ source, ...(sampler === undefined ? {} : { sampler }) });
    return this.textures.length - 1;
  }

  material(def: JsonObject = {}): number {
    this.materials.push(def);
    return this.materials.length - 1;
  }

  mesh(primitives: JsonObject[], name = "mesh"): number {
    this.meshes.push({ name, primitives });
    return this.meshes.length - 1;
  }

  node(def: JsonObject): number {
    this.nodes.push(def);
    return this.nodes.length - 1;
  }

  build(options: { glb?: boolean } = {}): Built {
    const bin = new Uint8Array(Buffer.concat(this.chunks));
    const rootNodes = this.nodes.map((_, index) => index).filter((index) => !this.nodes.some((node) => Array.isArray(node["children"]) && (node["children"] as number[]).includes(index)));
    const json: JsonObject = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: rootNodes }],
      ...(this.nodes.length > 0 ? { nodes: this.nodes } : {}),
      ...(this.meshes.length > 0 ? { meshes: this.meshes } : {}),
      ...(this.materials.length > 0 ? { materials: this.materials } : {}),
      ...(this.textures.length > 0 ? { textures: this.textures } : {}),
      ...(this.images.length > 0 ? { images: this.images } : {}),
      ...(this.samplers.length > 0 ? { samplers: this.samplers } : {}),
      ...(this.skins.length > 0 ? { skins: this.skins } : {}),
      ...(this.animations.length > 0 ? { animations: this.animations } : {}),
      ...(this.cameras.length > 0 ? { cameras: this.cameras } : {}),
      accessors: this.accessors,
      bufferViews: this.views,
      buffers: [{ ...(options.glb === true ? {} : { uri: "fixture.bin" }), byteLength: bin.byteLength }],
      ...(this.extensionsUsed.length > 0 ? { extensionsUsed: this.extensionsUsed } : {}),
      ...(this.extensionsRequired.length > 0 ? { extensionsRequired: this.extensionsRequired } : {}),
    };
    return { json, resources: options.glb === true ? {} : { "fixture.bin": bin }, bin };
  }
}

/** A genuinely valid 1x1 RGBA PNG (so the Khronos validator accepts it); different `rgba` => different bytes. */
function png1x1(rgba: readonly [number, number, number, number]): Uint8Array {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);
    const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(typeAndData) >>> 0, 0);
    return Buffer.concat([length, typeAndData, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(6, 9); // RGBA
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(Buffer.from([0, ...rgba]))),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

function glbBytesOf(built: Built): Uint8Array {
  const jsonBytesRaw = Buffer.from(JSON.stringify(built.json), "utf8");
  const jsonBytes = Buffer.concat([jsonBytesRaw, Buffer.alloc((4 - (jsonBytesRaw.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat([Buffer.from(built.bin), Buffer.alloc((4 - (built.bin.byteLength % 4)) % 4)]);
  const total = 12 + 8 + jsonBytes.length + 8 + bin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBytes.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return new Uint8Array(Buffer.concat([header, jsonHeader, jsonBytes, binHeader, bin]));
}

function newIo(): NodeIO {
  const io = new NodeIO();
  io.setLogger(new Logger(Logger.Verbosity.SILENT));
  io.registerDependencies({});
  io.registerExtensions([KHRLightsPunctual, KHRMaterialsUnlit, KHRMaterialsPBRSpecularGlossiness, KHRTextureTransform, KHRMaterialsSpecular]);
  return io;
}

async function parse(built: Built): Promise<Document> {
  return newIo().readJSON({ json: structuredClone(built.json) as unknown as GLTF.IGLTF, resources: built.resources as Record<string, Uint8Array<ArrayBuffer>> });
}

function sha(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value) && !ArrayBuffer.isView(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
  }
  return value;
}

function cleanup(document: Document, built: Built): AssetSafeCleanupEvidence {
  const result = runAssetSafeCleanupOnDocument(document, { json: built.json, identity: IDENTITY, resourceBudget: BUDGET });
  assert.equal(result.status, "COMPLETED", result.status === "FAILED" ? `${result.failureCode}: ${result.reason}` : "");
  if (result.status !== "COMPLETED") {
    throw new Error("unreachable");
  }
  assert.equal(findAssetSafeCleanupEvidenceInvalidity(result.evidence), undefined);
  return result.evidence;
}

const TRI_POSITIONS = [0, 0, 0, 1, 0, 0, 0, 1, 0];
const TRI_INDICES = [0, 1, 2];

/** One triangle primitive: fresh POSITION + index accessors, bound to `material` when given. */
function triangle(fx: Fx, options: { positions?: readonly number[]; material?: number; positionExtra?: JsonObject; texcoord?: boolean } = {}): JsonObject {
  const position = fx.vec(options.positions ?? TRI_POSITIONS, "VEC3", options.positionExtra ?? {});
  const texcoord = options.texcoord === true ? fx.vec([0, 0, 1, 0, 0, 1], "VEC2") : undefined;
  const index = fx.idx(TRI_INDICES);
  return {
    attributes: { POSITION: position, ...(texcoord === undefined ? {} : { TEXCOORD_0: texcoord }) },
    indices: index,
    ...(options.material === undefined ? {} : { material: options.material }),
  };
}

function itemsOf(evidence: AssetSafeCleanupEvidence, locator: string) {
  return evidence.plan.items.filter((item) => item.locator === locator);
}

// ---------------------------------------------------------------------------
// ACCESSORS
// ---------------------------------------------------------------------------

void test("ASC-D1: an unused accessor is pruned; POSITION/indices/morph/skin-IBM/animation input+output accessors are all retained", async () => {
  const fx = new Fx();
  const position = fx.vec(TRI_POSITIONS);
  const indices = fx.idx(TRI_INDICES);
  const morph = fx.vec([0, 0, 0.5, 1, 0, 0.5, 0, 1, 0.5]);
  const ibm = fx.vec([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], "MAT4");
  const timeInput = fx.vec([0, 1], "SCALAR");
  const translationOutput = fx.vec([0, 0, 0, 1, 1, 1]);
  const unused = fx.vec([9, 9, 9, 8, 8, 8, 7, 7, 7]);
  const mesh = fx.mesh([{ attributes: { POSITION: position }, indices, targets: [{ POSITION: morph }] }]);
  const joint = fx.node({ name: "joint" });
  fx.node({ mesh, skin: 0 });
  fx.skins.push({ joints: [joint], inverseBindMatrices: ibm });
  fx.animations.push({ samplers: [{ input: timeInput, output: translationOutput, interpolation: "LINEAR" }], channels: [{ sampler: 0, target: { node: joint, path: "translation" } }] });
  const built = fx.build();
  const document = await parse(built);
  assert.equal(document.getRoot().listAccessors().length, 7);
  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "APPLIED");
  assert.equal(document.getRoot().listAccessors().length, 6);
  assert.deepEqual(
    evidence.plan.items.filter((item) => item.disposition === "AUTO_SAFE").map((item) => [item.locator, item.action, item.reasonCode]),
    [[`accessors[${String(unused)}]`, "PRUNE", "UNREFERENCED_NO_NON_ROOT_REFERRER"]],
  );
  assert.equal(evidence.appliedRemovedPayloadBytes, 36);
  // Every retained accessor is still referenced by its semantic owner.
  const skin = document.getRoot().listSkins()[0];
  assert.ok(skin?.getInverseBindMatrices() !== null);
  const primitive = document.getRoot().listMeshes()[0]?.listPrimitives()[0];
  assert.ok(primitive?.getAttribute("POSITION") !== null && primitive?.getIndices() !== null);
  assert.equal(primitive?.listTargets()[0]?.getAttribute("POSITION") !== null, true);
  const sampler = document.getRoot().listAnimations()[0]?.listSamplers()[0];
  assert.ok(sampler?.getInput() !== null && sampler?.getOutput() !== null);
  // Nodes/scenes/skins/animations/meshes/primitives: untouched.
  assert.equal(evidence.countsBefore.NODE, evidence.countsAfter.NODE);
  assert.equal(evidence.countsBefore.SKIN, evidence.countsAfter.SKIN);
  assert.equal(evidence.countsBefore.ANIMATION, evidence.countsAfter.ANIMATION);
  assert.equal(evidence.countsBefore.MESH, evidence.countsAfter.MESH);
  assert.equal(evidence.countsBefore.PRIMITIVE, evidence.countsAfter.PRIMITIVE);
});

/** Helpers for READ-ONLY-downstream accessor roles (animation sampler I/O, skin inverse-bind matrices): the only accessor kinds B1 may dedup. */
const IDENTITY_MAT4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

void test("ASC-D2: true duplicate animation-sampler and skin-IBM accessors (READ-ONLY downstream) are deduped -- lowest source index survives, every referrer rebinds, payload bytes counted, shared-accessor relationships preserved", async () => {
  const fx = new Fx();
  const position = fx.vec(TRI_POSITIONS);
  const indices = fx.idx(TRI_INDICES);
  const mesh = fx.mesh([{ attributes: { POSITION: position }, indices }]);
  const jointA = fx.node({ name: "jointA" });
  const jointB = fx.node({ name: "jointB" });
  fx.node({ mesh, skin: 0 });
  fx.node({ mesh, skin: 1 });
  const ibmA = fx.vec(IDENTITY_MAT4, "MAT4");
  const ibmB = fx.vec(IDENTITY_MAT4, "MAT4"); // byte-identical duplicate of ibmA
  fx.skins.push({ joints: [jointA], inverseBindMatrices: ibmA }, { joints: [jointB], inverseBindMatrices: ibmB });
  // Animation 0: TWO samplers already SHARING one input accessor (an existing relationship) + distinct outputs.
  const timeA = fx.vec([0, 1], "SCALAR");
  const translationA = fx.vec([0, 0, 0, 1, 1, 1]);
  const scaleA = fx.vec([1, 1, 1, 2, 2, 2]);
  fx.animations.push({
    samplers: [
      { input: timeA, output: translationA },
      { input: timeA, output: scaleA },
    ],
    channels: [
      { sampler: 0, target: { node: jointA, path: "translation" } },
      { sampler: 1, target: { node: jointA, path: "scale" } },
    ],
  });
  // Animation 1: byte-identical input AND translation output (both duplicates).
  const timeB = fx.vec([0, 1], "SCALAR");
  const translationB = fx.vec([0, 0, 0, 1, 1, 1]);
  fx.animations.push({ samplers: [{ input: timeB, output: translationB }], channels: [{ sampler: 0, target: { node: jointB, path: "translation" } }] });
  const built = fx.build();
  const document = await parse(built);
  assert.equal(document.getRoot().listAccessors().length, 9);
  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "APPLIED");
  assert.equal(evidence.countsBefore.ACCESSOR, 9);
  assert.equal(evidence.countsAfter.ACCESSOR, 6);
  assert.equal(evidence.appliedRemovedPayloadBytes, 64 + 8 + 24);
  assert.deepEqual(
    evidence.plan.items.filter((item) => item.action === "DEDUP_DROP").map((item) => [item.sourceIndex, item.survivorIndex]),
    [
      [ibmB, ibmA],
      [timeB, timeA],
      [translationB, translationA],
    ],
  );
  const survivor = itemsOf(evidence, `accessors[${String(timeA)}]`)[0];
  assert.equal(survivor?.action, "DEDUP_SURVIVOR");
  assert.deepEqual(survivor?.absorbedIndices, [timeB]);
  // Every referrer rebinds; the pre-existing shared-input relationship is preserved.
  const skins = document.getRoot().listSkins();
  assert.equal(skins[0]?.getInverseBindMatrices(), skins[1]?.getInverseBindMatrices());
  const [animation0, animation1] = document.getRoot().listAnimations();
  const samplers = [...(animation0?.listSamplers() ?? []), ...(animation1?.listSamplers() ?? [])];
  assert.equal(samplers.length, 3);
  assert.equal(new Set(samplers.map((sampler) => sampler.getInput())).size, 1);
  assert.equal(samplers[0]?.getOutput(), samplers[2]?.getOutput());
  assert.notEqual(samplers[0]?.getOutput(), samplers[1]?.getOutput());
  // The geometry accessors were never candidates.
  assert.equal(evidence.plan.items.filter((item) => item.locator === `accessors[${String(position)}]` || item.locator === `accessors[${String(indices)}]`).length, 0);
  // The survivor keeps its bytes (looked up through its referrer: live accessor indices shift once drops are disposed).
  assert.deepEqual(Array.from(samplers[0]?.getInput()?.getArray() ?? []), [0, 1]);
  assert.deepEqual(Array.from(samplers[0]?.getOutput()?.getArray() ?? []), [0, 0, 0, 1, 1, 1]);
});

void test("ASC-D3: sparse accessors are never deduped even when their dense values equal a dense accessor", async () => {
  const fx = new Fx();
  const joint = fx.node({ name: "target" });
  // Two animations whose translation OUTPUTS are dense-equal (one dense, one sparse); inputs differ so they cannot dedup.
  const time0 = fx.vec([0, 1, 2], "SCALAR");
  const time1 = fx.vec([0, 1, 3], "SCALAR");
  const dense = fx.vec([0, 0, 0, 1, 2, 3, 0, 0, 0]);
  const sparse = fx.sparseVec3(3, 1, [1, 2, 3]);
  fx.animations.push({ samplers: [{ input: time0, output: dense }], channels: [{ sampler: 0, target: { node: joint, path: "translation" } }] });
  fx.animations.push({ samplers: [{ input: time1, output: sparse }], channels: [{ sampler: 0, target: { node: joint, path: "translation" } }] });
  const built = fx.build();
  const document = await parse(built);
  const before = document.getRoot().listAccessors().length;
  const denseArray = document.getRoot().listAccessors()[dense]?.getArray();
  const sparseArray = document.getRoot().listAccessors()[sparse]?.getArray();
  assert.deepEqual(Array.from(denseArray ?? []), Array.from(sparseArray ?? []));
  assert.equal(document.getRoot().listAccessors()[sparse]?.getSparse(), true);
  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "NO_CHANGE");
  assert.equal(document.getRoot().listAccessors().length, before);
  assert.deepEqual(itemsOf(evidence, `accessors[${String(sparse)}]`).map((item) => item.reasonCode), ["SPARSE_ACCESSOR"]);
});

void test("ASC-D4: byte-identical accessors playing DIFFERENT roles are never deduped -- translation vs scale sampler outputs (role mismatch), and POSITION vs NORMAL (geometry hazard)", async () => {
  const fx = new Fx();
  const joint = fx.node({ name: "target" });
  const time0 = fx.vec([0, 1], "SCALAR");
  const time1 = fx.vec([0, 2], "SCALAR");
  const asTranslation = fx.vec([1, 1, 1, 2, 2, 2]);
  const asScale = fx.vec([1, 1, 1, 2, 2, 2]); // byte-identical, but a SCALE output
  fx.animations.push({ samplers: [{ input: time0, output: asTranslation }], channels: [{ sampler: 0, target: { node: joint, path: "translation" } }] });
  fx.animations.push({ samplers: [{ input: time1, output: asScale }], channels: [{ sampler: 0, target: { node: joint, path: "scale" } }] });
  const shared = [0, 0, 1, 0, 0, 1, 0, 0, 1];
  const pos0 = fx.vec(TRI_POSITIONS);
  const normal0 = fx.vec(shared);
  const pos1 = fx.vec(shared); // byte-identical to normal0, but used as POSITION
  const i0 = fx.idx(TRI_INDICES);
  const i1 = fx.idx(TRI_INDICES);
  const mesh0 = fx.mesh([{ attributes: { POSITION: pos0, NORMAL: normal0 }, indices: i0 }]);
  const mesh1 = fx.mesh([{ attributes: { POSITION: pos1 }, indices: i1 }]);
  fx.node({ mesh: mesh0 });
  fx.node({ mesh: mesh1 });
  const built = fx.build();
  const document = await parse(built);
  const before = document.getRoot().listAccessors().length;
  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "NO_CHANGE");
  assert.equal(document.getRoot().listAccessors().length, before);
  assert.deepEqual(
    [asTranslation, asScale].flatMap((index) => itemsOf(evidence, `accessors[${String(index)}]`).map((item) => item.reasonCode)),
    ["REFERRER_ROLE_SIGNATURE_MISMATCH", "REFERRER_ROLE_SIGNATURE_MISMATCH"],
  );
  // The geometry pair (and the identical index accessors) are retained by the downstream-mutation hazard, never merged.
  assert.deepEqual(
    [normal0, pos1, i0, i1].flatMap((index) => itemsOf(evidence, `accessors[${String(index)}]`).map((item) => item.reasonCode)),
    ["DOWNSTREAM_MUTATION_ALIASING_HAZARD", "DOWNSTREAM_MUTATION_ALIASING_HAZARD", "DOWNSTREAM_MUTATION_ALIASING_HAZARD", "DOWNSTREAM_MUTATION_ALIASING_HAZARD"],
  );
});

void test("ASC-D5: accessor name/extras mismatch fails closed; EQUAL extras are compatible (read-only animation-input accessors)", async () => {
  const build = (leftExtra: JsonObject, rightExtra: JsonObject): Built => {
    const fx = new Fx();
    const joint = fx.node({ name: "target" });
    const time0 = fx.vec([0, 1], "SCALAR", leftExtra);
    const out0 = fx.vec([0, 0, 0, 1, 1, 1]);
    const time1 = fx.vec([0, 1], "SCALAR", rightExtra);
    const out1 = fx.vec([0, 0, 0, 2, 2, 2]); // distinct, so only the inputs are dedup candidates
    fx.animations.push({ samplers: [{ input: time0, output: out0 }], channels: [{ sampler: 0, target: { node: joint, path: "translation" } }] });
    fx.animations.push({ samplers: [{ input: time1, output: out1 }], channels: [{ sampler: 0, target: { node: joint, path: "translation" } }] });
    return fx.build();
  };
  for (const [left, right] of [
    [{ name: "a" }, { name: "b" }],
    [{ extras: { k: 1 } }, {}],
    [{ extras: { k: 1 } }, { extras: { k: 2 } }],
  ] as const) {
    const built = build(left, right);
    const document = await parse(built);
    const evidence = cleanup(document, built);
    assert.equal(evidence.outcome, "NO_CHANGE", JSON.stringify([left, right]));
    assert.equal(document.getRoot().listAccessors().length, 4, JSON.stringify([left, right]));
    assert.equal(itemsOf(evidence, "accessors[0]")[0]?.reasonCode, "METADATA_MISMATCH");
    assert.equal(itemsOf(evidence, "accessors[2]")[0]?.reasonCode, "METADATA_MISMATCH");
  }
  const equal = build({ name: "same", extras: { k: 1 } }, { name: "same", extras: { k: 1 } });
  const document = await parse(equal);
  cleanup(document, equal);
  assert.equal(document.getRoot().listAccessors().length, 3, "equal name+extras dedup");
});

void test("ASC-D6: two byte-identical geometry accessors referenced from the SAME mesh are retained (downstream-mutation aliasing hazard)", async () => {
  const fx = new Fx();
  const mesh = fx.mesh([triangle(fx), triangle(fx)]);
  fx.node({ mesh });
  const built = fx.build();
  const document = await parse(built);
  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "NO_CHANGE");
  assert.equal(document.getRoot().listAccessors().length, 4);
  assert.equal(evidence.plan.items.every((item) => item.reasonCode === "DOWNSTREAM_MUTATION_ALIASING_HAZARD"), true);
  assert.equal(evidence.plan.items.every((item) => item.disposition === "NOT_PROVEN_SAFE"), true);
});

// ---------------------------------------------------------------------------
// IMAGES / MATERIALS / TEXTURES / SAMPLERS
// ---------------------------------------------------------------------------

void test("ASC-D7: unreferenced images prune, referenced retain, identical images dedup with materials rebound and texture-info preserved; mimeType/name/extras mismatch never dedups; extras on an unreferenced image fail closed", async () => {
  const fx = new Fx();
  const imageA = fx.image("IDENTICAL-BYTES");
  const imageB = fx.image("IDENTICAL-BYTES"); // dedup candidate of A
  const imageMime = fx.image("IDENTICAL-BYTES", { mimeType: "image/jpeg" }); // same bytes, different mime
  const imageNamed = fx.image("NAMED-BYTES", { name: "one" });
  const imageNamedOther = fx.image("NAMED-BYTES", { name: "two" }); // metadata mismatch
  const imageUnused = fx.image("UNUSED-BYTES");
  const imageExtras = fx.image("EXTRAS-BYTES", { extras: { keep: true } }); // unreferenced but extras
  const textures = [imageA, imageB, imageMime, imageNamed, imageNamedOther].map((image) => fx.texture(image));
  for (const [slot, texture] of textures.entries()) {
    fx.material({ name: `m${String(slot)}`, pbrMetallicRoughness: { baseColorTexture: { index: texture, texCoord: slot === 1 ? 1 : 0 } } });
  }
  const primitives = textures.map((_, material) => triangle(fx, { material }));
  fx.node({ mesh: fx.mesh(primitives) });
  const built = fx.build();
  const document = await parse(built);
  const evidence = cleanup(document, built);
  const remaining = document.getRoot().listTextures();
  // A survives, B dedups into A; mime/named variants and their partners are retained; unused pruned; extras retained.
  assert.equal(remaining.length, 7 - 2);
  assert.equal(itemsOf(evidence, `images[${String(imageUnused)}]`)[0]?.action, "PRUNE");
  assert.equal(itemsOf(evidence, `images[${String(imageExtras)}]`)[0]?.reasonCode, "EXTRAS_PRESENT");
  assert.equal(itemsOf(evidence, `images[${String(imageB)}]`)[0]?.action, "DEDUP_DROP");
  assert.equal(itemsOf(evidence, `images[${String(imageMime)}]`)[0]?.reasonCode, "MIME_TYPE_MISMATCH");
  assert.equal(itemsOf(evidence, `images[${String(imageNamed)}]`)[0]?.reasonCode, "METADATA_MISMATCH");
  const materials = document.getRoot().listMaterials();
  const survivor = remaining.find((texture) => texture.getMimeType() === "image/png" && texture.getName() === "");
  assert.equal(materials[0]?.getBaseColorTexture(), survivor);
  assert.equal(materials[1]?.getBaseColorTexture(), survivor, "material 1 rebound to the survivor");
  assert.equal(materials[1]?.getBaseColorTextureInfo()?.getTexCoord(), 1, "texture-info (texCoord) preserved across the rebind");
  assert.equal(evidence.appliedRemovedPayloadBytes, "IDENTICAL-BYTES".length + "UNUSED-BYTES".length);
});

void test("ASC-D8: an unreferenced material is pruned (its exclusively-owned image cascades); referenced materials retain; duplicate materials are reported, never merged; extras block a material prune", async () => {
  const fx = new Fx();
  const ownedImage = fx.image("OWNED-BY-UNUSED");
  const sharedImage = fx.image("SHARED-IMAGE");
  const ownedTexture = fx.texture(ownedImage);
  const sharedTexture = fx.texture(sharedImage);
  const unused = fx.material({ name: "unused", pbrMetallicRoughness: { baseColorTexture: { index: ownedTexture } }, emissiveTexture: { index: sharedTexture } });
  const unusedWithExtras = fx.material({ name: "keep-me", extras: { keep: true } });
  const usedA = fx.material({ name: "usedA", pbrMetallicRoughness: { baseColorFactor: [0.5, 0.5, 0.5, 1], baseColorTexture: { index: sharedTexture } } });
  const usedB = fx.material({ name: "usedB", pbrMetallicRoughness: { baseColorFactor: [0.5, 0.5, 0.5, 1], baseColorTexture: { index: sharedTexture } } });
  fx.node({ mesh: fx.mesh([triangle(fx, { material: usedA }), triangle(fx, { material: usedB })]) });
  const built = fx.build();
  const document = await parse(built);
  const evidence = cleanup(document, built);
  assert.equal(document.getRoot().listMaterials().length, 3);
  assert.equal(document.getRoot().listTextures().length, 1, "owned image cascades; the shared image stays referenced");
  assert.equal(itemsOf(evidence, `materials[${String(unused)}]`)[0]?.action, "PRUNE");
  assert.equal(itemsOf(evidence, `images[${String(ownedImage)}]`)[0]?.reasonCode, "UNREFERENCED_AFTER_CASCADE");
  assert.equal(itemsOf(evidence, `materials[${String(unusedWithExtras)}]`)[0]?.reasonCode, "EXTRAS_PRESENT");
  const duplicate = itemsOf(evidence, `materials[${String(usedB)}]`)[0];
  assert.equal(duplicate?.action, "REPORT_DUPLICATE");
  assert.equal(duplicate?.survivorIndex, usedA);
  assert.equal(duplicate?.disposition, "REPORT_ONLY");
  // Both used materials are still bound to their primitives; nothing was merged.
  const primitives = document.getRoot().listMeshes()[0]?.listPrimitives() ?? [];
  assert.notEqual(primitives[0]?.getMaterial(), primitives[1]?.getMaterial());
});

void test("ASC-D9: unreferenced texture declarations and samplers are REPORT-ONLY (JSON-level, never Document entities); duplicate samplers are reported, never merged", async () => {
  const fx = new Fx();
  const image = fx.image("IMG");
  fx.samplers.push({ magFilter: 9729 }, { magFilter: 9729 }, { magFilter: 9728 });
  const usedTexture = fx.texture(image, 0);
  fx.texture(image, 1); // unreferenced texture declaration
  const material = fx.material({ pbrMetallicRoughness: { baseColorTexture: { index: usedTexture } } });
  fx.node({ mesh: fx.mesh([triangle(fx, { material })]) });
  const built = fx.build();
  const document = await parse(built);
  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "NO_CHANGE");
  assert.deepEqual(
    evidence.plan.items.map((item) => [item.locator, item.action, item.disposition]),
    [
      ["textures[1]", "REPORT_UNREFERENCED", "REPORT_ONLY"],
      ["samplers[1]", "REPORT_DUPLICATE", "REPORT_ONLY"],
      ["samplers[2]", "REPORT_UNREFERENCED", "REPORT_ONLY"],
    ],
  );
  assert.equal(evidence.countsAfter.TEXTURE_DECLARATION, 2);
  assert.equal(evidence.countsAfter.SAMPLER_DECLARATION, 3);
});

// ---------------------------------------------------------------------------
// OPAQUE EXTENSIONS / REPORT-ONLY CLASSES
// ---------------------------------------------------------------------------

void test("ASC-D10: an unregistered (opaque) extension disables AUTO_SAFE cleanup for every mutable class and is recorded by name; a REGISTERED extension does not", async () => {
  const build = (extensions: string[]): Built => {
    const fx = new Fx();
    fx.vec([5, 5, 5, 6, 6, 6, 7, 7, 7]); // unused accessor
    fx.image("UNUSED-IMG");
    fx.material({ name: "unused" });
    fx.node({ mesh: fx.mesh([triangle(fx)]) });
    fx.extensionsUsed = extensions;
    return fx.build();
  };
  const opaque = build(["KHR_texture_basisu", "KHR_materials_unlit"]);
  const opaqueDocument = await parse(opaque);
  const blocked = cleanup(opaqueDocument, opaque);
  assert.equal(blocked.outcome, "NO_CHANGE");
  assert.equal(blocked.plan.opaqueExtensionBlock.blocked, true);
  assert.deepEqual(blocked.plan.opaqueExtensionBlock.unregisteredExtensionNames, ["KHR_texture_basisu"]);
  assert.deepEqual(blocked.plan.opaqueExtensionBlock.affectedClasses, ["ACCESSOR", "IMAGE", "MATERIAL"]);
  assert.equal(blocked.countsAfter.ACCESSOR, blocked.countsBefore.ACCESSOR);
  assert.equal(blocked.countsAfter.IMAGE, 1);
  assert.equal(blocked.countsAfter.MATERIAL, 1);
  assert.equal(blocked.plan.items.filter((item) => item.reasonCode === "OPAQUE_EXTENSION_PRESENT").length, 3);

  const registered = build(["KHR_materials_unlit"]);
  const registeredDocument = await parse(registered);
  const open = cleanup(registeredDocument, registered);
  assert.equal(open.plan.opaqueExtensionBlock.blocked, false);
  assert.equal(open.outcome, "APPLIED");
  assert.equal(open.countsAfter.IMAGE, 0);
  assert.equal(open.countsAfter.MATERIAL, 0);
});

void test("ASC-D11: meshes/cameras/skins/nodes/scenes/animations are never mutated -- unreferenced ones are report-only", async () => {
  const fx = new Fx();
  const used = fx.mesh([triangle(fx)], "used");
  fx.mesh([triangle(fx)], "unreferenced-mesh");
  fx.node({ mesh: used });
  fx.cameras.push({ type: "perspective", perspective: { yfov: 1, znear: 0.1 } });
  fx.skins.push({ joints: [0] });
  const built = fx.build();
  const document = await parse(built);
  const evidence = cleanup(document, built);
  assert.equal(evidence.countsAfter.MESH, 2);
  assert.equal(evidence.countsAfter.CAMERA, 1);
  assert.equal(evidence.countsAfter.SKIN, 1);
  assert.equal(evidence.countsAfter.NODE, evidence.countsBefore.NODE);
  assert.equal(evidence.countsAfter.SCENE, evidence.countsBefore.SCENE);
  assert.equal(evidence.countsAfter.PRIMITIVE, evidence.countsBefore.PRIMITIVE);
  const reported = evidence.plan.items.filter((item) => item.resourceClass === "MESH" || item.resourceClass === "CAMERA" || item.resourceClass === "SKIN");
  assert.deepEqual(
    reported.map((item) => [item.locator, item.disposition, item.reasonCode]),
    [
      ["meshes[1]", "REPORT_ONLY", "LOCATOR_IDENTITY_PRESERVATION"],
      ["cameras[0]", "REPORT_ONLY", "LOCATOR_IDENTITY_PRESERVATION"],
      ["skins[0]", "REPORT_ONLY", "LOCATOR_IDENTITY_PRESERVATION"],
    ],
  );
});

// ---------------------------------------------------------------------------
// GENERAL: determinism, idempotence, immutability, re-parse, validator, equivalence
// ---------------------------------------------------------------------------

/** A valid, mixed fixture: duplicates + unused accessor/image/material + everything retained elsewhere. */
function mixedFixture(): Fx {
  const fx = new Fx();
  const image = fx.image(png1x1([255, 0, 0, 255]));
  const duplicateImage = fx.image(png1x1([255, 0, 0, 255]));
  fx.image(png1x1([0, 0, 255, 255]));
  const texture = fx.texture(image);
  const duplicateTexture = fx.texture(duplicateImage);
  const materialA = fx.material({ name: "a", pbrMetallicRoughness: { baseColorTexture: { index: texture } } });
  const materialB = fx.material({ name: "b", pbrMetallicRoughness: { baseColorTexture: { index: duplicateTexture } } });
  fx.material({ name: "unused" });
  fx.vec([9, 9, 9, 8, 8, 8, 7, 7, 7]); // unused accessor
  const mesh0 = fx.mesh([triangle(fx, { material: materialA, texcoord: true })], "m0");
  const mesh1 = fx.mesh([triangle(fx, { material: materialB, texcoord: true })], "m1");
  fx.node({ mesh: mesh0 });
  fx.node({ mesh: mesh1 });
  return fx;
}

void test("ASC-D12: cleanup is deterministic across independent parses and IDEMPOTENT (a second pass over the cleaned Document removes nothing)", async () => {
  const built = mixedFixture().build();
  const first = cleanup(await parse(built), built);
  const second = cleanup(await parse(built), built);
  assert.deepEqual(first, second);
  assert.equal(first.outcome, "APPLIED");
  assert.equal(first.secondPassPlannedRemovalCount, 0);

  const document = await parse(built);
  cleanup(document, built);
  const again = cleanup(document, built);
  assert.equal(again.outcome, "NO_CHANGE");
  assert.equal(again.appliedRemovalCount, 0);
  assert.deepEqual(again.countsBefore, again.countsAfter);
  // A second application makes no further change to the inventory either.
  assert.deepEqual(buildAssetSafeCleanupSnapshot(document, built.json), buildAssetSafeCleanupSnapshot(document, built.json));
});

void test("ASC-D13: SOURCE IMMUTABILITY -- source bytes hash and source JSON are unchanged (JSON is deep-frozen), and the derived Document alone changes", async () => {
  const built = mixedFixture().build();
  const binBefore = sha(built.bin);
  const resourceHashesBefore = Object.fromEntries(Object.entries(built.resources).map(([uri, bytes]) => [uri, sha(bytes)]));
  const jsonBefore = JSON.stringify(built.json);
  deepFreeze(built.json);
  const document = await newIo().readJSON({ json: built.json as unknown as GLTF.IGLTF, resources: built.resources as Record<string, Uint8Array<ArrayBuffer>> });
  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "APPLIED");
  assert.equal(sha(built.bin), binBefore);
  assert.deepEqual(Object.fromEntries(Object.entries(built.resources).map(([uri, bytes]) => [uri, sha(bytes)])), resourceHashesBefore);
  assert.equal(JSON.stringify(built.json), jsonBefore);
  // A fresh parse of the same source still sees the ORIGINAL inventory.
  const fresh = await newIo().readJSON({ json: built.json as unknown as GLTF.IGLTF, resources: built.resources as Record<string, Uint8Array<ArrayBuffer>> });
  assert.equal(fresh.getRoot().listAccessors().length, evidence.countsBefore.ACCESSOR);
});

void test("ASC-D14: original inventory minus EXACTLY the removed safe items -- and the cleaned Document re-parses cleanly and passes the Khronos validator", async () => {
  const built = mixedFixture().build();
  const document = await parse(built);
  const inventoryBefore = {
    accessors: document.getRoot().listAccessors().map((accessor) => sha(new Uint8Array(accessor.getArray()?.buffer ?? new ArrayBuffer(0), accessor.getArray()?.byteOffset ?? 0, accessor.getArray()?.byteLength ?? 0))),
    images: document.getRoot().listTextures().map((texture) => sha(texture.getImage() ?? new Uint8Array())),
    materials: document.getRoot().listMaterials().map((material) => material.getName()),
  };
  const evidence = cleanup(document, built);
  const removed = evidence.plan.items.filter((item) => item.disposition === "AUTO_SAFE" && (item.action === "PRUNE" || item.action === "DEDUP_DROP"));
  const removedIndices = (resourceClass: string): number[] => removed.filter((item) => item.resourceClass === resourceClass).map((item) => item.sourceIndex);
  const expected = <T>(list: readonly T[], drop: readonly number[]): T[] => list.filter((_, index) => !drop.includes(index));
  const after = {
    accessors: document.getRoot().listAccessors().map((accessor) => sha(new Uint8Array(accessor.getArray()?.buffer ?? new ArrayBuffer(0), accessor.getArray()?.byteOffset ?? 0, accessor.getArray()?.byteLength ?? 0))),
    images: document.getRoot().listTextures().map((texture) => sha(texture.getImage() ?? new Uint8Array())),
    materials: document.getRoot().listMaterials().map((material) => material.getName()),
  };
  assert.deepEqual(after.accessors, expected(inventoryBefore.accessors, removedIndices("ACCESSOR")));
  assert.deepEqual(after.images, expected(inventoryBefore.images, removedIndices("IMAGE")));
  assert.deepEqual(after.materials, expected(inventoryBefore.materials, removedIndices("MATERIAL")));
  assert.deepEqual(after.materials, ["a", "b"]);

  // Derived Document re-parses (write -> read round trip) with the same inventory.
  const io = newIo();
  const glb = await io.writeBinary(document);
  const reparsed = await io.readBinary(glb);
  assert.equal(reparsed.getRoot().listAccessors().length, after.accessors.length);
  assert.equal(reparsed.getRoot().listTextures().length, after.images.length);
  assert.equal(reparsed.getRoot().listMaterials().length, after.materials.length);

  // Khronos validator acceptance (real worker-thread job), for source AND derived.
  const runner = new ProcessingJobRunner(createIntakeTrustedWorkerEntrypoints());
  for (const [label, rootBytes] of [
    ["derived", glb],
    ["source", glbBytesOf(mixedFixture().build({ glb: true }))],
  ] as const) {
    const outcome = await startGltfValidatorJob({ runner, rootBytes, format: "glb", uri: `${label}.glb`, resourceMap: {}, timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
    assert.equal(outcome.state, "SUCCEEDED", label);
    if (outcome.state === "SUCCEEDED") {
      assert.deepEqual(outcome.diagnostics.filter((entry) => entry.diagnostic.severity === "error"), [], `${label} must carry no validator error`);
    }
  }
});

void test("ASC-D15: downstream geometry equivalence -- every primitive's POSITION/index bytes and its RSP-6B preparation result are identical with and without cleanup", async () => {
  const built = mixedFixture().build();
  const uncleaned = await parse(built);
  const cleaned = await parse(built);
  cleanup(cleaned, built);
  const prepare = (document: Document, meshIndex: number) => {
    const primitive = document.getRoot().listMeshes()[meshIndex]?.listPrimitives()[0];
    assert.ok(primitive !== undefined);
    return { primitive, result: prepareGeometryForPrimitive(primitive, {
      identity: {
        sourceGraphHash: IDENTITY.sourceGraphHash,
        primitiveLocatorValue: createPrimitiveStructuralLocator(IDENTITY.sourceGraphHash, meshIndex, 0).value,
        meshLocatorValue: createMeshStructuralLocator(IDENTITY.sourceGraphHash, meshIndex).value,
      },
      maxTriangleCountForDeepAnalysis: 1_000_000,
      applyAutoSafeRepairs: true,
    }) };
  };
  for (const meshIndex of [0, 1]) {
    const before = prepare(uncleaned, meshIndex);
    const after = prepare(cleaned, meshIndex);
    assert.deepStrictEqual(after.result.preparationResult, before.result.preparationResult);
    assert.deepEqual(Array.from(after.primitive.getAttribute("POSITION")?.getArray() ?? []), Array.from(before.primitive.getAttribute("POSITION")?.getArray() ?? []));
    assert.deepEqual(Array.from(after.primitive.getIndices()?.getArray() ?? []), Array.from(before.primitive.getIndices()?.getArray() ?? []));
  }
});

void test("ASC-D16: a stale plan (a referrer appeared after planning) fails closed with NO mutation; an exceeded resource budget fails closed before any analysis", async () => {
  const fx = new Fx();
  fx.vec([9, 9, 9, 8, 8, 8, 7, 7, 7]);
  fx.node({ mesh: fx.mesh([triangle(fx)]) });
  const built = fx.build();
  const document = await parse(built);
  const planned = planAssetSafeCleanup(buildAssetSafeCleanupSnapshot(document, built.json));
  assert.equal(planned.status, "PLANNED");
  if (planned.status !== "PLANNED") {
    return;
  }
  assert.equal(listAssetSafeCleanupMutations(planned.plan).length, 1);
  const unusedAccessor = document.getRoot().listAccessors()[0];
  assert.ok(unusedAccessor !== undefined);
  document.getRoot().listMeshes()[0]?.listPrimitives()[0]?.setAttribute("COLOR_0", unusedAccessor);
  const applied = applyAssetSafeCleanupPlan(document, planned.plan);
  assert.equal(applied.status, "FAILED");
  assert.equal(applied.status === "FAILED" ? applied.failureCode : "", "APPLICATION_PRECONDITION_FAILED");
  assert.equal(document.getRoot().listAccessors().length, 3);
  assert.equal(unusedAccessor.isDisposed(), false);

  const tooSmall = runAssetSafeCleanupOnDocument(await parse(built), { json: built.json, identity: IDENTITY, resourceBudget: { maxResourceCount: 1, maxHashedBytes: 1_000_000 } });
  assert.equal(tooSmall.status, "FAILED");
  assert.equal(tooSmall.status === "FAILED" ? tooSmall.failureCode : "", "RESOURCE_LIMIT");
  const tooManyBytes = runAssetSafeCleanupOnDocument(await parse(built), { json: built.json, identity: IDENTITY, resourceBudget: { maxResourceCount: 100, maxHashedBytes: 1 } });
  assert.equal(tooManyBytes.status === "FAILED" ? tooManyBytes.failureCode : "", "RESOURCE_LIMIT");
});

void test("ASC-D17: the registered-extension boundary equals the five classes every intake worker registers (drift guard)", () => {
  assert.deepEqual([...ASSET_SAFE_CLEANUP_REGISTERED_EXTENSION_NAMES], [
    "KHR_lights_punctual",
    "KHR_materials_pbrSpecularGlossiness",
    "KHR_materials_specular",
    "KHR_materials_unlit",
    "KHR_texture_transform",
  ]);
  for (const worker of ["asset-safe-cleanup-worker.ts", "geometry-candidate-worker.ts", "geometry-preparation-worker.ts"]) {
    const source = readFileSync(new URL(`./${worker}`, import.meta.url), "utf8");
    for (const className of ["KHRLightsPunctual", "KHRMaterialsUnlit", "KHRMaterialsPBRSpecularGlossiness", "KHRTextureTransform", "KHRMaterialsSpecular"]) {
      assert.ok(source.includes(`    ${className},`), `${worker} must register ${className}`);
    }
    const registrations = source.match(/registerExtensions\(\[([^\]]*)\]/s)?.[1] ?? "";
    assert.equal(registrations.split(",").map((entry) => entry.trim()).filter((entry) => entry.length > 0).length, 5, `${worker} registers exactly five extensions`);
  }
});

// ---------------------------------------------------------------------------
// CORR1 BLOCKER 1: B1 must never CREATE sharing for downstream-mutable geometry
// ---------------------------------------------------------------------------

/** RSP-6B preparation of ONE real primitive (auto-safe repairs applied) -- the downstream stage that mutates accessors in place. */
function prepareOne(primitive: Primitive, meshIndex: number) {
  return prepareGeometryForPrimitive(primitive, {
    identity: {
      sourceGraphHash: IDENTITY.sourceGraphHash,
      primitiveLocatorValue: createPrimitiveStructuralLocator(IDENTITY.sourceGraphHash, meshIndex, 0).value,
      meshLocatorValue: createMeshStructuralLocator(IDENTITY.sourceGraphHash, meshIndex).value,
    },
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
  });
}

const QUAD_POSITIONS = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0];
const QUAD_NORMALS = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
const QUAD_UVS = [0, 0, 1, 0, 0, 1, 1, 1];

/**
 * Two DISTINCT meshes whose POSITION / NORMAL / TEXCOORD_0 accessors are
 * byte-identical but whose index usage differs: mesh A references only
 * vertices 0..2 (vertex 3 is unreferenced -- RSP-6B prunes it, rewriting
 * every vertex accessor IN PLACE), mesh B references all four.
 */
function crossMeshVertexAliasFixture(): Fx {
  const fx = new Fx();
  const vertexAttributes = (): JsonObject => ({
    POSITION: fx.vec(QUAD_POSITIONS),
    NORMAL: fx.vec(QUAD_NORMALS),
    TEXCOORD_0: fx.vec(QUAD_UVS, "VEC2"),
  });
  const meshA = fx.mesh([{ attributes: vertexAttributes(), indices: fx.idx([0, 1, 2]) }], "A");
  const meshB = fx.mesh([{ attributes: vertexAttributes(), indices: fx.idx([0, 1, 2, 2, 1, 3]) }], "B");
  fx.node({ mesh: meshA });
  fx.node({ mesh: meshB });
  return fx;
}

function primitiveOf(document: Document, meshIndex: number): Primitive {
  const primitive = document.getRoot().listMeshes()[meshIndex]?.listPrimitives()[0];
  assert.ok(primitive !== undefined);
  return primitive;
}

function geometryBytesOf(primitive: Primitive): { readonly [key: string]: readonly number[] } {
  const read = (accessor: Accessor | null): number[] => Array.from(accessor?.getArray() ?? []);
  return {
    POSITION: read(primitive.getAttribute("POSITION")),
    NORMAL: read(primitive.getAttribute("NORMAL")),
    TEXCOORD_0: read(primitive.getAttribute("TEXCOORD_0")),
    indices: read(primitive.getIndices()),
  };
}

void test("ASC-D18: cross-mesh byte-identical POSITION/NORMAL/TEXCOORD accessors are NOT merged (DOWNSTREAM_MUTATION_ALIASING_HAZARD) -- preparing ONLY mesh A never touches mesh B", async () => {
  const built = crossMeshVertexAliasFixture().build();
  const binBefore = sha(built.bin);
  const jsonBefore = JSON.stringify(built.json);
  const document = await parse(built);
  assert.equal(document.getRoot().listAccessors().length, 8);
  const meshBBefore = geometryBytesOf(primitiveOf(document, 1));
  assert.deepEqual(meshBBefore["POSITION"], QUAD_POSITIONS);

  // 1. Cleanup retains every geometry accessor, reason-coded.
  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "NO_CHANGE");
  assert.equal(evidence.appliedRemovalCount, 0);
  assert.equal(evidence.appliedRemovedPayloadBytes, 0);
  assert.equal(document.getRoot().listAccessors().length, 8);
  for (const index of [0, 1, 2, 4, 5, 6]) {
    const [entry] = itemsOf(evidence, `accessors[${String(index)}]`);
    assert.equal(entry?.disposition, "NOT_PROVEN_SAFE", `accessors[${String(index)}]`);
    assert.equal(entry?.reasonCode, "DOWNSTREAM_MUTATION_ALIASING_HAZARD", `accessors[${String(index)}]`);
  }

  // 2. No new sharing: A and B own DISJOINT accessors.
  const primitiveA = primitiveOf(document, 0);
  const primitiveB = primitiveOf(document, 1);
  for (const semantic of ["POSITION", "NORMAL", "TEXCOORD_0"]) {
    const accessorA = primitiveA.getAttribute(semantic);
    const accessorB = primitiveB.getAttribute(semantic);
    assert.ok(accessorA !== null && accessorB !== null);
    assert.notEqual(accessorA, accessorB, semantic);
    assert.equal(accessorA.listParents().filter((parent) => parent instanceof Primitive).length, 1, `${semantic} A parents`);
    assert.equal(accessorB.listParents().filter((parent) => parent instanceof Primitive).length, 1, `${semantic} B parents`);
  }
  assert.notEqual(primitiveA.getIndices(), primitiveB.getIndices());

  // 3. Downstream mutation isolation: prepare ONLY A (RSP-6B prunes A's unreferenced vertex IN PLACE).
  const prepared = prepareOne(primitiveA, 0);
  assert.equal(prepared.mutationApplied, true);
  assert.ok(prepared.appliedRepairKinds.includes("UNREFERENCED_VERTEX_PRUNE"));
  const meshAAfter = geometryBytesOf(primitiveA);
  assert.equal(meshAAfter["POSITION"]?.length, 9, "A was really repaired");
  assert.equal(meshAAfter["NORMAL"]?.length, 9);
  assert.equal(meshAAfter["TEXCOORD_0"]?.length, 6);
  assert.deepEqual(meshAAfter["indices"], [0, 1, 2]);

  // 4. B's POSITION/NORMAL/TEXCOORD bytes, indices, accessor count and relationships are UNCHANGED.
  assert.deepEqual(geometryBytesOf(primitiveB), meshBBefore);
  assert.equal(document.getRoot().listAccessors().length, 8);
  assert.equal(primitiveB.getAttribute("POSITION")?.getCount(), 4);
  assert.equal(primitiveB.getAttribute("NORMAL")?.getCount(), 4);
  assert.equal(primitiveB.getAttribute("TEXCOORD_0")?.getCount(), 4);
  assert.equal(primitiveB.getIndices()?.getCount(), 6);
  for (const accessor of [primitiveB.getAttribute("POSITION"), primitiveB.getAttribute("NORMAL"), primitiveB.getAttribute("TEXCOORD_0"), primitiveB.getIndices()]) {
    assert.ok(accessor !== null && accessor !== undefined && !accessor.isDisposed());
    const owners = accessor.listParents().filter((parent) => !(parent instanceof Root));
    assert.equal(owners.length, 1);
    assert.equal(owners[0], primitiveB);
  }

  // 5. Source bytes stay immutable, and a fresh parse still sees the ORIGINAL inventory.
  assert.equal(sha(built.bin), binBefore);
  assert.equal(JSON.stringify(built.json), jsonBefore);
  const fresh = await parse(built);
  assert.equal(fresh.getRoot().listAccessors().length, 8);
  assert.deepEqual(geometryBytesOf(primitiveOf(fresh, 1)), meshBBefore);

  // 6. Idempotence: cleaning the already-cleaned Document changes nothing and reports the same hazard retention.
  const again = cleanup(document, built);
  assert.equal(again.outcome, "NO_CHANGE");
  assert.equal(again.secondPassPlannedRemovalCount, 0);
});

void test("ASC-D18b: CONTROL -- the hazard is real: had A and B shared accessors, RSP-6B preparing ONLY A would corrupt B (if this ever fails, 6B stopped mutating in place and the B1 hazard rule may be revisited)", async () => {
  const built = crossMeshVertexAliasFixture().build();
  const document = await parse(built);
  const primitiveA = primitiveOf(document, 0);
  const primitiveB = primitiveOf(document, 1);
  // Simulate the OLD B1 behavior: rebind B onto A's vertex accessors.
  for (const semantic of ["POSITION", "NORMAL", "TEXCOORD_0"]) {
    const shared = primitiveA.getAttribute(semantic);
    assert.ok(shared !== null);
    primitiveB.setAttribute(semantic, shared);
  }
  const indicesOfB = Array.from(primitiveB.getIndices()?.getArray() ?? []);
  assert.deepEqual(indicesOfB, [0, 1, 2, 2, 1, 3]);
  prepareOne(primitiveA, 0);
  // B now indexes vertex 3 of a 3-vertex accessor: corrupted by A's preparation.
  assert.equal(primitiveB.getAttribute("POSITION")?.getCount(), 3);
  assert.equal(Math.max(...indicesOfB) >= (primitiveB.getAttribute("POSITION")?.getCount() ?? 0), true);
});

void test("ASC-D19: cross-mesh byte-identical INDEX accessors are NOT merged -- preparing ONLY mesh C (degenerate-triangle removal rewrites its indices in place) leaves mesh D's indices, vertices and accessor relationships unchanged", async () => {
  const build = (): Built => {
    const fx = new Fx();
    const degenerateIndices = [0, 1, 2, 0, 0, 1]; // triangle 2 repeats a vertex: degenerate
    const meshC = fx.mesh([{ attributes: { POSITION: fx.vec(TRI_POSITIONS) }, indices: fx.idx(degenerateIndices) }], "C");
    const meshD = fx.mesh([{ attributes: { POSITION: fx.vec([0, 0, 1, 1, 0, 1, 0, 1, 1]) }, indices: fx.idx(degenerateIndices) }], "D");
    fx.node({ mesh: meshC });
    fx.node({ mesh: meshD });
    return fx.build();
  };
  const built = build();
  const binBefore = sha(built.bin);
  const document = await parse(built);
  const primitiveC = primitiveOf(document, 0);
  const primitiveD = primitiveOf(document, 1);
  const meshDBefore = geometryBytesOf(primitiveD);
  assert.deepEqual(meshDBefore["indices"], [0, 1, 2, 0, 0, 1]);

  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "NO_CHANGE");
  assert.equal(document.getRoot().listAccessors().length, 4);
  for (const index of [1, 3]) {
    const [entry] = itemsOf(evidence, `accessors[${String(index)}]`);
    assert.equal(entry?.disposition, "NOT_PROVEN_SAFE", `accessors[${String(index)}]`);
    assert.equal(entry?.reasonCode, "DOWNSTREAM_MUTATION_ALIASING_HAZARD", `accessors[${String(index)}]`);
  }
  assert.notEqual(primitiveC.getIndices(), primitiveD.getIndices());

  const prepared = prepareOne(primitiveC, 0);
  assert.equal(prepared.mutationApplied, true);
  assert.ok(prepared.appliedRepairKinds.includes("DEGENERATE_TRIANGLE_REMOVAL"));
  assert.deepEqual(Array.from(primitiveC.getIndices()?.getArray() ?? []), [0, 1, 2], "C was really repaired");

  assert.deepEqual(geometryBytesOf(primitiveD), meshDBefore);
  assert.equal(primitiveD.getIndices()?.getCount(), 6);
  assert.equal(document.getRoot().listAccessors().length, 4);
  const indexOwners = primitiveD.getIndices()?.listParents().filter((parent) => !(parent instanceof Root)) ?? [];
  assert.equal(indexOwners.length, 1);
  assert.equal(indexOwners[0], primitiveD);
  assert.equal(sha(built.bin), binBefore);

  // CONTROL: had the index accessor been shared, preparing C would have truncated D's indices too.
  const aliased = await parse(built);
  const aliasedC = primitiveOf(aliased, 0);
  const aliasedD = primitiveOf(aliased, 1);
  const sharedIndices = aliasedC.getIndices();
  assert.ok(sharedIndices !== null);
  aliasedD.setIndices(sharedIndices);
  prepareOne(aliasedC, 0);
  assert.equal(aliasedD.getIndices()?.getCount(), 3, "control: the shared index accessor WAS rewritten under D");
});

void test("ASC-D20: defense in depth -- a plan built from a LYING snapshot (geometry roles disguised as read-only) that merges primitive-owned accessors is refused by the applier BEFORE any mutation", async () => {
  const built = crossMeshVertexAliasFixture().build();
  const document = await parse(built);
  const snapshot = buildAssetSafeCleanupSnapshot(document, built.json);
  const disguised: AssetSafeCleanupSnapshot = {
    ...snapshot,
    accessors: snapshot.accessors.map((fact) => (fact.index === 0 || fact.index === 4 ? { ...fact, referrers: [{ kind: "ANIMATION_SAMPLER_INPUT" as const }] } : fact)),
  };
  const planned = planAssetSafeCleanup(disguised);
  assert.equal(planned.status, "PLANNED");
  if (planned.status !== "PLANNED") {
    return;
  }
  assert.deepEqual(
    listAssetSafeCleanupMutations(planned.plan).map((item) => [item.locator, item.action, item.survivorIndex]),
    [["accessors[4]", "DEDUP_DROP", 0]],
  );
  const primitiveA = primitiveOf(document, 0);
  const primitiveB = primitiveOf(document, 1);
  const positionA = primitiveA.getAttribute("POSITION");
  const positionB = primitiveB.getAttribute("POSITION");
  const applied = applyAssetSafeCleanupPlan(document, planned.plan);
  assert.equal(applied.status, "FAILED");
  assert.equal(applied.status === "FAILED" ? applied.failureCode : "", "APPLICATION_PRECONDITION_FAILED");
  assert.match(applied.status === "FAILED" ? applied.reason : "", /DOWNSTREAM_MUTATION_ALIASING_HAZARD/);
  // NO mutation happened: nothing disposed, nothing rebound, no sharing created.
  assert.equal(document.getRoot().listAccessors().length, 8);
  assert.equal(primitiveA.getAttribute("POSITION"), positionA);
  assert.equal(primitiveB.getAttribute("POSITION"), positionB);
  assert.notEqual(positionA, positionB);
  assert.equal(positionB?.isDisposed(), false);
});

void test("ASC-D21: drift guard -- the ONLY in-place (non-cloning, non-fresh) accessor mutation in the intake package is RSP-6B geometry preparation (the reason B1 treats primitive attribute/index accessors as alias-sensitive)", () => {
  const sourceDir = new URL("./", import.meta.url);
  const inPlaceSites: string[] = [];
  for (const name of readdirSync(sourceDir).filter((entry) => entry.endsWith(".ts") && !entry.endsWith(".test.ts"))) {
    // Comment lines dropped; the rest joined so a `.clone()` / `.createAccessor()` chain split across lines is still one expression.
    const code = readFileSync(new URL(name, sourceDir), "utf8")
      .split(/\r?\n/)
      .filter((line) => {
        const trimmed = line.trim();
        return !(trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*"));
      })
      .join("\n");
    for (const match of code.matchAll(/\.setArray\(/g)) {
      // The statement this call belongs to: a chain rooted at `.clone()` or a brand-new `.createAccessor(...)` mutates a FRESH accessor, never a shared one.
      const before = code.slice(0, match.index);
      const statement = before.slice(Math.max(before.lastIndexOf(";"), before.lastIndexOf("{"), before.lastIndexOf("}")) + 1);
      if (!/\.clone\(\)|\.createAccessor\(/.test(statement)) {
        inPlaceSites.push(name);
      }
    }
  }
  assert.deepEqual(
    inPlaceSites,
    ["geometry-preparation-adapter.ts", "geometry-preparation-adapter.ts", "geometry-preparation-adapter.ts"],
    "an in-place accessor mutation site appeared or moved: B1's alias-hazard rule must be re-derived",
  );
});

void test("ASC-D22: read-only accessor dedup stays AUTO_SAFE, is idempotent, keeps source bytes immutable, and fails closed under an opaque extension", async () => {
  const build = (extensions: string[]): Built => {
    const fx = new Fx();
    const joint = fx.node({ name: "target" });
    const time0 = fx.vec([0, 1], "SCALAR");
    const out0 = fx.vec([0, 0, 0, 1, 1, 1]);
    const time1 = fx.vec([0, 1], "SCALAR");
    const out1 = fx.vec([0, 0, 0, 2, 2, 2]);
    fx.animations.push({ samplers: [{ input: time0, output: out0 }], channels: [{ sampler: 0, target: { node: joint, path: "translation" } }] });
    fx.animations.push({ samplers: [{ input: time1, output: out1 }], channels: [{ sampler: 0, target: { node: joint, path: "translation" } }] });
    fx.extensionsUsed = extensions;
    return fx.build();
  };
  const built = build([]);
  const binBefore = sha(built.bin);
  deepFreeze(built.json);
  const document = await newIo().readJSON({ json: built.json as unknown as GLTF.IGLTF, resources: built.resources as Record<string, Uint8Array<ArrayBuffer>> });
  const evidence = cleanup(document, built);
  assert.equal(evidence.outcome, "APPLIED");
  assert.equal(evidence.countsAfter.ACCESSOR, 3);
  assert.equal(evidence.appliedRemovedPayloadBytes, 8);
  assert.equal(evidence.secondPassPlannedRemovalCount, 0);
  const again = cleanup(document, built);
  assert.equal(again.outcome, "NO_CHANGE");
  assert.equal(sha(built.bin), binBefore);
  const [animation0, animation1] = document.getRoot().listAnimations();
  assert.equal(animation0?.listSamplers()[0]?.getInput(), animation1?.listSamplers()[0]?.getInput());

  const opaque = build(["EXT_rsp6gb_opaque_probe"]);
  const opaqueDocument = await parse(opaque);
  const blocked = cleanup(opaqueDocument, opaque);
  assert.equal(blocked.outcome, "NO_CHANGE");
  assert.equal(blocked.plan.opaqueExtensionBlock.blocked, true);
  assert.equal(blocked.countsAfter.ACCESSOR, 4);
  assert.equal(blocked.plan.items.every((item) => item.disposition !== "AUTO_SAFE"), true);
});

// ---------------------------------------------------------------------------
// JOB / WORKER (real worker_threads)
// ---------------------------------------------------------------------------

function jobPayload(built: Built, format: "gltf" | "glb" = "gltf", overrides: Partial<{ resourceBudget: { maxResourceCount: number; maxHashedBytes: number } }> = {}): AssetSafeCleanupWorkerPayload {
  if (format === "glb") {
    const glbBuilt = mixedFixture().build({ glb: true });
    return { format: "glb", glbBytes: glbBytesOf(glbBuilt), gltfJson: glbBuilt.json, identity: IDENTITY, resourceBudget: overrides.resourceBudget ?? BUDGET };
  }
  return { format: "gltf", gltfJson: built.json, resourceMap: built.resources, identity: IDENTITY, resourceBudget: overrides.resourceBudget ?? BUDGET };
}

void test("ASC-J1: a real worker/job dispatch cleans a .gltf and a .glb through the bounded boundary and returns structured-clone-safe, validated evidence identical to the in-process pass", async () => {
  const built = mixedFixture().build();
  const runner = new ProcessingJobRunner(createAssetSafeCleanupOnlyTrustedWorkerEntrypoints());
  const gltfOutcome = await startAssetSafeCleanupJob({ runner, payload: jobPayload(built), timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(gltfOutcome.state, "CLEANED");
  if (gltfOutcome.state === "CLEANED") {
    assert.equal(findAssetSafeCleanupEvidenceInvalidity(gltfOutcome.evidence), undefined);
    assert.deepEqual(gltfOutcome.evidence, cleanup(await parse(built), built));
    assert.deepEqual(gltfOutcome.evidence, structuredClone(gltfOutcome.evidence));
    // No Map/Set/class instance anywhere on the wire: a JSON round trip is lossless.
    assert.deepEqual(JSON.parse(JSON.stringify(gltfOutcome.evidence)), gltfOutcome.evidence);
  }
  const glbOutcome = await startAssetSafeCleanupJob({ runner: new ProcessingJobRunner(createAssetSafeCleanupOnlyTrustedWorkerEntrypoints()), payload: jobPayload(built, "glb"), timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(glbOutcome.state, "CLEANED");
  if (glbOutcome.state === "CLEANED") {
    assert.equal(glbOutcome.evidence.outcome, "APPLIED");
    assert.equal(glbOutcome.evidence.countsAfter.ACCESSOR, 6);
    assert.equal(glbOutcome.evidence.sourceGraphHash, IDENTITY.sourceGraphHash);
  }
});

void test("ASC-J2: worker failure states are explicit -- unreadable source (READ_FAILED), missing required extension, exceeded budget (CLEANUP_FAILED), malformed payload (FAILED)", async () => {
  const good = mixedFixture().build();
  const missingBuffer: Built = {
    json: {
      asset: { version: "2.0" },
      buffers: [{ uri: "missing.bin", byteLength: 12 }],
      bufferViews: [{ buffer: 0, byteLength: 12 }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 1, type: "VEC3" }],
    },
    resources: {},
    bin: new Uint8Array(),
  };
  const readFailed = await startAssetSafeCleanupJob({ runner: new ProcessingJobRunner(createAssetSafeCleanupOnlyTrustedWorkerEntrypoints()), payload: jobPayload(missingBuffer), timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(readFailed.state, "READ_FAILED");

  const required: Built = { json: { asset: { version: "2.0" }, extensionsUsed: ["KHR_draco_mesh_compression"], extensionsRequired: ["KHR_draco_mesh_compression"] }, resources: {}, bin: new Uint8Array() };
  const blocked = await startAssetSafeCleanupJob({ runner: new ProcessingJobRunner(createAssetSafeCleanupOnlyTrustedWorkerEntrypoints()), payload: jobPayload(required), timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(blocked.state, "BLOCKED_MISSING_REQUIRED_EXTENSION");

  const overBudget = await startAssetSafeCleanupJob({ runner: new ProcessingJobRunner(createAssetSafeCleanupOnlyTrustedWorkerEntrypoints()), payload: jobPayload(good, "gltf", { resourceBudget: { maxResourceCount: 1, maxHashedBytes: 1_000_000 } }), timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(overBudget.state, "CLEANUP_FAILED");
  assert.equal(overBudget.state === "CLEANUP_FAILED" ? overBudget.failureCode : "", "RESOURCE_LIMIT");

  const malformed = await startAssetSafeCleanupJob({ runner: new ProcessingJobRunner(createAssetSafeCleanupOnlyTrustedWorkerEntrypoints()), payload: { format: "gltf", gltfJson: good.json } as unknown as AssetSafeCleanupWorkerPayload, timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(malformed.state, "FAILED");
});

void test("ASC-J3: an extremely short timeout resolves TIMED_OUT and an immediate cancel resolves CANCELLED -- no result is adopted either way", async () => {
  const built = mixedFixture().build();
  const timedOut = await startAssetSafeCleanupJob({ runner: new ProcessingJobRunner(createAssetSafeCleanupOnlyTrustedWorkerEntrypoints()), payload: jobPayload(built), timeoutMs: 1 }).outcome;
  assert.equal(timedOut.state, "TIMED_OUT");
  assert.ok(!("evidence" in timedOut));
  const handle = startAssetSafeCleanupJob({ runner: new ProcessingJobRunner(createAssetSafeCleanupOnlyTrustedWorkerEntrypoints()), payload: jobPayload(built), timeoutMs: GENEROUS_TIMEOUT_MS });
  handle.cancel();
  const cancelled = await handle.outcome;
  assert.equal(cancelled.state, "CANCELLED");
  assert.ok(!("evidence" in cancelled));
});

void test("ASC-J4: wire guards reject malformed payloads/results, and the job module never imports the adapter (no unbounded in-process fallback)", () => {
  const good = jobPayload(mixedFixture().build());
  assert.equal(isAssetSafeCleanupWorkerPayload(good), true);
  assert.equal(isAssetSafeCleanupWorkerPayload({ ...good, resourceBudget: { maxResourceCount: 0, maxHashedBytes: 1 } }), false);
  assert.equal(isAssetSafeCleanupWorkerPayload({ ...good, identity: { sourceGraphHash: "" } }), false);
  assert.equal(isAssetSafeCleanupWorkerPayload({ ...good, format: "other" }), false);
  assert.equal(isAssetSafeCleanupWorkerResult({ outcome: "CLEANED", evidence: {} }), false);
  assert.equal(isAssetSafeCleanupWorkerResult({ outcome: "CLEANUP_FAILED", failureCode: "NOPE", reason: "" }), false);
  assert.equal(isAssetSafeCleanupWorkerResult({ outcome: "READ_FAILED", reason: "x" }), true);
  assert.equal(ASSET_SAFE_CLEANUP_WORKER_ENTRYPOINT, "asset-safe-cleanup");
  const jobSource = readFileSync(new URL("./asset-safe-cleanup-job.ts", import.meta.url), "utf8");
  assert.equal(jobSource.includes("asset-safe-cleanup-adapter"), false);
  assert.equal(jobSource.includes("runAssetSafeCleanupOnDocument"), false);
  assert.equal(/^\s*import[^;]*piscina/im.test(jobSource), false);
});
