import assert from "node:assert/strict";
import { test } from "node:test";
import { isWellFormedPreviewSourceSnapshot } from "./preview-source-snapshot.ts";
import type { PreviewSourceSnapshot } from "./preview-source-snapshot.ts";

function validSnapshot(): PreviewSourceSnapshot {
  return {
    primaryBytes: new Uint8Array([0x67, 0x6c, 0x54, 0x46]),
    primaryFileName: "scene.glb",
    resolvedResources: new Map([
      ["texture.png", new Uint8Array([1, 2, 3])],
    ]),
  };
}

void test("isWellFormedPreviewSourceSnapshot: accepts a real, well-formed snapshot", () => {
  assert.equal(isWellFormedPreviewSourceSnapshot(validSnapshot()), true);
});

void test("isWellFormedPreviewSourceSnapshot: accepts an empty resolvedResources map (self-contained .glb)", () => {
  const snapshot: PreviewSourceSnapshot = {
    ...validSnapshot(),
    resolvedResources: new Map(),
  };
  assert.equal(isWellFormedPreviewSourceSnapshot(snapshot), true);
});

void test("isWellFormedPreviewSourceSnapshot: rejects empty primaryBytes", () => {
  const snapshot: PreviewSourceSnapshot = {
    ...validSnapshot(),
    primaryBytes: new Uint8Array(0),
  };
  assert.equal(isWellFormedPreviewSourceSnapshot(snapshot), false);
});

void test("isWellFormedPreviewSourceSnapshot: rejects an empty primaryFileName", () => {
  const snapshot: PreviewSourceSnapshot = {
    ...validSnapshot(),
    primaryFileName: "",
  };
  assert.equal(isWellFormedPreviewSourceSnapshot(snapshot), false);
});

void test("isWellFormedPreviewSourceSnapshot: rejects a resolvedResources entry that is not real bytes", () => {
  const snapshot = {
    ...validSnapshot(),
    resolvedResources: new Map([["texture.png", "not-bytes" as unknown as Uint8Array]]),
  };
  assert.equal(isWellFormedPreviewSourceSnapshot(snapshot), false);
});
