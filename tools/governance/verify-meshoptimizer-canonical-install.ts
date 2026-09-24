import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/**
 * RSP-6C CORR1/CORR2 item 10: reproducible evidence procedure for the
 * `meshoptimizer` embedded-WASM component, to be run ONLY AFTER a real
 * `pnpm install` has been performed on this repository's canonical
 * Windows validation toolchain (RSP-6C's own admission doc,
 * `docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md` §5, and
 * `third-party/NATIVE_WASM_INVENTORY.md` entry 6, both record that this
 * has NOT yet happened as of CORR2).
 *
 * WHAT THIS SCRIPT DOES:
 *  1. Resolves the REAL installed `meshoptimizer/simplifier` subpath
 *     export from `packages/geometry`'s own package boundary --
 *     `meshoptimizer` is a direct dependency of `packages/geometry`, not
 *     of the workspace root or of `tools/governance`, so resolution is
 *     rooted at `packages/geometry/package.json` rather than assuming
 *     root-level pnpm hoisting (CORR2 fix; fails loudly, with a clear
 *     message, if the package is not actually installed there -- it
 *     never fabricates or assumes a result).
 *  2. Computes the containing `meshopt_simplifier.js` file's own SHA-256
 *     and byte length.
 *  3. Extracts and DECODES the embedded WASM payload using the exact
 *     same `unpack()` algorithm the package's own runtime code uses
 *     (`var wasm = '...'` packed string plus `var wasmpack = new
 *     Uint8Array([...])` 60-entry lookup table (only indices 0-59 are
 *     ever dereferenced by the decode algorithm's `first < 60` branch) --
 *     see
 *     `extractWasmStringAndPackTable`/`unpackEmbeddedWasm` below, and
 *     RSP-6C's own admission doc §3 for the discovery of this embedding
 *     shape). This is a faithful, independently-reviewable
 *     re-implementation of the package's own decode logic, not an
 *     `eval` of untrusted code.
 *  4. Computes the DECODED WASM byte stream's own byte length and
 *     SHA-256 -- the actual evidence item 10 asks for, distinct from
 *     (2)'s containing-JS-file hash, which the admission doc already
 *     recorded from non-canonical research.
 *  5. Reads the resolved package's own `package.json` and FAILS CLOSED
 *     (non-zero exit, not a warning) unless its version and license
 *     exactly match the admitted values. This script is an admission
 *     verifier, not a reporter: a version or license drift is treated
 *     as a hard failure, the same as a missing package.
 *  6. FAILS CLOSED unless the decoded WASM bytes begin with the real
 *     WASM magic number and version (`00 61 73 6d 01 00 00 00`) --
 *     proof the decode produced an actual WASM module, not just bytes
 *     that happened not to crash the decoder.
 *
 * WHAT THIS SCRIPT DOES NOT DO:
 *  - It does NOT read or parse `pnpm-lock.yaml`. Lockfile integrity for
 *    `meshoptimizer` (that `pnpm-lock.yaml` records `meshoptimizer@1.2.0`
 *    with a real integrity hash) is independently proven by
 *    `pnpm-lock.yaml` itself together with
 *    `tools/governance/verify-dependency-baseline.ts`
 *    (`pnpm verify:dependency-baseline`) during the owner's Windows
 *    canonical-install admission step -- this script deliberately does
 *    not duplicate that check or add a YAML-parsing dependency solely
 *    to re-derive it.
 *  - It never writes the decoded WASM bytes to any file ("do not commit
 *    a decoded .wasm artifact") -- only their length and hash are
 *    printed.
 *  - It never fabricates a result: every failure mode above exits
 *    non-zero with a clear message rather than printing placeholder or
 *    partial evidence.
 *  - It is not wired into `npm test`, `pnpm validate`, or any other
 *    currently-enforced gate -- it is a standalone, manually-invoked
 *    procedure (`pnpm verify:meshoptimizer-canonical-install`), because
 *    running it before the canonical install exists would only ever
 *    fail, and fabricating canonical-install evidence now is explicitly
 *    forbidden.
 *
 * USAGE (after the real canonical `pnpm install`):
 *   pnpm verify:meshoptimizer-canonical-install
 *
 * The optional `--path <file>` flag overrides which `meshopt_simplifier.js`
 * file is inspected -- intended ONLY for validating this script's own
 * extraction/decode/fail-closed logic against a non-canonical copy (for
 * example, an out-of-repo sandbox vendor copy); its output is never
 * itself canonical-install evidence and this script says so explicitly
 * whenever it is used.
 */

const GEOMETRY_PACKAGE_JSON_URL = new URL("../../packages/geometry/package.json", import.meta.url);
const SIMPLIFIER_SUBPATH = "meshoptimizer/simplifier";
const EXPECTED_ADMITTED_VERSION = "1.2.0";
const EXPECTED_ADMITTED_LICENSE = "MIT";
const WASM_MAGIC_AND_VERSION = Uint8Array.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
const EXPECTED_WASMPACK_LENGTH = 60;

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function parseCliPathOverride(argv: readonly string[]): string | undefined {
  const flagIndex = argv.indexOf("--path");
  if (flagIndex === -1) {
    return undefined;
  }
  const value = argv[flagIndex + 1];
  if (value === undefined) {
    throw new Error("--path requires a file path argument.");
  }
  return value;
}

/**
 * Resolves `meshoptimizer/simplifier` from `packages/geometry`'s own
 * package boundary -- `meshoptimizer` is a direct dependency of
 * `packages/geometry` (see `packages/geometry/package.json`), not of the
 * workspace root or of `tools/governance`, so `createRequire` is rooted
 * at that package's `package.json` rather than at this script's own
 * location. This is correct under normal pnpm isolated-workspace
 * dependency placement, where a package only resolves its own direct
 * dependencies (and does not rely on root-level hoisting).
 */
function resolveMeshoptSimplifierJsPath(): string {
  const geometryPackageRequire = createRequire(GEOMETRY_PACKAGE_JSON_URL);
  return geometryPackageRequire.resolve(SIMPLIFIER_SUBPATH);
}

/**
 * Replicates `meshopt_simplifier.js`'s own embedded `unpack()` decode
 * algorithm exactly, as observed in the real package source (see this
 * module's own doc comment). `wasmString` is the packed ASCII payload
 * (`var wasm = '...'`); `wasmpack` is the 60-entry lookup table (`var
 * wasmpack = new Uint8Array([...])`) the package's own decode step reads
 * from. Fails closed (throws) on any internal index or lookup that would
 * otherwise have silently produced a wrong byte -- an admission verifier
 * must never substitute a placeholder value into evidence it reports.
 */
function unpackEmbeddedWasm(wasmString: string, wasmpack: Uint8Array): Uint8Array {
  const result = new Uint8Array(wasmString.length);
  for (let i = 0; i < wasmString.length; i += 1) {
    const ch = wasmString.charCodeAt(i);
    result[i] = ch > 96 ? ch - 97 : ch > 64 ? ch - 39 : ch + 4;
  }
  let write = 0;
  for (let i = 0; i < wasmString.length; i += 1) {
    const first = result[i];
    if (first === undefined) {
      throw new Error(`unpackEmbeddedWasm: internal index ${String(i)} out of bounds during decode.`);
    }
    if (first < 60) {
      const looked = wasmpack[first];
      if (looked === undefined) {
        throw new Error(
          `unpackEmbeddedWasm: wasmpack has no entry at index ${String(first)} (table length ${String(wasmpack.length)}) -- refusing to substitute a placeholder byte into admission evidence.`,
        );
      }
      result[write] = looked;
    } else {
      i += 1;
      const second = result[i];
      if (second === undefined) {
        throw new Error(`unpackEmbeddedWasm: internal index ${String(i)} out of bounds during decode (two-byte form).`);
      }
      result[write] = (first - 60) * 64 + second;
    }
    write += 1;
  }
  return result.slice(0, write);
}

interface WasmStringAndPackTable {
  readonly wasmString: string;
  readonly wasmpack: Uint8Array;
}

function extractWasmStringAndPackTable(source: string): WasmStringAndPackTable {
  const wasmMatch = /var wasm =\s*\n?\s*'([^']+)';/.exec(source);
  if (wasmMatch === null || wasmMatch[1] === undefined) {
    throw new Error(
      "could not find the embedded `var wasm = '...';` packed string literal in the resolved meshopt_simplifier.js -- the package's internal shape may have changed since this script was written; update the extraction logic rather than assuming the old result still applies.",
    );
  }
  const packMatch = /var wasmpack = new Uint8Array\(\[([^\]]+)\]\);/.exec(source);
  if (packMatch === null || packMatch[1] === undefined) {
    throw new Error(
      "could not find the `var wasmpack = new Uint8Array([...]);` lookup table in the resolved meshopt_simplifier.js -- see the message above.",
    );
  }
  const rawEntries = packMatch[1]
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const wasmpackValues: number[] = [];
  for (const entry of rawEntries) {
    const parsed = Number(entry);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 255) {
      throw new Error(
        `wasmpack table entry ${JSON.stringify(entry)} is not a finite integer in [0, 255] -- refusing to silently coerce a malformed lookup-table entry to 0 in admission evidence.`,
      );
    }
    wasmpackValues.push(parsed);
  }
  if (wasmpackValues.length !== EXPECTED_WASMPACK_LENGTH) {
    throw new Error(
      `wasmpack table has ${String(wasmpackValues.length)} entries; expected exactly ${String(EXPECTED_WASMPACK_LENGTH)} -- the extraction regex may have captured the wrong region of the file.`,
    );
  }
  return { wasmString: wasmMatch[1], wasmpack: Uint8Array.from(wasmpackValues) };
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

interface PackageMeta {
  readonly version?: string;
  readonly license?: string;
}

function main(): void {
  const pathOverride = parseCliPathOverride(process.argv.slice(2));
  const usingOverride = pathOverride !== undefined;

  console.log("=== RSP-6C meshoptimizer canonical-install evidence procedure (CORR2) ===");
  if (usingOverride) {
    console.log(
      "NOTE: --path override in effect -- this run is validating this script's own extraction/decode/fail-closed logic against a NON-CANONICAL file. Its output is NOT canonical-install evidence.",
    );
  } else {
    console.log(
      "Resolving the REAL installed meshoptimizer/simplifier export from packages/geometry's own package boundary (no override) -- this is the canonical-install check.",
    );
  }

  let jsPath: string;
  if (usingOverride) {
    jsPath = pathOverride;
    if (!existsSync(jsPath)) {
      console.error(`FAILED: --path ${jsPath} does not exist.`);
      process.exitCode = 1;
      return;
    }
  } else {
    try {
      jsPath = resolveMeshoptSimplifierJsPath();
    } catch (error) {
      console.error(
        "FAILED: could not resolve meshoptimizer/simplifier from packages/geometry's package boundary. This is EXPECTED until a real `pnpm install` has been performed on the canonical Windows toolchain (see RSP-6C_MESHOPTIMIZER_ADMISSION.md §5). Do not fabricate a result for this failure.",
      );
      console.error(String(error));
      process.exitCode = 1;
      return;
    }
  }

  const source = readFileSync(jsPath, "utf8");
  const jsFileBytes = readFileSync(jsPath);
  const jsFileSha256 = sha256Hex(jsFileBytes);

  let decodedWasm: Uint8Array;
  try {
    const { wasmString, wasmpack } = extractWasmStringAndPackTable(source);
    decodedWasm = unpackEmbeddedWasm(wasmString, wasmpack);
  } catch (error) {
    console.error("FAILED: could not extract/decode the embedded WASM payload.");
    console.error(String(error));
    process.exitCode = 1;
    return;
  }
  const decodedWasmSha256 = sha256Hex(decodedWasm);
  const decodedWasmHeader = decodedWasm.slice(0, WASM_MAGIC_AND_VERSION.length);
  if (!bytesEqual(decodedWasmHeader, WASM_MAGIC_AND_VERSION)) {
    console.error(
      `FAILED: decoded WASM bytes do not begin with the WASM magic number + version (expected ${Buffer.from(WASM_MAGIC_AND_VERSION).toString("hex")}, got ${Buffer.from(decodedWasmHeader).toString("hex")}). Refusing to report this as valid decoded-WASM evidence.`,
    );
    process.exitCode = 1;
    return;
  }

  const packageJsonPath = path.join(path.dirname(jsPath), "package.json");
  if (!existsSync(packageJsonPath)) {
    console.error(`FAILED: could not find package.json at ${packageJsonPath} to verify installed version/license.`);
    process.exitCode = 1;
    return;
  }
  const packageMeta = JSON.parse(readFileSync(packageJsonPath, "utf8")) as PackageMeta;
  if (packageMeta.version !== EXPECTED_ADMITTED_VERSION || packageMeta.license !== EXPECTED_ADMITTED_LICENSE) {
    console.error(
      `FAILED: installed package is version ${JSON.stringify(packageMeta.version)} / license ${JSON.stringify(packageMeta.license)}; admitted evidence requires exactly version ${JSON.stringify(EXPECTED_ADMITTED_VERSION)} / license ${JSON.stringify(EXPECTED_ADMITTED_LICENSE)}. Re-review the admission before proceeding -- this is a hard failure, not a warning.`,
    );
    process.exitCode = 1;
    return;
  }

  console.log("");
  console.log(`resolved meshopt_simplifier.js path: ${jsPath}`);
  console.log(`containing JS file SHA-256: ${jsFileSha256}`);
  console.log(`containing JS file byte length: ${String(jsFileBytes.length)}`);
  console.log(`decoded WASM byte length: ${String(decodedWasm.length)}`);
  console.log(`decoded WASM SHA-256: ${decodedWasmSha256}`);
  console.log(`decoded WASM header check: PASS (${Buffer.from(WASM_MAGIC_AND_VERSION).toString("hex")})`);
  console.log(`installed package version: ${String(packageMeta.version)} (matches admitted version: PASS)`);
  console.log(`installed package license: ${String(packageMeta.license)} (matches admitted license: PASS)`);
  console.log("");
  console.log(
    "This script does NOT read pnpm-lock.yaml. Lockfile integrity for meshoptimizer is independently proven by pnpm-lock.yaml itself together with `pnpm verify:dependency-baseline` during the owner's Windows canonical-install admission step -- run that separately and record its result alongside the evidence above.",
  );
  console.log(
    "Record the above (containing-JS SHA-256, decoded-WASM byte length + SHA-256, installed version/license PASS) in RSP-6C_MESHOPTIMIZER_ADMISSION.md and promote third-party/dependency-baseline.json's meshoptimizer entries from \"flagged\" to \"accepted\" only once this has actually been run against the real canonical install and verify:dependency-baseline also passes.",
  );
  console.log("Do not commit the decoded WASM bytes themselves -- only the hashes/lengths above belong in the admission doc.");
}

main();
