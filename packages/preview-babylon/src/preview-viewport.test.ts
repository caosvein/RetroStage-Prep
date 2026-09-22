/**
 * Proves `preview-viewport.ts`'s camera/lighting/render-loop/framing/
 * dispose behavior against the real, installed `@babylonjs/core`
 * library, using its own headless `NullEngine` -- same convention as
 * `preview-scene.test.ts` (see that file's own doc comment) and
 * `decoder-policy.test.ts`. Every test drives the real `ArcRotateCamera`/
 * `Mesh.MinMax`/render-loop machinery; nothing here is a hand-rolled
 * fake standing in for Babylon's own behavior.
 *
 * The render-loop tests genuinely wait on real timer-driven frames --
 * confirmed empirically (not assumed) that `NullEngine.runRenderLoop`
 * schedules its callback via a real `setTimeout`-based loop under plain
 * Node (`AbstractEngine`'s own `_boundRenderFunction`/`_onTimeout`), the
 * same mechanism a real Electron renderer's `requestAnimationFrame`-
 * backed loop stands in for -- so this is a real, if slower, proof of
 * the render loop actually running and actually recovering from a
 * thrown render error, not a simulation of one.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Mesh, MeshBuilder, NullEngine, Vector3 } from "@babylonjs/core";
import { createPreviewSceneFromEngine } from "./preview-scene.ts";
import { createPreviewViewportFromSceneHandle, gizmoScaleLinesForCameraDistance } from "./preview-viewport.ts";

/** Waits for real wall-clock time so NullEngine's timer-driven render loop gets a chance to tick. */
function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

void test("createPreviewViewportFromSceneHandle: creates a camera bound to and active on the scene, plus two lights, initially not disposed", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  assert.equal(viewport.sceneHandle, sceneHandle);
  assert.equal(sceneHandle.scene.activeCamera, viewport.camera);
  assert.equal(sceneHandle.scene.cameras.includes(viewport.camera), true);
  assert.equal(sceneHandle.scene.lights.length, 2);
  assert.equal(viewport.isDisposed, false);

  viewport.dispose();
});

void test("the render loop actually renders real frames without throwing, and genuinely stops rendering once disposed (proven by counting real onAfterRenderObservable firings over real wall-clock time -- RSP-5 consolidated prompt §4D: failureCount === 0 alone would pass even if zero frames ever actually rendered)", async () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  let failureCount = 0;
  let frameCount = 0;
  // Counts real frames Babylon's own render loop actually produced --
  // distinct from merely asserting no failure occurred, which says
  // nothing about whether `runRenderLoop` ever actually rendered
  // anything at all.
  sceneHandle.scene.onAfterRenderObservable.add(() => {
    frameCount += 1;
  });
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle, undefined, {
    onRenderFailure: () => {
      failureCount += 1;
    },
  });

  await waitMs(150);

  // A camera-present scene renders cleanly frame after frame -- proves
  // this module's own camera/light setup is sufficient for
  // `scene.render()` to succeed repeatedly, not just once at creation.
  assert.equal(failureCount, 0);
  assert.ok(frameCount > 0, `expected at least one real rendered frame over 150ms of wall-clock time, got ${frameCount}`);

  viewport.dispose();
  const frameCountAtDispose = frameCount;
  await waitMs(150);

  // The render loop must genuinely stop once disposed -- never keep
  // rendering into a disposed scene/engine after `dispose()` returns.
  assert.equal(frameCount, frameCountAtDispose, "no further frames should render after dispose() has been called");
});

void test("render loop failure recovery: a thrown scene.render() is caught, the loop stops permanently, and onRenderFailure fires exactly once (LOADED status must not silently keep failing every frame)", async () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const failures: unknown[] = [];
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle, undefined, {
    onRenderFailure: (error) => {
      failures.push(error);
    },
  });

  // Let a few real frames render successfully first (this is a recovery
  // proof, not a scene that was always broken), then inject a genuine
  // renderer failure and observe the loop stop itself.
  await waitMs(60);
  const boom = new Error("simulated renderer failure");
  sceneHandle.scene.render = () => {
    throw boom;
  };

  await waitMs(150);
  const failuresAfterFirstWindow = failures.length;
  await waitMs(150);

  assert.equal(failuresAfterFirstWindow, 1);
  assert.equal(failures.length, 1, "the loop must not keep calling render()/onRenderFailure after the first failure");
  assert.equal(failures[0], boom);

  viewport.dispose();
});

void test("frameToMeshes: frames the camera to a mesh's real WORLD-SPACE bounds, correctly handling geometry offset far from the origin", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  const box = MeshBuilder.CreateBox("offsetBox", { size: 2 }, scene);
  box.position.set(50, 20, -30);
  box.computeWorldMatrix(true);

  const outcome = viewport.frameToMeshes([box]);

  assert.equal(outcome, "FRAMED");
  assert.ok(viewport.camera.target.subtract(new Vector3(50, 20, -30)).length() < 0.01, "camera target should equal the box's world-space center");
  assert.ok(Number.isFinite(viewport.camera.radius) && viewport.camera.radius > 0, "camera radius should be a finite positive number");
  assert.ok(viewport.camera.upperRadiusLimit !== null && viewport.camera.upperRadiusLimit > viewport.camera.radius);

  viewport.dispose();
});

void test("frameToMeshes: excludes meshes with no geometry (e.g. a loader's own empty root transform node) from the bounds computation", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  const emptyRoot = new Mesh("__root__", scene);
  emptyRoot.position.set(9999, 9999, 9999);
  emptyRoot.computeWorldMatrix(true);
  assert.equal(emptyRoot.getTotalVertices(), 0);

  const box = MeshBuilder.CreateBox("originBox", { size: 4 }, scene);
  box.computeWorldMatrix(true);

  const outcome = viewport.frameToMeshes([emptyRoot, box]);

  assert.equal(outcome, "FRAMED");
  // If the empty root's far-away position had leaked into the bounds,
  // the target would be nowhere near the origin.
  assert.ok(viewport.camera.target.length() < 0.01, "target should reflect only the box's bounds, not the empty root's position");

  viewport.dispose();
});

void test("frameToMeshes: returns EMPTY_BOUNDS and resets the camera to its default view when nothing supplied has real geometry", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  // Perturb the camera away from its defaults first, so a genuine reset
  // is actually being proven, not merely "already was at the default".
  viewport.camera.alpha = 1.23;
  viewport.camera.beta = 0.5;
  viewport.camera.radius = 500;

  const emptyRoot = new Mesh("__root__", scene);
  const outcome = viewport.frameToMeshes([emptyRoot]);

  assert.equal(outcome, "EMPTY_BOUNDS");
  assert.equal(viewport.camera.alpha, -Math.PI / 2);
  assert.equal(viewport.camera.beta, Math.PI / 2.5);
  assert.equal(viewport.camera.radius, 10);
  assert.equal(viewport.camera.target.length(), 0);

  const outcomeForEmptyArray = viewport.frameToMeshes([]);
  assert.equal(outcomeForEmptyArray, "EMPTY_BOUNDS");

  viewport.dispose();
});

void test("resetView(): restores the fixed default alpha/beta/radius/target even after a real framing call changed them", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  const box = MeshBuilder.CreateBox("box", { size: 8 }, scene);
  box.position.set(-15, 4, 6);
  box.computeWorldMatrix(true);
  assert.equal(viewport.frameToMeshes([box]), "FRAMED");
  assert.notEqual(viewport.camera.radius, 10);

  viewport.resetView();

  assert.equal(viewport.camera.alpha, -Math.PI / 2);
  assert.equal(viewport.camera.beta, Math.PI / 2.5);
  assert.equal(viewport.camera.radius, 10);
  assert.equal(viewport.camera.target.length(), 0);

  viewport.dispose();
});

void test("dispose(): stops the render loop, disposes the camera and both lights, disposes the underlying sceneHandle, and is idempotent", async () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  assert.equal(scene.cameras.length, 1);
  assert.equal(scene.lights.length, 2);

  viewport.dispose();

  assert.equal(viewport.isDisposed, true);
  assert.equal(sceneHandle.isDisposed, true);
  assert.equal(scene.isDisposed, true);
  assert.equal(engine.isDisposed, true);

  assert.doesNotThrow(() => {
    viewport.dispose();
  });
  assert.equal(viewport.isDisposed, true);

  // The render loop must genuinely be stopped -- rendering into a
  // disposed scene/engine would throw every frame otherwise. Waiting a
  // further real interval and confirming no unhandled rejection/throw
  // surfaces is the honest way to prove this without reaching into
  // engine-private state.
  await waitMs(100);
});

void test("two independent viewports (two independent engines) dispose independently -- no shared/global state", () => {
  const engineA = new NullEngine();
  const engineB = new NullEngine();
  const viewportA = createPreviewViewportFromSceneHandle(createPreviewSceneFromEngine(engineA));
  const viewportB = createPreviewViewportFromSceneHandle(createPreviewSceneFromEngine(engineB));

  viewportA.dispose();

  assert.equal(viewportA.isDisposed, true);
  assert.equal(viewportB.isDisposed, false);
  assert.equal(engineB.isDisposed, false);

  viewportB.dispose();
  assert.equal(viewportB.isDisposed, true);
});

// RSP-5 task 15 correction §6 -- the two tests below were added after a
// SECOND real bug (beyond leftover pointer inertia) was found via live
// console inspection against the actual running Electron app: Babylon's
// `ArcRotateCamera.setTarget(target)` silently calls its own
// `rebuildAnglesAndRadius()` -- which recomputes `alpha`/`beta`/`radius`
// from the camera's current `.position` relative to the new target --
// unless `setTarget`'s 4th argument (`cloneAlphaBetaRadius`) is `true`.
// The existing "resetView(): restores the fixed default..." test above
// never exercises this: it never calls `scene.render()`/awaits between
// `frameToMeshes` and `resetView`, so under `NullEngine` the camera's
// `.position` is never actually resynced away from where it started,
// and the bug stays hidden. A real render loop (or, deterministically
// here, a directly-set `.position`) is what exposes it: `.position`
// reflecting a completely different prior orbit state than the
// `alpha`/`beta`/`radius` this module just assigned is exactly what a
// live render loop leaves behind after the user drags the camera.
void test("resetView(): lands exactly on the fixed default alpha/beta/radius/target even when the camera's own .position is stale (Babylon's setTarget() must not silently rebuild angles from it)", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  viewport.camera.position.set(123, -45, 67);
  viewport.camera.alpha = 2.9;
  viewport.camera.beta = 0.1;
  viewport.camera.radius = 999;

  viewport.resetView();

  assert.equal(viewport.camera.alpha, -Math.PI / 2);
  assert.equal(viewport.camera.beta, Math.PI / 2.5);
  assert.equal(viewport.camera.radius, 10);
  assert.equal(viewport.camera.target.length(), 0);

  viewport.dispose();
});

void test("frameToMeshes: preserves the camera's current alpha/beta exactly (does not silently rebuild them from a stale .position) when retargeting to a new bounding center", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  viewport.camera.alpha = 0.77;
  viewport.camera.beta = 1.11;
  // Wildly inconsistent with alpha/beta/radius/target -- proves the fix
  // does not depend on `.position` ever having been in sync.
  viewport.camera.position.set(-500, 500, -500);

  const box = MeshBuilder.CreateBox("box", { size: 6 }, scene);
  box.position.set(30, -10, 5);
  box.computeWorldMatrix(true);

  const outcome = viewport.frameToMeshes([box]);

  assert.equal(outcome, "FRAMED");
  assert.equal(viewport.camera.alpha, 0.77, "alpha must be left exactly as the caller had it, not rebuilt from the stale position");
  assert.equal(viewport.camera.beta, 1.11, "beta must be left exactly as the caller had it, not rebuilt from the stale position");
  assert.ok(viewport.camera.target.subtract(new Vector3(30, -10, 5)).length() < 0.01, "target should equal the box's real world-space center");

  viewport.dispose();
});

void test("resetView() and frameToMeshes(): both zero out any leftover pointer-drag inertia (inertialAlphaOffset/BetaOffset/RadiusOffset/PanningX/PanningY), so a reset/frame action is never nudged by momentum from a preceding drag on the next rendered frame", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  function setFakeInertia(): void {
    viewport.camera.inertialAlphaOffset = 5;
    viewport.camera.inertialBetaOffset = 5;
    viewport.camera.inertialRadiusOffset = 50;
    viewport.camera.inertialPanningX = 5;
    viewport.camera.inertialPanningY = 5;
  }

  setFakeInertia();
  viewport.resetView();
  assert.equal(viewport.camera.inertialAlphaOffset, 0);
  assert.equal(viewport.camera.inertialBetaOffset, 0);
  assert.equal(viewport.camera.inertialRadiusOffset, 0);
  assert.equal(viewport.camera.inertialPanningX, 0);
  assert.equal(viewport.camera.inertialPanningY, 0);

  const box = MeshBuilder.CreateBox("box", { size: 3 }, scene);
  box.computeWorldMatrix(true);
  setFakeInertia();
  viewport.frameToMeshes([box]);
  assert.equal(viewport.camera.inertialAlphaOffset, 0);
  assert.equal(viewport.camera.inertialBetaOffset, 0);
  assert.equal(viewport.camera.inertialRadiusOffset, 0);
  assert.equal(viewport.camera.inertialPanningX, 0);
  assert.equal(viewport.camera.inertialPanningY, 0);

  viewport.dispose();
});

// RSP-5 FINAL CORRECTION §12.1 ("viewport resize... regression test
// where practical") -- this module's own top doc comment notes
// ResizeObserver is "never true under this package's plain `node --test`
// suite, which has no DOM", but that only means the GLOBAL is absent by
// default, not that the wiring is untestable: supplying a fake
// `ResizeObserver` global plus a minimal canvas-like object (empirically
// confirmed via a standalone probe script, run against the real
// installed @babylonjs/core, that `camera.attachControl(true)` does not
// throw against such an object under a NullEngine) proves the real
// resize-observer -> engine.resize() wiring end-to-end, leaving only
// the genuinely DOM-dependent parts (actual ResizeObserver browser
// behavior itself, actual canvas pixel dimensions) to the real Electron
// smoke test.
void test("canvas + ResizeObserver wiring: observes the supplied canvas exactly once, and every observed resize callback firing drives a real engine.resize() call -- until disposed, after which it is a safe no-op", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);

  const fakeCanvas = {
    addEventListener(): void {},
    removeEventListener(): void {},
    getBoundingClientRect(): DOMRect {
      return { left: 0, top: 0, width: 100, height: 100 } as DOMRect;
    },
    clientWidth: 100,
    clientHeight: 100,
    style: {},
    tabIndex: 0,
    focus(): void {},
    ownerDocument: { defaultView: globalThis },
  } as unknown as HTMLCanvasElement;

  let observedCallback: (() => void) | undefined;
  const observedTargets: unknown[] = [];
  let disconnectCallCount = 0;
  class FakeResizeObserver {
    constructor(callback: () => void) {
      observedCallback = callback;
    }
    observe(target: unknown): void {
      observedTargets.push(target);
    }
    disconnect(): void {
      disconnectCallCount += 1;
    }
    unobserve(): void {}
  }
  const globalWithResizeObserver = globalThis as { ResizeObserver?: unknown };
  const originalResizeObserver = globalWithResizeObserver.ResizeObserver;
  globalWithResizeObserver.ResizeObserver = FakeResizeObserver;

  try {
    let resizeCallCount = 0;
    const originalResize = engine.resize.bind(engine);
    engine.resize = (...args: Parameters<typeof engine.resize>): ReturnType<typeof engine.resize> => {
      resizeCallCount += 1;
      return originalResize(...args);
    };

    const viewport = createPreviewViewportFromSceneHandle(sceneHandle, fakeCanvas, {});

    assert.equal(observedTargets.length, 1, "the fake canvas must be observed exactly once");
    assert.equal(observedTargets[0], fakeCanvas);
    assert.equal(typeof observedCallback, "function", "a resize callback must have been registered with the observer");

    observedCallback?.();
    assert.equal(resizeCallCount, 1, "the observed resize callback must drive a real engine.resize() call");

    observedCallback?.();
    observedCallback?.();
    assert.equal(resizeCallCount, 3, "every observed resize callback firing must call engine.resize() again");

    viewport.dispose();
    assert.equal(disconnectCallCount, 1, "dispose() must disconnect the resize observer");

    const resizeCallCountAtDispose = resizeCallCount;
    observedCallback?.();
    assert.equal(resizeCallCount, resizeCallCountAtDispose, "engine.resize() must not be called again once the viewport is disposed");
  } finally {
    globalWithResizeObserver.ResizeObserver = originalResizeObserver;
  }
});

// RSP-5 FINAL CORRECTION §12.2 ("orientation aid / axes").
void test("world-orientation gizmo (AxesViewer): creating a viewport adds its disposable axis mesh(es) to the scene, and viewport.dispose() disposes them without throwing", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;

  const meshCountBeforeCreate = scene.meshes.length;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  assert.ok(
    scene.meshes.length > meshCountBeforeCreate,
    "creating a viewport should add at least the world-orientation gizmo's own axis mesh(es) to the scene",
  );

  assert.doesNotThrow(() => {
    viewport.dispose();
  });
  assert.equal(scene.isDisposed, true);
});

void test("world-orientation gizmo (AxesViewer): repeated frameToMeshes()/resetView() calls only rescale the existing gizmo, never add further mesh instances to the scene", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  const meshCountAfterCreate = scene.meshes.length;

  const box = MeshBuilder.CreateBox("gizmoProbeBox", { size: 3 }, scene);
  box.computeWorldMatrix(true);
  const meshCountAfterAddingBox = meshCountAfterCreate + 1;
  assert.equal(scene.meshes.length, meshCountAfterAddingBox);

  assert.equal(viewport.frameToMeshes([box]), "FRAMED");
  assert.equal(
    scene.meshes.length,
    meshCountAfterAddingBox,
    "frameToMeshes() must not add any new mesh instances (the gizmo is rescaled in place)",
  );

  viewport.resetView();
  assert.equal(
    scene.meshes.length,
    meshCountAfterAddingBox,
    "resetView() must not add any new mesh instances (the gizmo is rescaled in place)",
  );

  assert.equal(viewport.frameToMeshes([box]), "FRAMED");
  viewport.resetView();
  assert.equal(viewport.frameToMeshes([]), "EMPTY_BOUNDS");
  assert.equal(
    scene.meshes.length,
    meshCountAfterAddingBox,
    "repeated frame/reset cycles must never leak additional gizmo mesh instances",
  );

  viewport.dispose();
});

// RSP-5 FINAL CORRECTION §12.2 (2026-09-22, item 8) -- root-caused via
// live screenshot against the real running app: the gizmo appeared
// "huge... not a small non-intrusive overlay" SPECIFICALLY in the
// un-framed whole-source-inspector view (before any frameToMeshes() call
// has ever run), while rendering correctly small once a preview was
// actually framed. See `gizmoScaleLinesForCameraDistance`'s own doc
// comment in preview-viewport.ts for the full root-cause explanation.
void test("gizmoScaleLinesForCameraDistance: is exactly linear in camera distance for a fixed half-angle, is 0 at distance 0, and grows with a wider half-angle -- the pure formula the fix is built on", () => {
  const halfAngle = 0.4;
  const ratio = gizmoScaleLinesForCameraDistance(1, halfAngle);

  assert.ok(ratio > 0, "the ratio for a unit distance must be a positive number");
  assert.ok(
    Math.abs(gizmoScaleLinesForCameraDistance(10, halfAngle) - ratio * 10) < 1e-9,
    "scale must be exactly linear in camera distance",
  );
  assert.ok(
    Math.abs(gizmoScaleLinesForCameraDistance(250, halfAngle) - ratio * 250) < 1e-9,
    "the same ratio must hold at a very different (e.g. whole-source-scale) camera distance",
  );
  assert.equal(gizmoScaleLinesForCameraDistance(0, halfAngle), 0);

  // A wider half-angle (less zoomed) means more of the frustum is
  // visible at the same distance, so a fixed-angular-fraction gizmo must
  // be proportionally LARGER in world units to still read the same size
  // on screen.
  assert.ok(gizmoScaleLinesForCameraDistance(10, 0.6) > gizmoScaleLinesForCameraDistance(10, 0.4));
});

void test("world-orientation gizmo (AxesViewer): the un-framed default view and a real frameToMeshes() framing now scale the gizmo by the IDENTICAL distance ratio -- this is the actual reported bug ('huge gizmo in the whole-source inspector view, small once a bounded preview is framed'), proven end-to-end against the real wired-in axesViewer.scaleLines value (not just the pure formula in isolation), using the real camera/engine's own actual fov/aspect", () => {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const { scene } = sceneHandle;
  const viewport = createPreviewViewportFromSceneHandle(sceneHandle);

  // Mirrors preview-viewport.ts's own (unexported) limitingHalfAngleRadians()
  // for the default FOVMODE_VERTICAL_FIXED case, using only the PUBLIC
  // camera/engine APIs a caller outside that module actually has.
  function limitingHalfAngleRadiansForTest(): number {
    const halfFov = viewport.camera.fov / 2;
    const aspectRatio = engine.getAspectRatio(viewport.camera);
    const verticalHalf = halfFov;
    const horizontalHalf = Math.atan(Math.tan(halfFov) * aspectRatio);
    return Math.min(verticalHalf, horizontalHalf);
  }

  // The un-framed default state: nothing has been framed yet, so
  // camera.radius is still exactly the fixed default distance, and
  // gizmoScaleLines reflects this module's own initial-construction call
  // site.
  const defaultDistance = viewport.camera.radius;
  const halfAngleAtDefault = limitingHalfAngleRadiansForTest();
  const ratioAtDefault = viewport.gizmoScaleLines / defaultDistance;
  assert.ok(
    Math.abs(ratioAtDefault - gizmoScaleLinesForCameraDistance(1, halfAngleAtDefault)) < 1e-9,
    "the un-framed default gizmoScaleLines must actually be wired through gizmoScaleLinesForCameraDistance, not a leftover raw multiplication",
  );

  const box = MeshBuilder.CreateBox("box", { size: 40 }, scene);
  box.computeWorldMatrix(true);
  assert.equal(viewport.frameToMeshes([box]), "FRAMED");

  const framedDistance = viewport.camera.radius;
  assert.notEqual(
    framedDistance,
    defaultDistance,
    "framing a real box must actually move the camera to a different distance, or this test would not exercise the bug",
  );
  const ratioAfterFraming = viewport.gizmoScaleLines / framedDistance;

  assert.ok(
    Math.abs(ratioAtDefault - ratioAfterFraming) < 1e-9,
    `the un-framed default view and the framed view must scale the gizmo by the identical distance ratio (got ${ratioAtDefault} vs ${ratioAfterFraming}) -- a mismatch here is exactly the reported "huge gizmo in the whole-source inspector view" bug`,
  );

  // resetView() must restore that same un-framed ratio too, not the old
  // (bug-reproducing) raw DEFAULT_CAMERA_RADIUS * AXES_GIZMO_SCALE_FACTOR
  // value.
  viewport.resetView();
  const ratioAfterReset = viewport.gizmoScaleLines / viewport.camera.radius;
  assert.ok(
    Math.abs(ratioAfterReset - ratioAtDefault) < 1e-9,
    "resetView() must restore the identical un-framed gizmo-to-distance ratio, matching a fresh viewport's own initial state",
  );

  viewport.dispose();
});
