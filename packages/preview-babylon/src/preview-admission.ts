/**
 * RSP-5 step 5: the preview admission gate. `loadSourceForPreview` is the
 * ONE place in this package that ever calls into `@babylonjs/loaders` --
 * every check in this module runs BEFORE that call, and any check that
 * fails means zero loader invocation (see this module's own tests for the
 * "gate rejection yields zero actual loader starts" proof).
 *
 * Three independent checks run in order, each capable of refusing the
 * load on its own:
 *
 * 1. Blocking-extension re-check (`hasPreviewBlockingExtension`) -- the
 *    second, independently-implemented half of the "double lock"
 *    docs/architecture/RSP-5_..._DESIGN.md §4 describes. This package does
 *    not trust that its caller (`packages/intake`'s extension gate)
 *    already checked -- but it does NOT reapply that gate's verdict
 *    unmodified either (RSP-5 correction, 2026-09-20): intake's own
 *    `extension-gate.ts` classifies almost every non-whitelisted
 *    extension `UNSUPPORTED_BLOCKING` as a fail-safe INSPECTION default,
 *    including many extensions Babylon's installed loader can render (or
 *    safely ignore, per glTF's own required/optional semantics -- a
 *    client that does not understand an OPTIONAL extension is specified
 *    to ignore it and fall back to the base primitive/material data, not
 *    refuse the whole asset). Reusing that verdict unmodified here made
 *    preview refuse real-world sources that had already cleared preflight
 *    (whose own `checkRequiredExtensionCapability` only blocks a REQUIRED
 *    unsupported extension) and that Babylon could in fact load. This
 *    function instead applies its own, narrower, preview-specific policy:
 *    refuse only (a) `DECODER_DEPENDENT_EXTENSION_NAMES` -- the three
 *    compressed-source features RSP-5 admits no decoder for, genuinely
 *    unreadable without one, regardless of required/optional -- and (b)
 *    any extension declared REQUIRED that this build does not classify
 *    SUPPORTED, as a redundant, independent re-check of preflight's own
 *    required-extension gate (defense-in-depth, matching this module's
 *    "does not trust its caller" stance). An OPTIONAL extension this
 *    build does not specifically recognize is left to Babylon's installed
 *    loader, which either supports it directly or ignores it per spec --
 *    it is never auto-blocked here.
 * 2. Resource-budget check (`checkPreviewResourceBudget`,
 *    ./preview-resource-budget.ts) -- fails closed on any
 *    `UNKNOWN_OR_UNSAFE`-tagged dimension (e.g. texture pixel cost that
 *    would require decoding to learn) and on any numeric dimension that
 *    exceeds this package's conservative default budget.
 * 3. Snapshot well-formedness (`isWellFormedPreviewSourceSnapshot`) --
 *    guards against a `PreviewSourceSnapshot` that reached this function
 *    already malformed (e.g. an IPC boundary that let a null/empty
 *    payload through).
 *
 * Only once all three pass does this module import
 * `@babylonjs/loaders/glTF/2.0/index.js` (side-effect only, registering
 * ONLY the glTF 2.0 loader plugin -- never glTF 1.0, never BVH/FBX/OBJ/
 * STL/SPLAT/USD) and call `ImportMeshAsync` against the snapshot's own
 * in-memory primary bytes -- as a raw `Uint8Array` for a `.glb` root, or
 * as a base64 `data:` URI string for anything else (see `importSourceFor`'s
 * own doc comment for exactly why the source shape differs by format).
 *
 * NO FILESYSTEM PATH, NO URL, EVER REACHES BABYLON'S LOADER. Babylon's
 * glTF loader resolves a source's OWN declared external references
 * (`.bin` buffers, images) by requesting a `"file:<name>"` pseudo-URL,
 * which its `Tools.LoadFile`/`LoadImage` internals resolve by looking up
 * `FilesInputStore.FilesToLoad[name.toLowerCase()]` -- confirmed directly
 * against the installed `@babylonjs/core@9.26.2` `Misc/fileTools.pure.js`
 * source (lines ~304-324 and ~390-399), not assumed -- rather than ever
 * issuing a real fetch/XHR or filesystem read. This module populates that
 * global lookup table ONLY from `snapshot.resolvedResources` (the same
 * already-admitted, already-resolved bytes `packages/intake` inspected),
 * and -- because `FilesInputStore.FilesToLoad` is process-global, shared
 * state, not scoped to one load -- always removes exactly the entries it
 * added in a `finally` block immediately after the load settles, so a
 * later, unrelated preview can never silently pick up a stale entry left
 * behind by an earlier one.
 */

import type { InspectionExtensionEntry, InspectionResourceBudgetEstimate, InspectionResult } from "@retrostage-prep/inspection";
import { ImportMeshAsync, type ISceneLoaderAsyncResult } from "@babylonjs/core";
import { FilesInputStore } from "@babylonjs/core/Misc/filesInputStore.js";
import { isWellFormedPreviewSourceSnapshot, type PreviewSourceSnapshot } from "./preview-source-snapshot.ts";
import {
  checkPreviewResourceBudget,
  DEFAULT_PREVIEW_RESOURCE_BUDGET,
  type PreviewBudgetCheckResult,
  type PreviewResourceBudget,
} from "./preview-resource-budget.ts";
import type { PreviewSceneHandle } from "./preview-scene.ts";

// Side-effect only: registers ONLY the glTF 2.0 SceneLoader plugin
// (confirmed against the installed package's own module graph --
// glTF/2.0/glTFLoader.js imports and calls RegisterGLTFFileLoader from
// glTFFileLoader.pure.js). Deliberately not `@babylonjs/loaders`'s own
// top-level barrel, which would also register BVH/FBX/OBJ/STL/SPLAT/USD
// and glTF 1.0 support this repository has never reviewed or admitted.
import "@babylonjs/loaders/glTF/2.0/index.js";

/**
 * RSP-5 task 15 correction (2026-09-21, KHR_materials_specular evidence):
 * WHY a blocking extension entry refuses preview -- distinct categories so
 * the renderer never claims "no decoder" for an extension this build
 * simply has not (yet) classified SUPPORTED (a recognized-feature gap, not
 * a missing binary decoder). `"NO_DECODER"`: one of
 * `DECODER_DEPENDENT_EXTENSION_NAMES` below -- RSP-5 genuinely admits no
 * decoder for it, regardless of required/optional; the base geometry/
 * texture bytes themselves are unreadable without one.
 * `"UNSUPPORTED_REQUIRED"`: a REQUIRED extension this build does not (yet)
 * classify SUPPORTED -- the base geometry/texture data is perfectly
 * readable; only this extension's own semantics are not recognized.
 */
export type PreviewExtensionRefusalReason = "NO_DECODER" | "UNSUPPORTED_REQUIRED";

/** One blocking extension entry, named alongside WHY it blocks preview -- see {@link PreviewExtensionRefusalReason}. */
export interface PreviewExtensionRefusal {
  readonly extensionName: string;
  readonly reason: PreviewExtensionRefusalReason;
}

export type PreviewLoadResult =
  | { readonly status: "LOADED"; readonly result: ISceneLoaderAsyncResult }
  | { readonly status: "REFUSED_BLOCKING_EXTENSION"; readonly blockingExtensions: readonly PreviewExtensionRefusal[] }
  | { readonly status: "REFUSED_BUDGET_EXCEEDED"; readonly budgetCheck: PreviewBudgetCheckResult }
  | { readonly status: "REFUSED_UNSAFE_RESOURCE_METADATA"; readonly budgetCheck: PreviewBudgetCheckResult }
  | { readonly status: "REFUSED_MALFORMED_SNAPSHOT" }
  | { readonly status: "LOAD_FAILED"; readonly message: string };

/**
 * The exact set of glTF extensions whose declared data this build cannot
 * decode under any circumstance, because RSP-5 admits no decoder for any
 * of them (see ./decoder-policy.ts's own doc comment and
 * docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md §4).
 * A source declaring one of these -- merely `extensionsUsed` (optional) or
 * `extensionsRequired` -- always refuses preview: unlike an ordinary
 * unrecognized OPTIONAL extension, there is no safe "ignore it and fall
 * back to base data" path here, because the base geometry/texture bytes
 * themselves are the compressed payload only a decoder can read.
 */
const DECODER_DEPENDENT_EXTENSION_NAMES: ReadonlySet<string> = new Set([
  "KHR_draco_mesh_compression",
  "EXT_meshopt_compression",
  "KHR_texture_basisu",
]);

/**
 * True for exactly the extension entries this module's preview-specific
 * policy refuses -- see this file's top doc comment, point 1, for the
 * full rationale. Never the same predicate as intake's own fail-safe
 * `UNSUPPORTED_BLOCKING` classification: an OPTIONAL extension this build
 * merely does not specifically recognize is NOT refused here.
 */
function isPreviewBlockingExtensionEntry(entry: InspectionExtensionEntry): boolean {
  if (DECODER_DEPENDENT_EXTENSION_NAMES.has(entry.extensionName)) {
    return true;
  }
  return entry.required && entry.supportClass !== "SUPPORTED";
}

function hasPreviewBlockingExtension(extensionUsage: InspectionResult["extensionUsage"]): boolean {
  return extensionUsage.some((entry) => isPreviewBlockingExtensionEntry(entry));
}

function blockingExtensionRefusals(extensionUsage: InspectionResult["extensionUsage"]): readonly PreviewExtensionRefusal[] {
  return extensionUsage
    .filter((entry) => isPreviewBlockingExtensionEntry(entry))
    .map((entry) => ({
      extensionName: entry.extensionName,
      reason: DECODER_DEPENDENT_EXTENSION_NAMES.has(entry.extensionName)
        ? ("NO_DECODER" as const)
        : ("UNSUPPORTED_REQUIRED" as const),
    }));
}

/**
 * Babylon's `ImportMeshAsync` REQUIRES an explicit `pluginExtension` when
 * `source` is an `ArrayBufferView` rather than a `File`/URL string --
 * confirmed directly against the installed `@babylonjs/core@9.26.2`
 * `Loading/sceneLoader.js`'s own `loadDataAsync` (`if (fileInfo.rawData &&
 * !pluginExtension) throw ...`), not assumed. Its own `getFilenameExtension`
 * keeps the leading dot and lowercases (e.g. `".glb"`), which is exactly
 * what `getPluginForExtension`'s registry lookup expects, so this mirrors
 * that convention rather than inventing a different one.
 */
function pluginExtensionFor(fileName: string): string | undefined {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex >= 0 ? fileName.slice(dotIndex).toLowerCase() : undefined;
}

/** Converts bytes to a base64 string using only `btoa` (a real global in
 * both this package's plain-Node `node --test` suite -- Node has provided
 * it since v16 -- and a real Electron renderer's full Chromium
 * environment), never `Buffer` -- this package's own renderer-boundary
 * discipline (see this file's own `no-restricted-imports` ESLint rule)
 * assumes no Node globals are available at runtime, and a real Electron
 * renderer with Node integration off indeed has no `Buffer` global. Chunks
 * the input to stay well under `String.fromCharCode`'s argument-count/
 * call-stack limits for a large texture-bearing root.
 */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

/**
 * RSP-5 correction, task 15 (2026-09-21): the primary source for a
 * `.gltf` (textual JSON) root must NOT be passed to `ImportMeshAsync` as
 * a raw `Uint8Array`/ArrayBufferView -- confirmed directly against the
 * installed `@babylonjs/core@9.26.2` `Loading/sceneLoader.js`'s own
 * `loadDataAsync`: `GetFileInfo` sets `fileInfo.rawData` whenever
 * `ArrayBuffer.isView(sceneSource)` is true, and `loadDataAsync` then
 * unconditionally throws ("Loading from ArrayBufferView can not be used
 * with plugins that don't support binary loading.") whenever
 * `fileInfo.rawData` is set and the resolved plugin registration's own
 * `isBinary` flag is false -- which it genuinely is for the glTF loader's
 * `.gltf` extension registration (only `.glb`'s registration is binary;
 * a `.gltf` root is JSON text, not a binary payload). Wrapping it in a
 * `File` instead avoids THAT check (`isFile(sceneSource)` sets
 * `fileInfo.file`, never `fileInfo.rawData`) but trades it for a
 * different one: `@babylonjs/core`'s own File-reading path requires a
 * global `FileReader`, which a real Electron renderer has (a full
 * Chromium environment) but this package's own headless `node --test`
 * suite -- deliberately plain Node, no browser/DOM shim, matching
 * `decoder-policy.test.ts`'s established convention -- does not,
 * producing "ReferenceError: FileReader is not defined" there instead.
 * Encoding the bytes as a `data:` URI string sidesteps both: `GetFileInfo`
 * takes its `sceneSource.startsWith("data:")` branch (never setting
 * `rawData` or `file`), and `@babylonjs/core@9.26.2`
 * `Misc/fileTools.pure.js`'s own base64-data-URL handling
 * (`TestBase64DataUrl`/`DecodeBase64UrlToBinary`) decodes it directly --
 * no `FileReader`, no XHR, and (like every other path in this module) no
 * real network or filesystem access. `.glb` needs none of this: its
 * plugin registration genuinely is binary, so the plain ArrayBufferView
 * path already works for it and stays the simpler, unchanged case.
 */
function importSourceFor(snapshot: PreviewSourceSnapshot, pluginExtension: string | undefined): Uint8Array | string {
  if (pluginExtension === ".glb") {
    return snapshot.primaryBytes;
  }
  return `data:model/gltf+json;base64,${bytesToBase64(snapshot.primaryBytes)}`;
}

/**
 * Registers `snapshot.resolvedResources` into Babylon's global
 * `FilesInputStore.FilesToLoad` lookup, keyed exactly the way
 * `fileTools.pure.js`'s own `"file:"`-URL resolution looks them up
 * (lowercased, no leading `./`). Returns the exact keys it added, so the
 * caller can remove precisely those keys afterward -- never anything a
 * different, concurrent caller may have added.
 */
function registerResolvedResources(snapshot: PreviewSourceSnapshot): readonly string[] {
  const addedKeys: string[] = [];
  for (const [declaredUri, bytes] of snapshot.resolvedResources) {
    const key = declaredUri.replace(/^\.\//, "").toLowerCase();
    // `new Uint8Array(bytes)` copies into a fresh, plain `ArrayBuffer` --
    // required because `File`'s `BlobPart` constraint needs
    // `ArrayBufferView<ArrayBuffer>` specifically, while a `Uint8Array`
    // received across this module's own boundary is typed
    // `Uint8Array<ArrayBufferLike>` (which also admits `SharedArrayBuffer`)
    // and TypeScript correctly refuses that wider type here.
    FilesInputStore.FilesToLoad[key] = new File([new Uint8Array(bytes)], key);
    addedKeys.push(key);
  }
  return addedKeys;
}

function unregisterResolvedResources(keys: readonly string[]): void {
  for (const key of keys) {
    delete FilesInputStore.FilesToLoad[key];
  }
}

/**
 * The shared admission-gate + Babylon-import body both
 * {@link loadSourceForPreview} and {@link loadSubsetPreview} run --
 * independently re-checks blocking extensions, enforces a conservative
 * resource budget (failing closed on unknown/unsafe cost) against
 * WHICHEVER `InspectionResourceBudgetEstimate` the caller supplies (the
 * whole source's own, or a creator-selected subset's -- see
 * `loadSubsetPreview`'s own doc comment for why these must never share
 * one estimate), and validates the snapshot's own shape -- all BEFORE
 * ever calling `@babylonjs/loaders`. `handle` must already be a live,
 * non-disposed {@link PreviewSceneHandle} (this function does not create
 * or dispose one; that remains the caller's/`createPreviewScene`'s
 * responsibility, matching this package's established ownership split).
 */
async function admitAndLoad(
  handle: PreviewSceneHandle,
  snapshot: PreviewSourceSnapshot,
  extensionUsage: InspectionResult["extensionUsage"],
  resourceBudget: InspectionResourceBudgetEstimate,
  budget: PreviewResourceBudget,
): Promise<PreviewLoadResult> {
  if (hasPreviewBlockingExtension(extensionUsage)) {
    return {
      status: "REFUSED_BLOCKING_EXTENSION",
      blockingExtensions: blockingExtensionRefusals(extensionUsage),
    };
  }

  const budgetCheck = checkPreviewResourceBudget(resourceBudget, budget);
  if (budgetCheck.outcome === "UNSAFE_METADATA") {
    return { status: "REFUSED_UNSAFE_RESOURCE_METADATA", budgetCheck };
  }
  if (budgetCheck.outcome === "BUDGET_EXCEEDED") {
    return { status: "REFUSED_BUDGET_EXCEEDED", budgetCheck };
  }

  if (!isWellFormedPreviewSourceSnapshot(snapshot)) {
    return { status: "REFUSED_MALFORMED_SNAPSHOT" };
  }

  const addedKeys = registerResolvedResources(snapshot);
  try {
    const pluginExtension = pluginExtensionFor(snapshot.primaryFileName);
    const result = await ImportMeshAsync(importSourceFor(snapshot, pluginExtension), handle.scene, {
      rootUrl: "file:",
      name: snapshot.primaryFileName,
      // `exactOptionalPropertyTypes: true` in this project's tsconfig means
      // `pluginExtension?: string` accepts "absent", never an explicit
      // `undefined` value -- so this key is included only when derived.
      ...(pluginExtension !== undefined ? { pluginExtension } : {}),
    });
    return { status: "LOADED", result };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { status: "LOAD_FAILED", message };
  } finally {
    unregisterResolvedResources(addedKeys);
  }
}

/**
 * The preview admission gate for a WHOLE-SOURCE preview. See
 * {@link admitAndLoad}'s own doc comment for the full rationale; this is
 * a thin wrapper supplying the whole source's own
 * `inspectionResult.extensionUsage`/`inspectionResult.resourceBudget`.
 */
export async function loadSourceForPreview(
  handle: PreviewSceneHandle,
  snapshot: PreviewSourceSnapshot,
  inspectionResult: InspectionResult,
  budget: PreviewResourceBudget = DEFAULT_PREVIEW_RESOURCE_BUDGET,
): Promise<PreviewLoadResult> {
  return admitAndLoad(handle, snapshot, inspectionResult.extensionUsage, inspectionResult.resourceBudget, budget);
}

/**
 * RSP-5 FINAL CORRECTION §4/§7/§8/§10 ("Tier 2" preview): the admission
 * gate for a creator-selected SUBSET preview -- the counterpart to
 * `loadSourceForPreview` for a `snapshot` built from
 * `apps/desktop`'s `PreviewSubsetPruneCoordinator` (a real,
 * `@gltf-transform/core`-pruned GLB containing only the selected node
 * subset), never the whole source's own `InspectionResult`.
 *
 * WHY THIS MUST NEVER REUSE `loadSourceForPreview` WITH THE WHOLE
 * SOURCE'S OWN `InspectionResult`: a creator only ever reaches this path
 * BECAUSE the whole source's own aggregate `resourceBudget` already
 * failed `checkPreviewResourceBudget` (that is what made a bounded
 * subset selection necessary in the first place -- RSP-5 FINAL
 * CORRECTION §4/§10). Passing that same, already-over-budget whole-
 * source `InspectionResult` here would make this gate refuse EVERY
 * subset unconditionally, defeating Tier 2 entirely. This function
 * instead takes `subsetResourceBudget` directly -- built by
 * `./preview-subset-selection.ts`'s own `computeSubsetResourceBudgetEstimate`
 * for EXACTLY the selected node set Tier 2 pruned down to, never the
 * whole source's.
 *
 * `extensionUsage` is still the whole source's own (unpruned) list,
 * passed through unchanged -- deliberately conservative: pruning removes
 * unreferenced geometry/materials, never a document-level
 * `extensionsUsed`/`extensionsRequired` declaration, so reusing the
 * superset here can only ever make an eligible subset look MORE blocked
 * than it truly is (a safe direction to be wrong in), never less.
 */
export async function loadSubsetPreview(
  handle: PreviewSceneHandle,
  snapshot: PreviewSourceSnapshot,
  extensionUsage: InspectionResult["extensionUsage"],
  subsetResourceBudget: InspectionResourceBudgetEstimate,
  budget: PreviewResourceBudget = DEFAULT_PREVIEW_RESOURCE_BUDGET,
): Promise<PreviewLoadResult> {
  return admitAndLoad(handle, snapshot, extensionUsage, subsetResourceBudget, budget);
}
