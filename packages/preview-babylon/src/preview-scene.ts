/**
 * RSP-5 step 4 (ownership and trusted data flow): the bounded, disposable
 * Babylon.js scene lifecycle this package exclusively owns.
 *
 * Ownership boundary (see AGENTS.md and
 * docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md
 * §4): `packages/preview-babylon` owns disposable rendering objects only --
 * a {@link PreviewSceneHandle}'s `engine`/`scene` are live Babylon.js
 * objects, never canonical data. This is not merely a documentation
 * promise: `packages/project-domain` (the package that owns canonical
 * `PrepProject` mutations) has no dependency, direct or transitive, on
 * `packages/preview-babylon` -- see §5's dependency graph -- so a
 * `PreviewSceneHandle` cannot structurally reach a code path that
 * serializes canonical data. No function in this module returns anything
 * resembling a `PreparedOutputManifest`, and nothing here is ever passed
 * into `packages/project-domain`'s construction/mutation functions.
 *
 * A preview scene's lifetime is deliberately short and explicit: a caller
 * (eventually `apps/desktop`'s renderer, task #57) creates one scene per
 * "user opens a source to preview" action and disposes it exactly once
 * that preview closes or a different source is opened -- Babylon engines
 * and scenes are not garbage-collected merely by dropping references, so
 * skipping `dispose()` leaks GPU resources for the life of the renderer
 * process.
 */
import { Engine, Scene } from "@babylonjs/core";
import type { AbstractEngine, EngineOptions, SceneOptions } from "@babylonjs/core";

/**
 * A bounded, disposable Babylon.js scene lifecycle handle.
 *
 * `engine` and `scene` are exposed (rather than fully hidden behind this
 * package's own API) because a later RSP-5 step (`loadSourceForPreview`,
 * task #56) must call into `@babylonjs/loaders`' `SceneLoader` against the
 * real `Scene` instance. Exposing them here is not itself the ownership
 * violation this module's own doc comment above guards against -- what
 * would be a violation is passing this handle, or either of its fields,
 * into `packages/project-domain` or persisting it as/into canonical data.
 * Callers must treat both fields as owned by this package: never persist
 * them, never serialize them, and always route disposal through this
 * handle's own `dispose()` rather than calling `engine.dispose()` /
 * `scene.dispose()` directly (this method disposes both, in the correct
 * order, exactly once).
 */
export interface PreviewSceneHandle {
  readonly engine: Engine;
  readonly scene: Scene;
  /** `true` once `dispose()` has been called; `false` before that. */
  readonly isDisposed: boolean;
  /**
   * Disposes the scene, then the engine, releasing all GPU resources this
   * handle owns. Idempotent: calling this more than once (or after the
   * underlying engine/scene were somehow already disposed) is a safe
   * no-op, matching this codebase's established "cancel/dispose on an
   * already-settled resource is a safe no-op" convention (see
   * `apps/desktop/src/main/heavy-job-coordinator.ts`'s `cancel()`).
   */
  dispose(): void;
}

/**
 * Wraps an already-constructed Babylon `AbstractEngine` (a real `Engine`
 * bound to a canvas, or a `NullEngine` for headless use) in a
 * {@link PreviewSceneHandle}. This is the low-level, engine-agnostic
 * entrypoint: {@link createPreviewScene} (the real production entrypoint,
 * canvas-bound) and this package's own tests (which use the real
 * library's `NullEngine` -- headless by design, not a mock or a fake --
 * to prove the scene lifecycle against actual Babylon.js behavior without
 * requiring a GPU/canvas) both funnel through this one function, so the
 * create/dispose logic itself has exactly one implementation.
 */
export function createPreviewSceneFromEngine(
  engine: AbstractEngine,
  options?: SceneOptions,
): PreviewSceneHandle {
  const scene = new Scene(engine, options);
  let disposed = false;

  return {
    engine: engine as Engine,
    scene,
    get isDisposed(): boolean {
      return disposed;
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      if (!scene.isDisposed) {
        scene.dispose();
      }
      if (!engine.isDisposed) {
        engine.dispose();
      }
    },
  };
}

/**
 * Creates a real (non-`NullEngine`) Babylon `Engine`/`Scene` pair bound to
 * `canvas`, for actual on-screen preview rendering in the Electron
 * renderer. This is the one production entrypoint of this module; every
 * other export exists to make its own logic testable without a GPU.
 *
 * `antialias` defaults to `true` (a reasonable default for a preview
 * surface a user is actively looking at); pass `engineOptions` for
 * anything more specific. This function does not itself decide *what* to
 * load into the returned scene -- that is `loadSourceForPreview` (task
 * #56), which independently re-checks admission before ever touching
 * `@babylonjs/loaders`.
 */
export function createPreviewScene(
  canvas: HTMLCanvasElement,
  engineOptions?: EngineOptions,
): PreviewSceneHandle {
  const engine = new Engine(canvas, true, engineOptions);
  return createPreviewSceneFromEngine(engine);
}
