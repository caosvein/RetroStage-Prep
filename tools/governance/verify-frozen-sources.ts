import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * RSP-1A headless governance/bootstrap verifier.
 *
 * Recomputes the frozen `RSP-SOURCES-V8-FREEZE1` aggregate digest over the
 * 20 canonical Sources 00-19 in `governance/frozen/rsp-0-v8-freeze1/` and
 * compares it against the digest recorded in
 * `governance/frozen/rsp-0-v8-freeze1/SOURCE-SET-IDENTITY.md`.
 *
 * Algorithm (per SOURCE-SET-IDENTITY.md):
 *   SHA-256 over UTF-8 lines "<filename>\t<SHA-256(file)>", sorted by
 *   filename, joined with LF, no trailing newline, then SHA-256 of that text.
 *
 * This tool is governance/bootstrap tooling only. It performs read-only
 * inspection and never writes to governance/frozen/** under any code path.
 */

export const EXPECTED_AGGREGATE_DIGEST =
  "860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9";

export const CANONICAL_SOURCE_COUNT = 20;

export const CANONICAL_FILENAME_PATTERN = /^\d{2}_RSP_.*\.md$/;

export interface FileDigest {
  filename: string;
  sha256Hex: string;
}

export interface VerificationResult {
  frozenDir: string;
  files: FileDigest[];
  manifest: string;
  aggregateDigest: string;
  expectedDigest: string;
  matches: boolean;
}

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Repository-relative default location of the frozen V8 canonical source
 * directory, resolved from this module's own file location so it is correct
 * regardless of the caller's current working directory.
 */
export function defaultFrozenSourcesDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // tools/governance/ -> repo root is two levels up
  return join(here, "..", "..", "governance", "frozen", "rsp-0-v8-freeze1");
}

/**
 * Enumerates canonical Sources 00-19 directly under `frozenDir` (never
 * recursing into `historical/` or any other subdirectory), hashes each
 * file's raw bytes, and recomputes the aggregate digest.
 *
 * Throws if the canonical source count is not exactly
 * {@link CANONICAL_SOURCE_COUNT}.
 */
export function computeVerification(
  frozenDir: string,
  expectedDigest: string = EXPECTED_AGGREGATE_DIGEST,
): VerificationResult {
  const entries = readdirSync(frozenDir, { withFileTypes: true });
  const filenames = entries
    .filter((entry) => entry.isFile() && CANONICAL_FILENAME_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (filenames.length !== CANONICAL_SOURCE_COUNT) {
    throw new Error(
      `Expected exactly ${CANONICAL_SOURCE_COUNT} canonical sources in ${frozenDir}, found ${filenames.length}: ${filenames.join(", ")}`,
    );
  }

  const files: FileDigest[] = filenames.map((filename) => {
    const bytes = readFileSync(join(frozenDir, filename));
    return { filename, sha256Hex: sha256Hex(bytes) };
  });

  const manifest = files.map((f) => `${f.filename}\t${f.sha256Hex}`).join("\n");
  const aggregateDigest = sha256Hex(Buffer.from(manifest, "utf8"));

  return {
    frozenDir,
    files,
    manifest,
    aggregateDigest,
    expectedDigest,
    matches: aggregateDigest === expectedDigest,
  };
}

function printReport(result: VerificationResult): void {
  for (const f of result.files) {
    console.log(`${f.filename}\t${f.sha256Hex}`);
  }
  console.log("---");
  console.log(`frozen dir:       ${result.frozenDir}`);
  console.log(`canonical count:  ${result.files.length}`);
  console.log(`aggregate digest: ${result.aggregateDigest}`);
  console.log(`expected digest:  ${result.expectedDigest}`);
  console.log(
    result.matches
      ? "PASS: recomputed digest matches the frozen RSP-SOURCES-V8-FREEZE1 aggregate digest."
      : "FAIL: recomputed digest does NOT match the frozen RSP-SOURCES-V8-FREEZE1 aggregate digest.",
  );
}

function main(): void {
  const frozenDir = defaultFrozenSourcesDir();
  let result: VerificationResult;
  try {
    result = computeVerification(frozenDir);
  } catch (error) {
    console.error("verify-frozen-sources: FAIL");
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }
  printReport(result);
  if (!result.matches) {
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main();
}
