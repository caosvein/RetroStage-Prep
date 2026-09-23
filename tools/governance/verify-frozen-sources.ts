import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * RSP-1A/RSP-1F/RSP-1F-CORR1/RSP-1F-CORR4 headless governance verifier.
 *
 * Two independent checks, both over the 20 canonical Sources 00-19:
 *
 * 1. Predecessor V8 integrity ({@link EXPECTED_V8_DIGEST}): recomputes the
 *    frozen `RSP-SOURCES-V8-FREEZE1` aggregate digest over
 *    `governance/frozen/rsp-0-v8-freeze1/` and compares it against the
 *    digest recorded in that folder's own `SOURCE-SET-IDENTITY.md`. This
 *    check never weakens or goes away: V8 is immutable predecessor
 *    evidence for as long as this repository exists.
 * 2. Final frozen V9 payload ({@link EXPECTED_V9_CANONICAL_DIGEST}):
 *    recomputes the aggregate digest over the *final frozen* V9 directory,
 *    {@link frozenV9SourcesDir}, and ONLY that directory. This check
 *    proves byte-for-byte integrity of whatever occupies that directory —
 *    it does NOT, by itself, prove canonical effectivity. Canonical
 *    effectivity of `RSP-SOURCES-V9-FREEZE1` requires the full verified
 *    promotion gate (see the "Promotion Rule" in that revision's own
 *    `SOURCE-SET-IDENTITY.md` — before mechanical promotion executes this
 *    lives at
 *    `governance/candidates/source-set-v9-freeze1-promotion-prep/SOURCE-SET-IDENTITY.md`;
 *    once {@link frozenV9SourcesDir} exists, the authoritative copy is
 *    `governance/frozen/rsp-1-v9-freeze1/SOURCE-SET-IDENTITY.md`
 *    instead — corrected by RSP-1F-CORR5, which made this reference
 *    future-proof rather than naming only the local, pre-promotion
 *    candidate path), not merely a passing digest match here (clarified by
 *    RSP-1F-CORR4, which also renamed this check's own labels from
 *    "current canonical V9" to "final frozen V9 payload" for the same
 *    reason).
 * 3. Accepted, mechanically-archived V10 payload
 *    ({@link EXPECTED_V10_CANONICAL_DIGEST}): recomputes the aggregate
 *    digest over the *final frozen* V10 directory,
 *    {@link frozenV10SourcesDir}, and ONLY that directory -- mirroring
 *    check 2 one generation later. This proves byte-for-byte integrity of
 *    whatever occupies that directory; it does NOT, by itself, prove
 *    canonical effectivity. \`RSP-SOURCES-V10-FREEZE1\` becomes canonical
 *    authority (superseding \`RSP-SOURCES-V9-FREEZE1\`) only once its own
 *    full verified promotion gate completes (owner-authorized commit,
 *    post-commit \`pnpm validate\` PASS, verified push) -- see that
 *    revision's own \`SOURCE-SET-IDENTITY.md\`. Added by the V10 promotion
 *    filesystem-preparation task.
 *
 * Algorithm (per SOURCE-SET-IDENTITY.md, identical for all three checks):
 *   SHA-256 over UTF-8 lines "<filename>\t<SHA-256(file)>", sorted by
 *   filename, joined with LF, no trailing newline, then SHA-256 of that text.
 *
 * Strict-canonical rule (added by RSP-1F-CORR1, replacing RSP-1F's
 * transitional behavior): production `verify:frozen` (this file's `main()`)
 * checks {@link frozenV9SourcesDir} ONLY. It never falls back to
 * `governance/candidates/**` — if the final frozen V9 directory does not
 * exist yet, the V9 check FAILS clearly and explicitly, it does not
 * silently substitute the promotion-prep candidate. `governance/candidates/
 * source-set-v9-freeze1-promotion-prep/` ({@link promotionPrepV9SourcesDir})
 * remains available as an explicit, opt-in argument to
 * {@link computeVerification} for unit tests and manual promotion-prep
 * inspection scripts — never as an implicit production substitute.
 *
 * The same strict-canonical rule applies to the V10 check added by the V10
 * promotion filesystem-preparation task: production `verify:frozen` checks
 * {@link frozenV10SourcesDir} ONLY, with no implicit fallback to
 * `governance/candidates/source-set-v10-freeze1-promotion-prep/`
 * ({@link promotionPrepV10SourcesDir}, exposed only for tests/manual
 * inspection). If the final frozen V10 directory does not exist yet, that
 * check FAILs clearly and explicitly.
 *
 * This tool is governance/bootstrap tooling only. It performs read-only
 * inspection and never writes to governance/frozen/** or
 * governance/candidates/** under any code path.
 */

export const EXPECTED_V8_DIGEST =
  "860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9";

/** @deprecated Use {@link EXPECTED_V8_DIGEST}. Kept for import compatibility. */
export const EXPECTED_AGGREGATE_DIGEST = EXPECTED_V8_DIGEST;

export const EXPECTED_V9_CANONICAL_DIGEST =
  "30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63";

export const EXPECTED_V10_CANONICAL_DIGEST =
  "e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036";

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

function repoRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // tools/governance/ -> repo root is two levels up
  return join(here, "..", "..");
}

/**
 * Repository-relative location of the frozen, immutable V8 canonical
 * source directory (RSP-0 predecessor evidence). Never changes once
 * created; this directory is protected by AGENTS.md §4 and `.gitattributes`.
 */
export function defaultFrozenSourcesDir(): string {
  return join(repoRoot(), "governance", "frozen", "rsp-0-v8-freeze1");
}

/**
 * Repository-relative location of the final, frozen V9 canonical source
 * directory (RSP-1's closing revision, `RSP-SOURCES-V9-FREEZE1`), once its
 * mechanical archival copy has executed. This is the ONLY directory
 * production `verify:frozen` checks for the "final frozen V9 payload" —
 * see the strict-canonical rule in this file's header comment.
 */
export function frozenV9SourcesDir(): string {
  return join(repoRoot(), "governance", "frozen", "rsp-1-v9-freeze1");
}

/**
 * Repository-relative location of the accepted, promotion-prepared V9
 * canonical source directory, before mechanical archival into
 * {@link frozenV9SourcesDir}. Exposed only for explicit use by unit tests
 * and manual promotion-prep inspection scripts — production `verify:frozen`
 * (this file's `main()`) never reads from this path implicitly or as a
 * fallback.
 */
export function promotionPrepV9SourcesDir(): string {
  return join(
    repoRoot(),
    "governance",
    "candidates",
    "source-set-v9-freeze1-promotion-prep",
  );
}

/**
 * Repository-relative location of the final, frozen V10 canonical source
 * directory (the RSP-6/RSP-7 alignment basis's finalized identity,
 * `RSP-SOURCES-V10-FREEZE1`), once its mechanical archival copy has
 * executed. This is the ONLY directory production `verify:frozen` checks
 * for the "accepted, mechanically-archived V10 payload" — see the
 * strict-canonical rule in this file's header comment. Mirrors
 * {@link frozenV9SourcesDir} one generation later. Added by the V10
 * promotion filesystem-preparation task.
 */
export function frozenV10SourcesDir(): string {
  return join(repoRoot(), "governance", "frozen", "rsp-6-v10-freeze1");
}

/**
 * Repository-relative location of the accepted, promotion-prepared V10
 * canonical source directory, before mechanical archival into
 * {@link frozenV10SourcesDir}. Exposed only for explicit use by unit tests
 * and manual promotion-prep inspection scripts — production `verify:frozen`
 * (this file's `main()`) never reads from this path implicitly or as a
 * fallback. Added by the V10 promotion filesystem-preparation task.
 */
export function promotionPrepV10SourcesDir(): string {
  return join(
    repoRoot(),
    "governance",
    "candidates",
    "source-set-v10-freeze1-promotion-prep",
  );
}

/**
 * Enumerates canonical Sources 00-19 directly under `sourceDir` (never
 * recursing into `historical/` or any other subdirectory), hashes each
 * file's raw bytes, and recomputes the aggregate digest.
 *
 * Throws if `sourceDir` does not exist, or if the canonical source count
 * found in it is not exactly {@link CANONICAL_SOURCE_COUNT}. Callers that
 * need a clean pass/fail report rather than an exception (such as `main()`
 * below) should catch and handle this explicitly.
 */
export function computeVerification(
  sourceDir: string,
  expectedDigest: string = EXPECTED_V8_DIGEST,
): VerificationResult {
  if (!existsSync(sourceDir)) {
    throw new Error(`Canonical source directory does not exist: ${sourceDir}`);
  }

  const entries = readdirSync(sourceDir, { withFileTypes: true });
  const filenames = entries
    .filter((entry) => entry.isFile() && CANONICAL_FILENAME_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (filenames.length !== CANONICAL_SOURCE_COUNT) {
    throw new Error(
      `Expected exactly ${CANONICAL_SOURCE_COUNT} canonical sources in ${sourceDir}, found ${filenames.length}: ${filenames.join(", ")}`,
    );
  }

  const files: FileDigest[] = filenames.map((filename) => {
    const bytes = readFileSync(join(sourceDir, filename));
    return { filename, sha256Hex: sha256Hex(bytes) };
  });

  const manifest = files.map((f) => `${f.filename}\t${f.sha256Hex}`).join("\n");
  const aggregateDigest = sha256Hex(Buffer.from(manifest, "utf8"));

  return {
    frozenDir: sourceDir,
    files,
    manifest,
    aggregateDigest,
    expectedDigest,
    matches: aggregateDigest === expectedDigest,
  };
}

function printReport(label: string, result: VerificationResult): void {
  console.log(`--- ${label} ---`);
  for (const f of result.files) {
    console.log(`${f.filename}\t${f.sha256Hex}`);
  }
  console.log(`source dir:       ${result.frozenDir}`);
  console.log(`canonical count:  ${result.files.length}`);
  console.log(`aggregate digest: ${result.aggregateDigest}`);
  console.log(`expected digest:  ${result.expectedDigest}`);
  console.log(result.matches ? `PASS: ${label} digest matches.` : `FAIL: ${label} digest does NOT match.`);
}

function main(): void {
  let overallPass = true;

  try {
    const v8Result = computeVerification(defaultFrozenSourcesDir(), EXPECTED_V8_DIGEST);
    printReport("predecessor V8 (RSP-SOURCES-V8-FREEZE1, immutable)", v8Result);
    if (!v8Result.matches) overallPass = false;
  } catch (error) {
    console.error("verify-frozen-sources: predecessor V8 check FAIL");
    console.error(error instanceof Error ? error.message : String(error));
    overallPass = false;
  }

  // Strict-canonical rule (RSP-1F-CORR1): check the final frozen V9
  // directory ONLY. No implicit fallback to governance/candidates/** — if
  // the frozen directory does not exist yet, this is a clear, explicit
  // FAIL, not a silent substitution.
  const v9Dir = frozenV9SourcesDir();
  if (!existsSync(v9Dir)) {
    console.log(`--- final frozen V9 payload (RSP-SOURCES-V9-FREEZE1) ---`);
    console.log(`source dir:       ${v9Dir}`);
    console.log(
      "FAIL: final frozen V9 payload (RSP-SOURCES-V9-FREEZE1) directory does not exist. " +
        "Mechanical promotion has not executed yet. This check does NOT fall back to " +
        "governance/candidates/** — see governance/candidates/source-set-v9-freeze1-promotion-prep/ " +
        "for the accepted, promotion-prepared content pending explicit Git authorization.",
    );
    overallPass = false;
  } else {
    try {
      const v9Result = computeVerification(v9Dir, EXPECTED_V9_CANONICAL_DIGEST);
      printReport("final frozen V9 payload (RSP-SOURCES-V9-FREEZE1)", v9Result);
      if (!v9Result.matches) overallPass = false;
    } catch (error) {
      console.error("verify-frozen-sources: final frozen V9 payload check FAIL");
      console.error(error instanceof Error ? error.message : String(error));
      overallPass = false;
    }
  }

  // Same strict-canonical rule, one generation later (V10 promotion
  // filesystem-preparation task): check frozenV10SourcesDir() ONLY, no
  // implicit fallback to governance/candidates/**.
  const v10Dir = frozenV10SourcesDir();
  if (!existsSync(v10Dir)) {
    console.log(`--- accepted, mechanically-archived V10 payload (RSP-SOURCES-V10-FREEZE1) ---`);
    console.log(`source dir:       ${v10Dir}`);
    console.log(
      "FAIL: accepted V10 payload (RSP-SOURCES-V10-FREEZE1) directory does not exist. " +
        "Mechanical archival has not executed yet. This check does NOT fall back to " +
        "governance/candidates/** -- see governance/candidates/source-set-v10-freeze1-promotion-prep/ " +
        "for the accepted, promotion-prepared content pending explicit Git authorization.",
    );
    overallPass = false;
  } else {
    try {
      const v10Result = computeVerification(v10Dir, EXPECTED_V10_CANONICAL_DIGEST);
      printReport("accepted, mechanically-archived V10 payload (RSP-SOURCES-V10-FREEZE1)", v10Result);
      if (!v10Result.matches) overallPass = false;
    } catch (error) {
      console.error("verify-frozen-sources: V10 payload check FAIL");
      console.error(error instanceof Error ? error.message : String(error));
      overallPass = false;
    }
  }

  if (!overallPass) {
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main();
}
