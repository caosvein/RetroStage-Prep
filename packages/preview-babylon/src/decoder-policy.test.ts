import assert from "node:assert/strict";
import { test } from "node:test";

import { DracoDecoder } from "@babylonjs/core/Meshes/Compression/dracoDecoder.js";
import { MeshoptCompression } from "@babylonjs/core/Meshes/Compression/meshoptCompression.js";
import { KhronosTextureContainer2 } from "@babylonjs/core/Misc/khronosTextureContainer2.js";

import { NEUTRALIZED_DECODER_URL, initializePreviewDecoderPolicy } from "./decoder-policy.ts";

const BABYLON_CDN_HOST_PATTERN = /(cdn|preview)\.babylonjs\.com/;

void test("before initializePreviewDecoderPolicy(): the real @babylonjs/core defaults do point at Babylon's own CDN (proves this test would catch a real regression, not a tautology)", () => {
  const dracoDefaults = JSON.stringify(DracoDecoder.DefaultConfiguration);
  const meshoptDefaults = JSON.stringify(MeshoptCompression.Configuration);
  const ktx2Defaults = JSON.stringify(KhronosTextureContainer2.URLConfig);

  assert.match(dracoDefaults, BABYLON_CDN_HOST_PATTERN, "DracoDecoder's own library default must reference a Babylon CDN host before neutralization");
  assert.match(meshoptDefaults, BABYLON_CDN_HOST_PATTERN, "MeshoptCompression's own library default must reference a Babylon CDN host before neutralization");
  assert.match(ktx2Defaults, BABYLON_CDN_HOST_PATTERN, "KhronosTextureContainer2's own library default must reference a Babylon CDN host before neutralization");
});

void test("initializePreviewDecoderPolicy(): neutralizes every Draco/meshopt/KTX2 CDN URL to the inert placeholder", () => {
  initializePreviewDecoderPolicy();

  assert.deepEqual(DracoDecoder.DefaultConfiguration, {
    wasmUrl: NEUTRALIZED_DECODER_URL,
    wasmBinaryUrl: NEUTRALIZED_DECODER_URL,
    fallbackUrl: NEUTRALIZED_DECODER_URL,
  });

  assert.deepEqual(MeshoptCompression.Configuration, {
    decoder: { url: NEUTRALIZED_DECODER_URL },
  });

  const ktx2Config = KhronosTextureContainer2.URLConfig;
  for (const [key, value] of Object.entries(ktx2Config)) {
    assert.equal(value, NEUTRALIZED_DECODER_URL, `KhronosTextureContainer2.URLConfig.${key} must be neutralized`);
  }

  // No field of any of the three post-neutralization configuration
  // objects may still reference a Babylon CDN host -- the concrete,
  // repeatable proof this whole module exists to establish.
  const allConfigsSerialized = JSON.stringify([
    DracoDecoder.DefaultConfiguration,
    MeshoptCompression.Configuration,
    KhronosTextureContainer2.URLConfig,
  ]);
  assert.doesNotMatch(allConfigsSerialized, BABYLON_CDN_HOST_PATTERN);
});

void test("NEUTRALIZED_DECODER_URL is not an http(s) URL (never a real network-fetchable scheme)", () => {
  assert.equal(NEUTRALIZED_DECODER_URL.startsWith("http://"), false);
  assert.equal(NEUTRALIZED_DECODER_URL.startsWith("https://"), false);
});

void test("initializePreviewDecoderPolicy(): calling it a second time is idempotent (still fully neutralized)", () => {
  initializePreviewDecoderPolicy();
  initializePreviewDecoderPolicy();

  assert.deepEqual(DracoDecoder.DefaultConfiguration, {
    wasmUrl: NEUTRALIZED_DECODER_URL,
    wasmBinaryUrl: NEUTRALIZED_DECODER_URL,
    fallbackUrl: NEUTRALIZED_DECODER_URL,
  });
});
