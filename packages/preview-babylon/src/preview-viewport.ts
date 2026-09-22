/**
 * RSP-5 task 15 correction §3 (2026-09-21): the interactive preview
 * viewport -- camera, local (non-CDN) illumination, a running render
 * loop, automatic world-bounds framing, resize handling, and a
 * recoverable renderer-failure guard -- layered ON TOP of the existing,
 * unchanged `PreviewSceneHandle` (./preview-scene.ts).
 *
 * OWNERSHIP: this module owns strictly disposable, non-canonical editor
 * state. The camera and lights created here are never part of the
 * imported source's own data -- never counted as "the source's cameras/
 * lights" (a loaded glTF's own `result.cameras`/light data, if any,
 * remains whatever `@babylonjs/loaders` attached to the scene,
 * untouched by this module), never serialized, never passed to
 * `packages/project-domain`. This mirrors `preview-scene.ts`'s own
 * top-of-file ownership discipline one level up.
 *
 * WHY A SEPARATE MODULE, NOT ADDED DIRECTLY TO `createPreviewScene`:
 * `preview-scene.ts`'s existing tests (`preview-scene.test.ts`) prove a
 * minimal, camera-free Engine/Scene create/dispose contract against a
 * real `NullEngine`. Adding a camera/light/render-loop there would
 * either break that minimal contract or silently entangle two unrelated
 * concerns (bounded scene lifetime vs. interactive viewport behavior)
 * into one module. Keeping them separate lets this module's own camera/
 * framing/render-loop/dispose logic be tested directly and
 * exhaustively, independent of that lifecycle proof, via
 * `createPreviewViewportFromSceneHandle` (the low-level, engine-
 * agnostic entrypoint -- same "one real implementation, two entry
 * points" shape `preview-scene.ts` itself uses).
 *
 * NO CDN, NO MATERIAL REPLACEMENT, NO CULLING/TRANSFORM HACKS: the two
 * lights this module creates are always local, in-process
 * `HemisphericLight`/`DirectionalLight` instances with fixed, reasonable
 * default intensities -- never an environment texture fetched from a
 * CDN (explicitly forbidden by this correction's own instructions),
 * never a material swap, never a culling-mode or source-transform
 * change. A source that renders visibly here renders with its own
 * actual geometry, transforms, and material property values; this
 * module only adds light for a human to see them by and a camera to
 * look with.
 */
import { ArcRotateCamera, Camera, DirectionalLight, HemisphericLight, Mesh, PointerEventTypes, Vector3 } from "@babylonjs/core";
import type { AbstractMesh, EngineOptions } from "@babylonjs/core";
// RSP-5 FINAL CORRECTION §12.2 ("orientation aid / axes"): deep-imported
// (not part of `@babylonjs/core`'s top-level barrel -- confirmed by
// grepping the installed package's own index.d.ts) exactly the same way
// this module already deep-imports other non-barrel submodules
// elsewhere in this codebase (e.g. `preview-admission.ts`'s own
// `@babylonjs/core/Misc/filesInputStore.js`). No new dependency: this is
// more of the same already-admitted `@babylonjs/core` package.
import { AxesViewer } from "@babylonjs/core/Debug/axesViewer.js";
import { createPreviewScene, type PreviewSceneHandle } from "./preview-scene.ts";

// Implementation-owned defaults (no canonical source names a specific
// figure -- matching e.g. `DEFAULT_MAX_QUEUE_DEPTH`'s own precedent in
// apps/desktop/src/main/heavy-job-coordinator.ts). A three-quarter,
// slightly-elevated orbit is a reasonable default look for an as-yet-
// unframed or empty scene; `MIN_FRAMED_RADIUS` keeps the camera from
// ever collapsing onto (or past) a target of zero/near-zero size, which
// would otherwise produce a degenerate view matrix.
const DEFAULT_CAMERA_ALPHA = -Math.PI / 2;
const DEFAULT_CAMERA_BETA = Math.PI / 2.5;
const DEFAULT_CAMERA_RADIUS = 10;
const MIN_FRAMED_RADIUS = 0.05;
// Extra headroom beyond the tightest sphere-fits-in-frustum distance, so
// a framed object is not touching the viewport edges.
const FRAMING_MARGIN = 1.25;
// RSP-5 FINAL CORRECTION §12.2: the world-orientation gizmo's own arrow
// length, as a fraction of the CURRENT camera distance from its target
// (see `gizmoScaleLinesForCameraDistance` immediately below) -- "small,
// non-intrusive" (never dominating the view of whatever is currently in
// frame) while staying "clearly readable" at ordinary framing distances.
// Implementation-owned, not a canonical figure.
const AXES_GIZMO_SCALE_FACTOR = 0.3;

/**
 * RSP-5 FINAL CORRECTION §12.2 (2026-09-22, item 8) -- root-caused via a
 * live screenshot against the real running Electron app, not guessed:
 * the gizmo appeared "huge... not a small non-intrusive overlay"
 * SPECIFICALLY in the un-framed whole-source-inspector view (before any
 * `frameToMeshes` call has ever run), while rendering correctly small
 * once a preview was actually framed.
 *
 * ROOT CAUSE: `frameToMeshes` (below) sizes the gizmo as `boundingRadius
 * * AXES_GIZMO_SCALE_FACTOR`, but it ALSO deliberately pushes the camera
 * back to `boundingRadius / sin(limitingHalfAngleRadians()) *
 * FRAMING_MARGIN` -- further than `boundingRadius` itself, so the framed
 * object doesn't touch the viewport edges. The un-framed default state
 * (this module's initial `axesViewer` construction, and `resetView`)
 * instead multiplied `AXES_GIZMO_SCALE_FACTOR` directly against
 * `DEFAULT_CAMERA_RADIUS` -- the camera's ACTUAL, un-margined distance in
 * that state -- with no equivalent pushback, so the gizmo ended up
 * roughly `1 / (sin(limitingHalfAngleRadians()) / FRAMING_MARGIN)` times
 * (at ordinary FOV/aspect settings, several times) LARGER on screen than
 * the post-framing gizmo.
 *
 * This function is the fix: given ANY current camera distance and the
 * viewport's current limiting half-FOV (see `limitingHalfAngleRadians`
 * below), it returns the gizmo scale that keeps the SAME
 * gizmo-to-viewport-extent ratio `frameToMeshes` already used --
 * algebraically identical to `boundingRadius * AXES_GIZMO_SCALE_FACTOR`
 * when `cameraDistance` is the distance `frameToMeshes` itself computed
 * for that `boundingRadius` (solving that formula for `boundingRadius`
 * in terms of distance: `boundingRadius = cameraDistance *
 * sin(limitingHalfAngleRadians) / FRAMING_MARGIN`) -- so `frameToMeshes`
 * itself is left untouched below; only the two call sites that had no
 * equivalent margin (initial construction, `resetView`) needed to start
 * calling this instead of multiplying `AXES_GIZMO_SCALE_FACTOR` directly
 * against a raw radius.
 */
export function gizmoScaleLinesForCameraDistance(cameraDistance: number, limitingHalfAngleRadians: number): number {
  return AXES_GIZMO_SCALE_FACTOR * ((cameraDistance * Math.sin(limitingHalfAngleRadians)) / FRAMING_MARGIN);
}

/**
 * The result of {@link PreviewViewportHandle.frameToMeshes}: `"FRAMED"`
 * when at least one supplied mesh carried real geometry and the camera
 * was framed to its world-space bounds; `"EMPTY_BOUNDS"` when none did
 * (an empty array, or every mesh had zero vertices -- e.g. a loaded
 * scene consisting only of empty transform/root nodes) or the computed
 * bounds were non-finite, in which case the camera is deliberately reset
 * to its default view rather than left pointed at an undefined target.
 */
export type FrameOutcome = "FRAMED" | "EMPTY_BOUNDS";

/**
 * A bounded, disposable interactive preview viewport handle. Mirrors
 * {@link PreviewSceneHandle}'s own "expose the live objects, but always
 * dispose through this handle" discipline: `camera` is exposed (a later
 * caller may reasonably want to read its current alpha/beta/radius, e.g.
 * for a UI readout) but must never be disposed directly -- always call
 * this handle's own `dispose()`, which disposes the camera, both lights,
 * stops the render loop, disconnects the resize observer (if any), and
 * finally disposes the underlying `sceneHandle` itself, in that order.
 */
export interface PreviewViewportHandle {
  readonly sceneHandle: PreviewSceneHandle;
  readonly camera: ArcRotateCamera;
  /**
   * The world-orientation gizmo's current `AxesViewer.scaleLines` value
   * -- exposed read-only for the same diagnostic/testability reason
   * `camera` is exposed above (RSP-5 FINAL CORRECTION §12.2, 2026-09-22,
   * item 8): lets a caller (or a test) verify the gizmo's actual
   * wired-in on-screen size directly, not just the pure
   * `gizmoScaleLinesForCameraDistance` formula in isolation.
   */
  readonly gizmoScaleLines: number;
  /** `true` once `dispose()` has been called; `false` before that. */
  readonly isDisposed: boolean;
  /**
   * `true` once this viewport's own render loop has caught a thrown
   * `scene.render()` error (see `onRenderFailure` below) -- `false`
   * before that and forever after, never reset. RSP-5 consolidated
   * prompt §4A: this is the terminal signal a caller (`apps/desktop`'s
   * `App.tsx`) must check before letting a still-in-flight, unrelated
   * async completion (e.g. a `loadSourceForPreview` promise that was
   * already resolving when rendering failed) apply a "loaded"/"ready"
   * status on top of a viewport whose render loop has permanently
   * stopped -- a stopped renderer can never become genuinely Ready
   * again; only a fresh `createPreviewViewport` call (a new import
   * attempt) recovers.
   */
  readonly hasRenderFailed: boolean;
  /**
   * Frames the camera to the world-space bounds of `meshes` (via
   * `Mesh.MinMax`, which already accounts for each mesh's own transform
   * -- correct for offset/transformed geometry, not just geometry at the
   * origin). Meshes with no geometry (`getTotalVertices() === 0` -- e.g.
   * a loader's own empty "__root__" transform-only node) are excluded
   * from the bounds computation so they cannot skew framing toward an
   * unrelated point. Safe to call repeatedly (e.g. after a new source
   * loads, or from a "Frame view" UI action).
   */
  frameToMeshes(meshes: readonly AbstractMesh[]): FrameOutcome;
  /** Resets the camera to its fixed default alpha/beta/radius/target -- the same view a freshly created viewport starts with. */
  resetView(): void;
  dispose(): void;
}

export interface CreatePreviewViewportOptions {
  readonly engineOptions?: EngineOptions;
  /**
   * Called at most once, the first time the render loop's own
   * `scene.render()` call throws. The render loop is stopped
   * immediately beforehand -- this module never keeps calling `render()`
   * after it has thrown once, which would otherwise spam this callback
   * every frame -- but the viewport itself is NOT auto-disposed; the
   * `"loaded"` status this failure occurred under is now misleading
   * (RSP-5 task 15 correction §3: "LOADED status must not be misleading
   * if actual rendering fails"), so the caller (`apps/desktop`'s
   * `App.tsx`) is responsible for surfacing a visible, recoverable error
   * state from this callback -- this module has no UI/status concept of
   * its own to update.
   */
  readonly onRenderFailure?: (error: unknown) => void;
  /**
   * RSP-5 consolidated prompt §3 ("Add viewport click picking that
   * selects the matching inventory/inspector entry... Distinguish click
   * from camera drag so orbiting does not accidentally replace the
   * selection"). Called with the picked `AbstractMesh` (or `undefined`
   * when the click hit empty space) for a genuine TAP only -- wired via
   * Babylon's own `scene.onPointerObservable`'s `POINTERTAP` event type,
   * which Babylon itself only raises for a down+up with no meaningful
   * pointer movement between them, already distinct from the drag
   * gesture `camera.attachControl` consumes for orbiting. Only wired
   * when a real `canvas` is supplied (mirrors this module's own
   * attach-control/resize-observer capability checks -- meaningless
   * without a real, on-screen canvas element).
   */
  readonly onMeshPicked?: (mesh: AbstractMesh | undefined) => void;
}

/**
 * Creates a real (non-`NullEngine`), canvas-bound interactive preview
 * viewport -- the one production entrypoint of this module, matching
 * `./preview-scene.ts`'s `createPreviewScene`'s own role one layer down.
 */
export function createPreviewViewport(
  canvas: HTMLCanvasElement,
  options: CreatePreviewViewportOptions = {},
): PreviewViewportHandle {
  const sceneHandle = createPreviewScene(canvas, options.engineOptions);
  return createPreviewViewportFromSceneHandle(sceneHandle, canvas, options);
}

/**
 * The low-level, engine-agnostic entrypoint: builds a viewport (camera,
 * lights, render loop, framing, dispose) directly on top of an
 * already-constructed {@link PreviewSceneHandle}, exactly mirroring
 * `./preview-scene.ts`'s own `createPreviewSceneFromEngine`/
 * `createPreviewScene` split. This is what lets this module's own tests
 * exercise real camera/framing/dispose behavior against a real,
 * headless `NullEngine`-backed `PreviewSceneHandle` without a GPU or DOM
 * canvas.
 *
 * `canvas` is optional and purely additive: when supplied AND the
 * runtime provides a real `ResizeObserver` (true in an actual Electron
 * renderer; never true under this package's plain `node --test` suite,
 * which has no DOM), this function also attaches interactive camera
 * controls (`camera.attachControl`) and a resize observer that calls
 * `engine.resize()` on every observed size change. Omitting `canvas`
 * (or running where `ResizeObserver` genuinely does not exist) safely
 * skips both -- neither is meaningful without a real, on-screen canvas
 * element, and this is an honest capability check, not a test-only
 * shortcut: the same guard runs in production.
 */
export function createPreviewViewportFromSceneHandle(
  sceneHandle: PreviewSceneHandle,
  canvas?: HTMLCanvasElement,
  options: CreatePreviewViewportOptions = {},
): PreviewViewportHandle {
  const { engine, scene } = sceneHandle;

  const camera = new ArcRotateCamera(
    "rsp5PreviewCamera",
    DEFAULT_CAMERA_ALPHA,
    DEFAULT_CAMERA_BETA,
    DEFAULT_CAMERA_RADIUS,
    Vector3.Zero(),
    scene,
  );
  camera.minZ = 0.01;
  camera.lowerRadiusLimit = MIN_FRAMED_RADIUS;
  camera.upperRadiusLimit = null;
  camera.wheelPrecision = 50;
  camera.panningSensibility = 1000;
  scene.activeCamera = camera;
  if (canvas !== undefined) {
    // Modern signature: resolves the bound canvas via the engine itself,
    // no explicit canvas argument needed (confirmed against the
    // installed @babylonjs/core@9.26.2 arcRotateCamera.pure.d.ts).
    camera.attachControl(true);
  }

  // Local, in-process illumination only -- see this module's own top
  // doc comment. A soft upward ambient term (so nothing is ever fully
  // black) plus one directional fill light (so surfaces facing away
  // from straight-up still show real shading/normal variation), both at
  // fixed, reasonable default intensities.
  const ambientLight = new HemisphericLight("rsp5PreviewAmbientLight", new Vector3(0, 1, 0), scene);
  ambientLight.intensity = 0.9;
  const fillLight = new DirectionalLight("rsp5PreviewFillLight", new Vector3(-0.5, -1, -0.3), scene);
  fillLight.intensity = 0.6;

  // RSP-5 FINAL CORRECTION §12.2 ("orientation aid / axes"): a small,
  // non-intrusive world-orientation gizmo -- three self-lit (unlit)
  // colored arrows (red=X, green=Y, blue=Z), drawn at the WORLD origin
  // (never the framed object's own center -- this reflects the world's
  // own axes, not a per-object gizmo). Disposable editor-only meshes,
  // exactly like `camera`/`ambientLight`/`fillLight` above -- see this
  // module's own top doc comment ("OWNERSHIP"): never part of the
  // loaded source's own scene graph, never serialized, never passed to
  // `packages/project-domain`. Re-scaled (never re-created) by
  // `resetView`/`frameToMeshes` below so it stays proportionate to
  // whatever is currently framed.
  // RSP-5 FINAL CORRECTION §12.2 (2026-09-22, item 8): uses
  // `gizmoScaleLinesForCameraDistance` (see its own doc comment above the
  // `AXES_GIZMO_SCALE_FACTOR` constant), not a raw `DEFAULT_CAMERA_RADIUS
  // * AXES_GIZMO_SCALE_FACTOR` multiplication -- the initial, un-framed
  // gizmo must be sized by the same distance-to-gizmo ratio
  // `frameToMeshes` uses once something is actually framed, or it
  // renders far too large (the reported bug). `limitingHalfAngleRadians`
  // is a hoisted function declaration defined further down this same
  // function body -- safe to call here.
  const axesViewer = new AxesViewer(scene, gizmoScaleLinesForCameraDistance(DEFAULT_CAMERA_RADIUS, limitingHalfAngleRadians()));

  let disposed = false;
  let renderFailed = false;

  engine.runRenderLoop(() => {
    if (disposed || renderFailed) {
      return;
    }
    try {
      scene.render();
    } catch (error) {
      // Stop immediately -- never keep calling render() (and therefore
      // never keep invoking onRenderFailure) once it has thrown once.
      renderFailed = true;
      if (!engine.isDisposed) {
        engine.stopRenderLoop();
      }
      options.onRenderFailure?.(error);
    }
  });

  let resizeObserver: ResizeObserver | undefined;
  if (canvas !== undefined && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      if (!disposed && !engine.isDisposed) {
        engine.resize();
      }
    });
    resizeObserver.observe(canvas);
  }

  // RSP-5 consolidated prompt §3 click-picking -- see
  // `CreatePreviewViewportOptions.onMeshPicked`'s own doc comment for why
  // `POINTERTAP` (not `POINTERDOWN`/`POINTERUP`) is the right event, and
  // why this is gated on a real `canvas` the same way attach-control/
  // resize above already are.
  let pointerObserver: ReturnType<typeof scene.onPointerObservable.add> | undefined;
  if (canvas !== undefined && options.onMeshPicked !== undefined) {
    const onMeshPicked = options.onMeshPicked;
    pointerObserver = scene.onPointerObservable.add((pointerInfo) => {
      if (pointerInfo.type !== PointerEventTypes.POINTERTAP) {
        return;
      }
      onMeshPicked(pointerInfo.pickInfo?.hit === true ? (pointerInfo.pickInfo.pickedMesh ?? undefined) : undefined);
    });
  }

  // RSP-5 task 15 correction §6, root-caused via live console inspection
  // against the real running app (not guessed) -- TWO independent bugs
  // both had to be fixed, because either one alone could still leave
  // "Reset view"/"Frame" landing on the wrong camera state:
  //
  // (1) `ArcRotateCamera`'s pointer input accumulates
  // `inertialAlphaOffset`/`inertialBetaOffset`/`inertialRadiusOffset`/
  // `inertialPanningX`/`inertialPanningY` while the user drags to
  // orbit/pan, then keeps applying and decaying that momentum across
  // subsequent render-loop frames (Babylon's default `camera.inertia =
  // 0.9`) even AFTER this module sets `alpha`/`beta`/`radius`/target
  // directly. `resetView` and `frameToMeshes` explicitly zero every
  // inertial offset so a reset/frame action can never be nudged by
  // leftover drag momentum on the next rendered frame.
  //
  // (2) Separately, and independently reproducible with zero inertia
  // involved: `ArcRotateCamera.setTarget(target)` -- confirmed by
  // reading the installed @babylonjs/core@9.26.2 arcRotateCamera.js
  // itself, not assumed -- calls `this.rebuildAnglesAndRadius()`
  // whenever its 4th argument (`cloneAlphaBetaRadius`) is left at its
  // default of `false`. That rebuild recomputes `alpha`/`beta`/`radius`
  // from the camera's current WORLD POSITION relative to the new
  // target -- and since `.position` is only recomputed lazily during
  // the camera's own render-loop update, calling `setTarget()` *after*
  // directly assigning `alpha`/`beta`/`radius` (as `resetView` used to)
  // silently clobbers those assignments with values rebuilt from the
  // camera's still-stale pre-reset position. Verified empirically: with
  // inertia already zero, setting `alpha`/`beta`/`radius` to their
  // defaults and then calling plain `setTarget(Vector3.Zero())`
  // reproduced almost exactly the camera's PRE-reset orbited angle, not
  // the intended default. Passing `cloneAlphaBetaRadius = true` skips
  // that rebuild entirely, so the target moves without touching
  // whatever `alpha`/`beta`/`radius` this function just set.
  function clearPointerInertia(): void {
    camera.inertialAlphaOffset = 0;
    camera.inertialBetaOffset = 0;
    camera.inertialRadiusOffset = 0;
    camera.inertialPanningX = 0;
    camera.inertialPanningY = 0;
  }

  function resetView(): void {
    clearPointerInertia();
    camera.alpha = DEFAULT_CAMERA_ALPHA;
    camera.beta = DEFAULT_CAMERA_BETA;
    camera.radius = DEFAULT_CAMERA_RADIUS;
    camera.lowerRadiusLimit = MIN_FRAMED_RADIUS;
    camera.upperRadiusLimit = null;
    camera.minZ = 0.01;
    camera.maxZ = 10_000;
    // See root cause (2) above: cloneAlphaBetaRadius=true so this
    // retarget can never rebuild-and-clobber the defaults just set.
    camera.setTarget(Vector3.Zero(), false, false, true);
    // RSP-5 FINAL CORRECTION §12.2 (2026-09-22, item 8): same fix as the
    // initial construction above -- `gizmoScaleLinesForCameraDistance`,
    // not a raw multiplication against `DEFAULT_CAMERA_RADIUS`, so a
    // "Reset view" click restores the SAME small on-screen gizmo size a
    // fresh, never-framed viewport now starts with, not the old,
    // oversized one.
    axesViewer.scaleLines = gizmoScaleLinesForCameraDistance(DEFAULT_CAMERA_RADIUS, limitingHalfAngleRadians());
  }

  // RSP-5 consolidated prompt §4C, math verified directly against the
  // installed @babylonjs/core@9.26.2 source (Cameras/camera.pure.js's
  // own `getProjectionMatrix()`, which feeds `engine.getAspectRatio
  // (camera)` and `this.fovMode` into `Matrix.PerspectiveFovLHToRef` --
  // Maths/math.vector.pure.js), not assumed: the OLD framing distance
  // formula (`boundingRadius / Math.sin(camera.fov / 2)`) only accounts
  // for the camera's configured FOV axis (vertical, by default) and
  // silently ignores the OTHER axis entirely. On a narrow/portrait
  // canvas (aspect < 1) with the default `FOVMODE_VERTICAL_FIXED`, the
  // horizontal half-angle is narrower than the vertical one used by the
  // old formula, so a "successfully framed" object could still be
  // clipped left/right. This function returns whichever half-angle
  // (vertical or horizontal, depending on `camera.fovMode` and the
  // engine's current aspect ratio) is the *limiting* -- i.e. smaller --
  // one, so `frameToMeshes` below can size against the axis that would
  // actually clip first, for BOTH portrait and landscape viewports:
  //
  // - `FOVMODE_VERTICAL_FIXED` (Babylon's default): `camera.fov` IS the
  //   vertical half-angle basis directly; the horizontal half-angle is
  //   derived via `tan(horizontalHalf) = aspect * tan(verticalHalf)`.
  // - `FOVMODE_HORIZONTAL_FIXED`: `camera.fov` IS the horizontal
  //   half-angle basis directly; the vertical half-angle is derived via
  //   `tan(verticalHalf) = tan(horizontalHalf) / aspect`.
  //
  // Either way, the smaller of the two is returned, preserving this
  // module's existing sphere-fits-within-a-cone-of-half-angle-θ geometry
  // (`boundingRadius / Math.sin(limitingHalfAngleRadians())`) rather
  // than switching to a different (e.g. tan-based rectangle)
  // approximation.
  function limitingHalfAngleRadians(): number {
    const halfFov = camera.fov / 2;
    const aspectRatio = engine.getAspectRatio(camera);
    if (camera.fovMode === Camera.FOVMODE_HORIZONTAL_FIXED) {
      const horizontalHalf = halfFov;
      const verticalHalf = Math.atan(Math.tan(halfFov) / aspectRatio);
      return Math.min(horizontalHalf, verticalHalf);
    }
    // Default: FOVMODE_VERTICAL_FIXED -- camera.fov is the vertical
    // half-angle basis.
    const verticalHalf = halfFov;
    const horizontalHalf = Math.atan(Math.tan(halfFov) * aspectRatio);
    return Math.min(verticalHalf, horizontalHalf);
  }

  function frameToMeshes(meshes: readonly AbstractMesh[]): FrameOutcome {
    // See the doc comment on `clearPointerInertia` above: without this,
    // a "Frame" click made shortly after a drag can still be dragged
    // off-target over the next few rendered frames by leftover pointer
    // inertia, even though this function sets `radius`/target directly.
    clearPointerInertia();
    const withGeometry = meshes.filter((mesh) => mesh.getTotalVertices() > 0);
    if (withGeometry.length === 0) {
      resetView();
      return "EMPTY_BOUNDS";
    }

    const { min, max } = Mesh.MinMax(withGeometry);
    const size = max.subtract(min);
    if (!Number.isFinite(size.x) || !Number.isFinite(size.y) || !Number.isFinite(size.z)) {
      // Degenerate/unsafe bounds (e.g. a mesh reporting non-finite
      // vertex data) -- never point the camera at an undefined target.
      resetView();
      return "EMPTY_BOUNDS";
    }

    const center = Vector3.Center(min, max);
    // Half the bounding diagonal, floored so a single-point/near-zero
    // bounding box still yields a small, sane, non-zero framing radius
    // rather than collapsing the camera onto its own target.
    const boundingRadius = Math.max(size.length() / 2, MIN_FRAMED_RADIUS);
    const distance = Math.max((boundingRadius / Math.sin(limitingHalfAngleRadians())) * FRAMING_MARGIN, MIN_FRAMED_RADIUS);

    // See root cause (2) on `clearPointerInertia` above: cloneAlphaBetaRadius=true
    // so this retarget preserves the camera's current alpha/beta (its
    // existing orbit angle) instead of Babylon silently recomputing them
    // from the camera's stale world position relative to the new center
    // -- `radius` below is set explicitly regardless, to the freshly
    // computed framing distance.
    camera.setTarget(center, false, false, true);
    camera.radius = distance;
    camera.lowerRadiusLimit = boundingRadius * 0.02;
    camera.upperRadiusLimit = distance * 25;
    camera.minZ = Math.max(boundingRadius * 0.01, 0.001);
    camera.maxZ = Math.max(distance * 50, camera.minZ * 100);
    // RSP-5 FINAL CORRECTION §12.2: proportionate to whatever was just
    // framed -- small relative to a huge source, still readable for a
    // tiny one, never a fixed size that would dwarf or vanish against
    // the actual content.
    axesViewer.scaleLines = boundingRadius * AXES_GIZMO_SCALE_FACTOR;
    return "FRAMED";
  }

  return {
    sceneHandle,
    camera,
    get gizmoScaleLines(): number {
      return axesViewer.scaleLines;
    },
    get isDisposed(): boolean {
      return disposed;
    },
    get hasRenderFailed(): boolean {
      return renderFailed;
    },
    frameToMeshes,
    resetView,
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      resizeObserver?.disconnect();
      if (pointerObserver !== undefined) {
        scene.onPointerObservable.remove(pointerObserver);
      }
      if (!engine.isDisposed) {
        engine.stopRenderLoop();
      }
      // `Camera`/`Light` (unlike `Scene`/`AbstractEngine`) expose no
      // `isDisposed` of their own in this installed @babylonjs/core
      // version (confirmed by grepping every `*.pure.d.ts` under
      // node_modules for `isDisposed` -- only Scene, AbstractEngine,
      // Buffer, Effect, ThinParticleSystem, and PhysicsImpostor declare
      // one). Disposing here is still safe without a guard: this
      // function's own `disposed` flag (checked above) already makes
      // the whole `dispose()` call idempotent, so `camera.dispose()`/
      // `light.dispose()` below can only ever run once each, and both
      // deregister themselves from `scene` as part of their own
      // disposal -- the later `sceneHandle.dispose()` (which disposes
      // `scene`) will not attempt to dispose either one a second time.
      camera.dispose();
      ambientLight.dispose();
      fillLight.dispose();
      axesViewer.dispose();
      sceneHandle.dispose();
    },
  };
}
