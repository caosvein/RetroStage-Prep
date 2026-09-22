/**
 * Proves `createPreviewSceneFromEngine`'s create/dispose lifecycle against
 * the real `@babylonjs/core` library -- using its own `NullEngine` (a
 * genuine, headless engine implementation the library ships for exactly
 * this purpose), not a mock or a hand-rolled fake. This matches this
 * codebase's established testing convention of proving behavior against
 * real installed dependencies wherever one exists (see
 * `decoder-policy.test.ts`'s use of the real Draco/meshopt/KTX2 defaults).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { NullEngine } from "@babylonjs/core";
import { createPreviewSceneFromEngine } from "./preview-scene.ts";

void test("createPreviewSceneFromEngine: creates a real Scene bound to the given engine, both initially not disposed", () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);

  assert.equal(handle.engine, engine);
  assert.equal(handle.scene.getEngine(), engine);
  assert.equal(handle.isDisposed, false);
  assert.equal(handle.scene.isDisposed, false);
  assert.equal(engine.isDisposed, false);

  handle.dispose();
});

void test("dispose(): disposes the real Scene AND the real Engine, and flips isDisposed", () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  const { scene } = handle;

  handle.dispose();

  assert.equal(handle.isDisposed, true);
  assert.equal(scene.isDisposed, true);
  assert.equal(engine.isDisposed, true);
});

void test("dispose(): idempotent -- a second call is a safe no-op, never throws", () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);

  handle.dispose();
  assert.doesNotThrow(() => {
    handle.dispose();
  });
  assert.equal(handle.isDisposed, true);
});

void test("dispose(): safe even if the underlying scene/engine were already disposed independently first", () => {
  // Guards the `if (!scene.isDisposed)` / `if (!engine.isDisposed)` checks
  // inside dispose() -- proves this handle never calls Babylon's own
  // dispose() a second time on an object the caller (or Babylon itself)
  // already disposed out-of-band, which Babylon does not guarantee is
  // itself idempotent.
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);

  handle.scene.dispose();
  assert.doesNotThrow(() => {
    handle.dispose();
  });
  assert.equal(handle.isDisposed, true);
  assert.equal(engine.isDisposed, true);
});

void test("two independent handles from two independent engines dispose independently -- no shared/global state", () => {
  const engineA = new NullEngine();
  const engineB = new NullEngine();
  const handleA = createPreviewSceneFromEngine(engineA);
  const handleB = createPreviewSceneFromEngine(engineB);

  handleA.dispose();

  assert.equal(handleA.isDisposed, true);
  assert.equal(handleB.isDisposed, false);
  assert.equal(engineB.isDisposed, false);

  handleB.dispose();
  assert.equal(handleB.isDisposed, true);
});
