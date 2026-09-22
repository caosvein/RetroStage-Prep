/**
 * RSP-5 Babylon.js preview -- decoder-admission CDN-fetch mitigation.
 *
 * WHY THIS MODULE EXISTS. Confirmed directly against the installed
 * `@babylonjs/core@9.26.2` type declarations (`Meshes/Compression/
 * dracoDecoder.d.ts`, `Meshes/Compression/meshoptCompression.d.ts`,
 * `Misc/khronosTextureContainer2.d.ts`) and recorded in
 * `docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md`
 * §4's flagged finding: `@babylonjs/core`'s Draco/meshopt/KTX2 decoders do
 * not bundle their own runtime JS+WASM module. Each one instead defaults
 * to lazily fetching it from `https://cdn.babylonjs.com/...` (or
 * `https://preview.babylonjs.com/...` for the KTX2 transcoder's own
 * dependencies) the first time a loaded glTF/GLB actually declares the
 * corresponding extension (`KHR_draco_mesh_compression`,
 * `EXT_meshopt_compression`, `KHR_texture_basisu`). Left at those
 * defaults, merely opening an untrusted source for **preview** -- with no
 * separate, deliberate decoder-admission decision -- would make the
 * renderer process issue an uncontrolled outbound HTTPS request to a
 * third-party CDN as a side effect of Babylon's own loader, which is a
 * live violation of canonical Source 14's default-deny, local-only
 * resource-resolution posture and of this repository's standing
 * prohibition on Draco/KTX2/Basis/meshopt decoder admission for RSP-5.
 *
 * `initializePreviewDecoderPolicy()` is this checkpoint's chosen mitigation
 * (option 1 of the two the admission document's §4 surfaced): it
 * overwrites all three decoders' own static configuration objects with
 * {@link NEUTRALIZED_DECODER_URL} in place of every Babylon-CDN URL, so
 * that IF a source's declared extension somehow ever reached one of these
 * decoders (it should not -- see below), the decoder would fail closed
 * against an inert, non-fetchable placeholder rather than silently
 * phoning home. This is a defense-in-depth backstop, not the primary
 * control: the primary control is that `packages/intake`'s own extension
 * gate (`classifySourceExtensions`) already classifies all three
 * extensions as `UNSUPPORTED_BLOCKING` and stops such a source from ever
 * reaching `INSPECTED`, and this package's own `loadSourceForPreview` (a
 * later RSP-5 implementation task, out of this checkpoint's scope) is
 * designed to independently re-check `InspectionResult.extensionUsage`
 * before ever calling into `@babylonjs/loaders` at all -- the "double
 * lock" `docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_
 * DESIGN.md` §4 describes. This module is the third, independent layer:
 * even if both upstream checks were somehow bypassed, Babylon's own
 * decoder would still fail rather than fetch.
 *
 * MUST be called exactly once, before any scene or loader is ever
 * created -- see this package's own top-level doc comment once the full
 * preview API exists (RSP-5 steps 4-6). Calling it more than once is
 * harmless (each call simply re-applies the same neutralized
 * configuration) but unnecessary.
 *
 * WASM-asset honesty note (NOT this module's concern to fix, recorded
 * here so a reader of this file sees it in context): `@babylonjs/core`
 * physically bundles six `.wasm` files under its own `assets/` directory
 * (Draco decode/encode, Basis transcoding, and two WebGPU shader-compiler
 * modules unrelated to content decoding). This module's neutralization
 * does not touch those files' presence on disk -- they remain installed,
 * inert, dead weight -- it only ensures no *code path this application
 * exercises* ever fetches, loads, or executes one of the CDN-hosted
 * variants network-side. See `third-party/NATIVE_WASM_INVENTORY.md`'s
 * Babylon.js entry and
 * `docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md`'s
 * CORR2 addendum for the full accounting of those bundled files and why
 * they are never loaded by any RetroStage Prep code path.
 */
import { DracoDecoder } from "@babylonjs/core/Meshes/Compression/dracoDecoder.js";
import { MeshoptCompression } from "@babylonjs/core/Meshes/Compression/meshoptCompression.js";
import { KhronosTextureContainer2 } from "@babylonjs/core/Misc/khronosTextureContainer2.js";

/**
 * An intentionally inert, non-fetchable placeholder URL. Not `http(s)://`,
 * not a real network scheme any of these three decoders' own loading code
 * would successfully resolve -- if any code path ever attempted to
 * actually load a "decoder module" from this value, it fails closed
 * (parse/security/fetch error) rather than succeeding, and in every case
 * makes zero outbound network requests, unlike the real
 * `cdn.babylonjs.com`/`preview.babylonjs.com` defaults it replaces.
 *
 * `KhronosTextureContainer2.URLConfig`'s own doc comment states that a
 * `null` field value falls BACK to the CDN default, so `null`/`undefined`
 * cannot be used here -- every field this module sets is deliberately a
 * concrete, inert string instead.
 */
export const NEUTRALIZED_DECODER_URL = "about:blank#rsp5-decoder-admission-disabled";

/**
 * Neutralizes every Babylon.js-CDN URL this repository's admitted
 * `@babylonjs/core`/`@babylonjs/loaders` version defaults to for the
 * Draco, meshopt, and KTX2/Basis decoders. See this module's own doc
 * comment above for the full rationale and the double-lock context this
 * sits inside. Idempotent -- safe to call more than once.
 */
export function initializePreviewDecoderPolicy(): void {
  DracoDecoder.DefaultConfiguration = {
    wasmUrl: NEUTRALIZED_DECODER_URL,
    wasmBinaryUrl: NEUTRALIZED_DECODER_URL,
    fallbackUrl: NEUTRALIZED_DECODER_URL,
  };

  MeshoptCompression.Configuration = {
    decoder: {
      url: NEUTRALIZED_DECODER_URL,
    },
  };

  KhronosTextureContainer2.URLConfig = {
    jsDecoderModule: NEUTRALIZED_DECODER_URL,
    wasmUASTCToASTC: NEUTRALIZED_DECODER_URL,
    wasmUASTCToBC7: NEUTRALIZED_DECODER_URL,
    wasmUASTCToRGBA_UNORM: NEUTRALIZED_DECODER_URL,
    wasmUASTCToRGBA_SRGB: NEUTRALIZED_DECODER_URL,
    wasmUASTCToR8_UNORM: NEUTRALIZED_DECODER_URL,
    wasmUASTCToRG8_UNORM: NEUTRALIZED_DECODER_URL,
    jsMSCTranscoder: NEUTRALIZED_DECODER_URL,
    wasmMSCTranscoder: NEUTRALIZED_DECODER_URL,
    wasmZSTDDecoder: NEUTRALIZED_DECODER_URL,
  };
}
