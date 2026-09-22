/**
 * RSP-5 step 4 (ownership and trusted data flow): the "coherent resource
 * snapshot for preview, no opportunistic re-open of stale paths" contract.
 *
 * Process ownership this type embodies (see
 * docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md
 * §4): `apps/desktop`'s main process owns authorized file access -- it
 * (via `packages/intake`'s already-resolved resource graph, or an
 * equivalent staging step) reads the primary GLB/glTF bytes and every
 * externally-referenced resource's bytes ONCE, at a single point in time,
 * and hands exactly those bytes across the IPC boundary through a narrow,
 * typed preload command. The Electron renderer -- and this package,
 * `packages/preview-babylon`, running inside it -- never touches
 * `node:fs`, never re-opens a path by string, and never issues its own
 * network fetch for source content. A {@link PreviewSourceSnapshot} is the
 * one shape that crosses that boundary: once constructed, it is the
 * entire, immutable, already-resolved input a preview session is allowed
 * to render from.
 *
 * This is what "no opportunistic re-open of stale paths" means concretely:
 * `loadSourceForPreview` (task #56) must load Babylon's `SceneLoader`
 * against these already-in-memory bytes (a Blob/ArrayBuffer-based load),
 * never against a filesystem path or URL that Babylon's own loader could
 * independently re-fetch -- which would let a file that changed (or was
 * deleted) between inspection and preview silently produce a different
 * result than what `packages/intake`/`packages/inspection` actually
 * classified as safe. One resolved snapshot, taken once, is what gets
 * rendered; not a live path Babylon is trusted to re-resolve on its own.
 *
 * `packages/preview-babylon` never touches `node:fs` directly -- enforced
 * by `eslint.config.mjs`'s `no-restricted-imports` rule for this package
 * (see the `typedPreviewBabylonConfigs`/per-package rules block), not
 * merely stated here as a promise.
 */

/**
 * One already-resolved, point-in-time snapshot of a GLB/glTF source's
 * bytes, ready to preview. Every field is plain data (`Uint8Array`/
 * `string`/`ReadonlyMap`) -- never a Babylon.js, glTF-Transform, or other
 * native/engine object, and never itself persisted into
 * `packages/project-domain`'s canonical `PrepProject` state. It exists
 * only to cross the main-process-to-renderer IPC boundary and to be handed
 * to `loadSourceForPreview` (task #56); nothing in this package holds one
 * beyond a single preview load.
 */
export interface PreviewSourceSnapshot {
  /** The primary `.glb`/`.gltf` file's own bytes, exactly as resolved. */
  readonly primaryBytes: Uint8Array;
  /**
   * The primary file's own name (not a path -- no directory component),
   * used only for Babylon's loader (some loader code paths use the file
   * extension to pick a plugin) and for UI display; never used to re-open
   * anything.
   */
  readonly primaryFileName: string;
  /**
   * Every externally-referenced resource (buffers, images) this source's
   * resource graph declared, keyed by the exact declared URI string
   * `packages/intake`'s `resolveGltfResourceGraph`/`buildTrivialResourceGraph`
   * already resolved it against -- the same resolved bytes that were
   * inspected, not a fresh read. Empty for a self-contained `.glb` with no
   * external references.
   */
  readonly resolvedResources: ReadonlyMap<string, Uint8Array>;
}

/**
 * Structural validation only -- this is not an admission/safety gate (that
 * remains `packages/intake`'s extension gate and, before any
 * `@babylonjs/loaders` call, `loadSourceForPreview`'s own independent
 * `InspectionResult.extensionUsage` re-check, task #56). This function
 * only proves a {@link PreviewSourceSnapshot} is well-formed plain data
 * before it is trusted as "the" snapshot for a preview session -- e.g. a
 * `postMessage`/IPC boundary that (incorrectly) let a `null`/empty payload
 * through must not reach Babylon's loader as if it were real content.
 */
export function isWellFormedPreviewSourceSnapshot(
  snapshot: PreviewSourceSnapshot,
): boolean {
  return (
    snapshot.primaryBytes instanceof Uint8Array &&
    snapshot.primaryBytes.byteLength > 0 &&
    typeof snapshot.primaryFileName === "string" &&
    snapshot.primaryFileName.length > 0 &&
    snapshot.resolvedResources instanceof Map &&
    Array.from(snapshot.resolvedResources.values()).every(
      (bytes) => bytes instanceof Uint8Array,
    )
  );
}
