import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  checkLockfileDigest,
  classifyLockfilePlatformPackages,
  compareManifestToBaseline,
  computeLockfileDigest,
  CURRENT_VALIDATION_PLATFORM,
  findLockfilePlatformPackages,
  findNativeComponentDrift,
  findPackageHeaders,
  findUncoveredNativeBinaryPackages,
  findUncoveredPlatformPackages,
  normalizeLockfileText,
  pnpmStoreDirNameFor,
  validateBaselineStructure,
} from "./verify-dependency-baseline.ts";
import type {
  BaselineDependencyEntry,
  BaselineNativeComponentEntry,
  DependencyBaseline,
} from "./verify-dependency-baseline.ts";

// ---------------------------------------------------------------------------
// compareManifestToBaseline
// ---------------------------------------------------------------------------

function dep(
  overrides: Partial<BaselineDependencyEntry> & Pick<BaselineDependencyEntry, "name" | "version">,
): BaselineDependencyEntry {
  return {
    dependencyClass: "devDependency",
    license: "MIT",
    role: "test fixture",
    upstream: "https://example.invalid/upstream",
    ...overrides,
  };
}

void test("compareManifestToBaseline: matching manifest and baseline produce no findings", () => {
  const actual = [{ name: "typescript", version: "6.0.3", dependencyClass: "devDependency" as const }];
  const baseline = [dep({ name: "typescript", version: "6.0.3" })];
  assert.deepEqual(compareManifestToBaseline("package.json", actual, baseline), []);
});

void test("compareManifestToBaseline: a dependency present in the manifest but not the baseline is UNRECORDED_DEPENDENCY", () => {
  const actual = [{ name: "left-pad", version: "1.0.0", dependencyClass: "dependency" as const }];
  const findings = compareManifestToBaseline("package.json", actual, []);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.code, "UNRECORDED_DEPENDENCY");
});

void test("compareManifestToBaseline: a baseline entry with no matching manifest dependency is STALE_BASELINE_ENTRY", () => {
  const baseline = [dep({ name: "removed-package", version: "1.0.0" })];
  const findings = compareManifestToBaseline("package.json", [], baseline);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.code, "STALE_BASELINE_ENTRY");
});

void test("compareManifestToBaseline: a version mismatch is reported as VERSION_MISMATCH", () => {
  const actual = [{ name: "vite", version: "8.4.0", dependencyClass: "devDependency" as const }];
  const baseline = [dep({ name: "vite", version: "8.3.0" })];
  const findings = compareManifestToBaseline("apps/desktop/package.json", actual, baseline);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.code, "VERSION_MISMATCH");
});

void test("compareManifestToBaseline: a dependency/devDependency class mismatch is reported as CLASS_MISMATCH", () => {
  const actual = [{ name: "react", version: "19.3.0", dependencyClass: "devDependency" as const }];
  const baseline = [dep({ name: "react", version: "19.3.0", dependencyClass: "dependency" })];
  const findings = compareManifestToBaseline("apps/desktop/package.json", actual, baseline);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.code, "CLASS_MISMATCH");
});

void test("compareManifestToBaseline: two baseline entries for the same name are DUPLICATE_ENTRY", () => {
  const actual = [{ name: "eslint", version: "10.10.0", dependencyClass: "devDependency" as const }];
  const baseline = [
    dep({ name: "eslint", version: "10.10.0" }),
    dep({ name: "eslint", version: "10.10.0" }),
  ];
  const findings = compareManifestToBaseline("package.json", actual, baseline);
  assert.ok(findings.some((f) => f.code === "DUPLICATE_ENTRY"));
});

void test("compareManifestToBaseline: a baseline entry missing required metadata is MISSING_METADATA", () => {
  const actual = [{ name: "eslint", version: "10.10.0", dependencyClass: "devDependency" as const }];
  const baseline = [dep({ name: "eslint", version: "10.10.0", license: "", role: "" })];
  const findings = compareManifestToBaseline("package.json", actual, baseline);
  const metadataFinding = findings.find((f) => f.code === "MISSING_METADATA");
  assert.ok(metadataFinding);
  assert.match(metadataFinding.message, /license/);
  assert.match(metadataFinding.message, /role/);
});

// ---------------------------------------------------------------------------
// Lockfile-text parsing: findPackageHeaders / findLockfilePlatformPackages
// ---------------------------------------------------------------------------

const FIXTURE_LOCKFILE = [
  "---",
  "lockfileVersion: '9.0'",
  "",
  "importers:",
  "  .: {}",
  "",
  "packages:",
  "",
  "  '@rolldown/binding-win32-x64-msvc@1.2.8':",
  "    resolution: {integrity: sha512-fixture==}",
  "    cpu: [x64]",
  "    os: [win32]",
  "",
  "  lightningcss-win32-x64-msvc@1.33.0:",
  "    resolution: {integrity: sha512-fixture==}",
  "    cpu: [x64]",
  "    os: [win32]",
  "",
  "  electron@44.3.0:",
  "    resolution: {integrity: sha512-fixture==}",
  "    engines: {node: '>= 22.12.0'}",
  "",
  "  '@electron-internal/extract-zip@1.0.5':",
  "    resolution: {integrity: sha512-fixture==}",
  "",
  "  typescript@6.0.3:",
  "    resolution: {integrity: sha512-fixture==}",
  "",
  "snapshots:",
  "",
  "  '@rolldown/binding-win32-x64-msvc@1.2.8':",
  "    cpu: [x64]",
  "",
].join("\n");

void test("findPackageHeaders: collects every package identity from the packages: section only", () => {
  const headers = findPackageHeaders(FIXTURE_LOCKFILE);
  assert.ok(headers.has("@rolldown/binding-win32-x64-msvc@1.2.8"));
  assert.ok(headers.has("lightningcss-win32-x64-msvc@1.33.0"));
  assert.ok(headers.has("electron@44.3.0"));
  assert.ok(headers.has("@electron-internal/extract-zip@1.0.5"));
  assert.ok(headers.has("typescript@6.0.3"));
  assert.equal(headers.size, 5);
});

void test("findLockfilePlatformPackages: returns only win32-x64-tagged packages from the packages: section", () => {
  const platformPackages = findLockfilePlatformPackages(FIXTURE_LOCKFILE);
  assert.deepEqual(
    [...platformPackages].sort(),
    ["@rolldown/binding-win32-x64-msvc@1.2.8", "lightningcss-win32-x64-msvc@1.33.0"],
  );
  // electron@44.3.0 and @electron-internal/extract-zip@1.0.5 are not cpu:-tagged
  // (extract-zip bundles every platform inside one package instead) -- this
  // function deliberately does not claim to catch that pattern; the
  // filesystem scan (findUncoveredNativeBinaryPackages) covers it instead.
  assert.ok(!platformPackages.includes("electron@44.3.0"));
  assert.ok(!platformPackages.includes("@electron-internal/extract-zip@1.0.5"));
});

void test("findLockfilePlatformPackages: ignores a cpu: marker appearing after the snapshots: boundary", () => {
  const lockfileWithOnlySnapshotCpu = [
    "packages:",
    "",
    "  typescript@6.0.3:",
    "    resolution: {integrity: sha512-fixture==}",
    "",
    "snapshots:",
    "",
    "  typescript@6.0.3:",
    "    cpu: [x64]",
    "",
  ].join("\n");
  assert.deepEqual(findLockfilePlatformPackages(lockfileWithOnlySnapshotCpu), []);
});

void test("findLockfilePlatformPackages: excludes other-OS/other-CPU optionalDependencies variants of the same package", () => {
  // pnpm resolves and lists EVERY platform variant of a "thin package +
  // per-platform optionalDependencies" native module in the lockfile (this
  // is what actually happens for rolldown/lightningcss in this repo's real
  // pnpm-lock.yaml -- ~25 non-win32-x64 variants are present there). Only
  // the win32-x64 variant is ever installed on the CURRENT_VALIDATION_PLATFORM
  // (win32-x64 -- validator enforcement scope only, not a canonical
  // Windows-only product claim; see RSP-2B-CORR1), so only it should be
  // reported as an admission-enforcement candidate.
  const lockfileWithMultiplePlatforms = [
    "packages:",
    "",
    "  '@rolldown/binding-win32-x64-msvc@1.2.8':",
    "    resolution: {integrity: sha512-fixture==}",
    "    cpu: [x64]",
    "    os: [win32]",
    "",
    "  '@rolldown/binding-darwin-arm64@1.2.8':",
    "    resolution: {integrity: sha512-fixture==}",
    "    cpu: [arm64]",
    "    os: [darwin]",
    "",
    "  '@rolldown/binding-linux-x64-musl@1.2.8':",
    "    resolution: {integrity: sha512-fixture==}",
    "    cpu: [x64]",
    "    os: [linux]",
    "",
    "  '@rolldown/binding-win32-arm64-msvc@1.2.8':",
    "    resolution: {integrity: sha512-fixture==}",
    "    cpu: [arm64]",
    "    os: [win32]",
    "",
    "snapshots:",
    "",
  ].join("\n");
  assert.deepEqual(findLockfilePlatformPackages(lockfileWithMultiplePlatforms), [
    "@rolldown/binding-win32-x64-msvc@1.2.8",
  ]);
});

void test("findLockfilePlatformPackages: treats a package tagged with only cpu: or only os: as platform-specific and checks the tag present", () => {
  const lockfileWithPartialTags = [
    "packages:",
    "",
    "  cpu-only-x64@1.0.0:",
    "    resolution: {integrity: sha512-fixture==}",
    "    cpu: [x64]",
    "",
    "  cpu-only-arm64@1.0.0:",
    "    resolution: {integrity: sha512-fixture==}",
    "    cpu: [arm64]",
    "",
    "  os-only-win32@1.0.0:",
    "    resolution: {integrity: sha512-fixture==}",
    "    os: [win32]",
    "",
    "  os-only-darwin@1.0.0:",
    "    resolution: {integrity: sha512-fixture==}",
    "    os: [darwin]",
    "",
    "snapshots:",
    "",
  ].join("\n");
  assert.deepEqual(
    [...findLockfilePlatformPackages(lockfileWithPartialTags)].sort(),
    ["cpu-only-x64@1.0.0", "os-only-win32@1.0.0"],
  );
});

// ---------------------------------------------------------------------------
// RSP-2B-CORR1: classifyLockfilePlatformPackages -- current-platform vs.
// other-platform native variant classification. See the doc comment above
// CURRENT_VALIDATION_PLATFORM in verify-dependency-baseline.ts: this scope
// is validator enforcement only, never a canonical Windows-only product
// claim, since RetroStage Prep's final platform support is not frozen.
// ---------------------------------------------------------------------------

const CORR1_MULTI_PLATFORM_LOCKFILE = [
  "packages:",
  "",
  "  '@rolldown/binding-win32-x64-msvc@1.2.8':",
  "    resolution: {integrity: sha512-fixture==}",
  "    cpu: [x64]",
  "    os: [win32]",
  "",
  "  '@rolldown/binding-darwin-arm64@1.2.8':",
  "    resolution: {integrity: sha512-fixture==}",
  "    cpu: [arm64]",
  "    os: [darwin]",
  "",
  "  '@rolldown/binding-linux-x64-musl@1.2.8':",
  "    resolution: {integrity: sha512-fixture==}",
  "    cpu: [x64]",
  "    os: [linux]",
  "",
  "snapshots:",
  "",
].join("\n");

void test("classifyLockfilePlatformPackages: win32-x64 variants land in currentPlatform (CORR1 requirement 1)", () => {
  const classified = classifyLockfilePlatformPackages(CORR1_MULTI_PLATFORM_LOCKFILE);
  assert.deepEqual(classified.currentPlatform, ["@rolldown/binding-win32-x64-msvc@1.2.8"]);
  assert.equal(CURRENT_VALIDATION_PLATFORM.cpu, "x64");
  assert.equal(CURRENT_VALIDATION_PLATFORM.os, "win32");
});

void test("classifyLockfilePlatformPackages: other-platform variants land in otherPlatform, not currentPlatform (CORR1 requirement 3: observable, not erased)", () => {
  const classified = classifyLockfilePlatformPackages(CORR1_MULTI_PLATFORM_LOCKFILE);
  assert.deepEqual(
    [...classified.otherPlatform].sort(),
    ["@rolldown/binding-darwin-arm64@1.2.8", "@rolldown/binding-linux-x64-musl@1.2.8"],
  );
  // Every cpu:/os:-tagged package from the fixture is accounted for in
  // exactly one bucket -- none silently disappear from the model.
  assert.equal(classified.currentPlatform.length + classified.otherPlatform.length, 3);
});

void test("an other-platform variant is never treated as an admission blocker solely for appearing in the lockfile (CORR1 requirement 2)", () => {
  const classified = classifyLockfilePlatformPackages(CORR1_MULTI_PLATFORM_LOCKFILE);
  // Empty baseline -- nothing is recorded as admitted. If other-platform
  // variants were (incorrectly) fed into the admission-enforcement check,
  // this would report them as UNREVIEWED_NATIVE_COMPONENT. They must not
  // be, because they are never physically installed on this validation
  // platform -- only the true enforcement set (currentPlatform) is checked.
  const uncovered = findUncoveredPlatformPackages(classified.currentPlatform, []);
  assert.deepEqual(uncovered, ["@rolldown/binding-win32-x64-msvc@1.2.8"]);
  assert.ok(!uncovered.includes("@rolldown/binding-darwin-arm64@1.2.8"));
  assert.ok(!uncovered.includes("@rolldown/binding-linux-x64-musl@1.2.8"));
});

// ---------------------------------------------------------------------------
// RSP-2B-CORR1 requirement 4: no code or documentation in the RSP-2B
// material asserts that RetroStage Prep is canonically Windows-only. This
// is a live audit (re-run on every `pnpm run test`), not a one-time manual
// check, so a future regression is caught automatically.
//
// A plain substring/pattern ban is too blunt here: the validator's own
// required disclaimer ("...is explicitly not a claim that RetroStage Prep
// is a canonically Windows-only product...") necessarily contains the
// phrase it is disclaiming. So this checks for an *unnegated* occurrence:
// a match is only a real finding if no negation word (not/never/n't/no
// longer/...) appears within a nearby character window on either side.
// Doc/source *test* material (this file) is intentionally excluded from
// the scan -- a test file legitimately names the exact banned phrases as
// fixture/pattern data to test this very check, which is not a product
// assertion.
// ---------------------------------------------------------------------------

const WINDOWS_ONLY_CORE_PATTERNS: RegExp[] = [
  /windows[-\s]?only/gi,
  /windows[-\s]?exclusive(ly)?/gi,
  /exclusively\s+(a\s+|for\s+)?windows/gi,
  /canonically\s+windows/gi,
  /sole(ly)?\s+target(ed)?\s+platform/gi,
];

const NEGATION_PATTERN = /\b(not|never|isn'?t|doesn'?t|does\s+not|no|nor)\b/i;
const NEGATION_WINDOW_CHARS = 100;

function findUnnegatedWindowsOnlyAssertion(text: string): string | undefined {
  for (const pattern of WINDOWS_ONLY_CORE_PATTERNS) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const windowStart = Math.max(0, match.index - NEGATION_WINDOW_CHARS);
      const windowEnd = Math.min(text.length, match.index + match[0].length + NEGATION_WINDOW_CHARS);
      const surrounding = text.slice(windowStart, windowEnd);
      if (!NEGATION_PATTERN.test(surrounding)) {
        const excerptStart = Math.max(0, match.index - 40);
        const excerptEnd = Math.min(text.length, match.index + match[0].length + 40);
        return text.slice(excerptStart, excerptEnd).replace(/\s+/g, " ").trim();
      }
    }
  }
  return undefined;
}

const RSP2B_DOC_MATERIAL_RELATIVE_PATHS = [
  "third-party/THIRD_PARTY_NOTICES.md",
  "third-party/NATIVE_WASM_INVENTORY.md",
  "third-party/dependency-baseline.json",
  "docs/dependency-admission/RSP-2B_DEPENDENCY_BASELINE_ADMISSION.md",
];

void test("RSP-2B documentation/inventory material contains no unnegated Windows-only product assertion", () => {
  const repoRootDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  for (const relativePath of RSP2B_DOC_MATERIAL_RELATIVE_PATHS) {
    const text = readFileSync(join(repoRootDir, relativePath), "utf8");
    const excerpt = findUnnegatedWindowsOnlyAssertion(text);
    assert.equal(
      excerpt,
      undefined,
      `${relativePath}: possible unnegated Windows-only assertion near "${String(excerpt)}"`,
    );
  }
});

void test("the validator's own source contains no unnegated Windows-only product assertion (its disclaiming mentions of win32-x64 scope are expected)", () => {
  const repoRootDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const validatorSource = readFileSync(
    join(repoRootDir, "tools/governance/verify-dependency-baseline.ts"),
    "utf8",
  );
  const excerpt = findUnnegatedWindowsOnlyAssertion(validatorSource);
  assert.equal(
    excerpt,
    undefined,
    `verify-dependency-baseline.ts: possible unnegated Windows-only assertion near "${String(excerpt)}"`,
  );
  assert.ok(
    /NOT\s+frozen/.test(validatorSource) && /win32-x64/i.test(validatorSource),
    "verify-dependency-baseline.ts should explicitly disclaim that win32-x64 scope is validator-enforcement-only, not a frozen/canonical Windows-only product claim",
  );
});

// ---------------------------------------------------------------------------
// findUncoveredPlatformPackages
// ---------------------------------------------------------------------------

function nativeComponent(
  overrides: Partial<BaselineNativeComponentEntry> &
    Pick<BaselineNativeComponentEntry, "packageName" | "version">,
): BaselineNativeComponentEntry {
  return {
    component: overrides.packageName,
    parentManifest: "apps/desktop/package.json",
    license: "MIT",
    type: "native Node binding",
    reviewStatus: "accepted",
    shippingDisposition: "build/dev-time only",
    evidenceRef: "test fixture",
    ...overrides,
  };
}

void test("findUncoveredPlatformPackages: a recorded native component is not reported", () => {
  const components = [nativeComponent({ packageName: "lightningcss-win32-x64-msvc", version: "1.33.0" })];
  const uncovered = findUncoveredPlatformPackages(["lightningcss-win32-x64-msvc@1.33.0"], components);
  assert.deepEqual(uncovered, []);
});

void test("findUncoveredPlatformPackages: an unrecorded platform-specific package is reported", () => {
  const uncovered = findUncoveredPlatformPackages(["some-new-native-thing-win32-x64@1.0.0"], []);
  assert.deepEqual(uncovered, ["some-new-native-thing-win32-x64@1.0.0"]);
});

void test("findUncoveredPlatformPackages: pnpm's own self-distribution (@pnpm/exe.*) is never reported", () => {
  const uncovered = findUncoveredPlatformPackages(["@pnpm/exe.win32-x64@12.3.4"], []);
  assert.deepEqual(uncovered, []);
});

// ---------------------------------------------------------------------------
// findNativeComponentDrift
// ---------------------------------------------------------------------------

void test("findNativeComponentDrift: a native component still present in the lockfile produces no finding", () => {
  const components = [nativeComponent({ packageName: "electron", version: "44.3.0" })];
  const findings = findNativeComponentDrift(components, new Set(["electron@44.3.0"]));
  assert.deepEqual(findings, []);
});

void test("findNativeComponentDrift: a native component missing from the lockfile is NATIVE_COMPONENT_DRIFT", () => {
  const components = [nativeComponent({ packageName: "electron", version: "44.3.0" })];
  const findings = findNativeComponentDrift(components, new Set());
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.code, "NATIVE_COMPONENT_DRIFT");
});

// ---------------------------------------------------------------------------
// pnpmStoreDirNameFor
// ---------------------------------------------------------------------------

void test("pnpmStoreDirNameFor: encodes a scoped package name the way pnpm's virtual store does", () => {
  assert.equal(
    pnpmStoreDirNameFor("@electron-internal/extract-zip", "1.0.5"),
    "@electron-internal+extract-zip@1.0.5",
  );
});

void test("pnpmStoreDirNameFor: leaves an unscoped package name unchanged apart from the version suffix", () => {
  assert.equal(pnpmStoreDirNameFor("lightningcss-win32-x64-msvc", "1.33.0"), "lightningcss-win32-x64-msvc@1.33.0");
});

// ---------------------------------------------------------------------------
// findUncoveredNativeBinaryPackages (real, temporary filesystem fixture)
// ---------------------------------------------------------------------------

void test("findUncoveredNativeBinaryPackages: flags a *.node binary in a package absent from the native baseline", () => {
  const storeDir = mkdtempSync(join(tmpdir(), "rsp2b-pnpm-store-"));
  try {
    const uncoveredPkgDir = join(storeDir, "some-native-thing@1.0.0", "node_modules", "some-native-thing");
    mkdirSync(uncoveredPkgDir, { recursive: true });
    writeFileSync(join(uncoveredPkgDir, "binding.node"), "");

    const uncovered = findUncoveredNativeBinaryPackages(storeDir, []);
    assert.deepEqual(uncovered, ["some-native-thing@1.0.0"]);
  } finally {
    rmSync(storeDir, { recursive: true, force: true });
  }
});

void test("findUncoveredNativeBinaryPackages: does not flag a package already recorded as a native component", () => {
  const storeDir = mkdtempSync(join(tmpdir(), "rsp2b-pnpm-store-"));
  try {
    const coveredPkgDir = join(
      storeDir,
      "@electron-internal+extract-zip@1.0.5",
      "node_modules",
      "@electron-internal",
      "extract-zip",
    );
    mkdirSync(coveredPkgDir, { recursive: true });
    writeFileSync(join(coveredPkgDir, "index.win32-x64-msvc.node"), "");

    const components = [
      nativeComponent({ packageName: "@electron-internal/extract-zip", version: "1.0.5" }),
    ];
    const uncovered = findUncoveredNativeBinaryPackages(storeDir, components);
    assert.deepEqual(uncovered, []);
  } finally {
    rmSync(storeDir, { recursive: true, force: true });
  }
});

void test("findUncoveredNativeBinaryPackages: skips electron@* and @pnpm/exe.* store directories", () => {
  const storeDir = mkdtempSync(join(tmpdir(), "rsp2b-pnpm-store-"));
  try {
    const electronDir = join(storeDir, "electron@44.3.0", "node_modules", "electron");
    mkdirSync(electronDir, { recursive: true });
    writeFileSync(join(electronDir, "whatever.node"), "");

    const pnpmExeDir = join(storeDir, "@pnpm+exe.win32-x64@12.3.4", "node_modules");
    mkdirSync(pnpmExeDir, { recursive: true });
    writeFileSync(join(pnpmExeDir, "pnpm.node"), "");

    assert.deepEqual(findUncoveredNativeBinaryPackages(storeDir, []), []);
  } finally {
    rmSync(storeDir, { recursive: true, force: true });
  }
});

void test("findUncoveredNativeBinaryPackages: a non-existent store directory produces no findings (not a crash)", () => {
  assert.deepEqual(findUncoveredNativeBinaryPackages(join(tmpdir(), "rsp2b-does-not-exist"), []), []);
});

// ---------------------------------------------------------------------------
// normalizeLockfileText / computeLockfileDigest / checkLockfileDigest
// (RSP-2B-CORR2 Blocker 1: lockfile digest binding)
// ---------------------------------------------------------------------------

void test("computeLockfileDigest: identical normalized content produces the same digest deterministically", () => {
  const text = "packages:\n  foo@1.0.0: {}\n";
  const digest = computeLockfileDigest(text);
  assert.equal(digest, computeLockfileDigest(text));
  assert.match(digest, /^[0-9a-f]{64}$/);
});

void test("computeLockfileDigest: CRLF and LF line endings of the same logical content produce the same digest", () => {
  const lf = "packages:\n  foo@1.0.0: {}\n  bar@2.0.0: {}\n";
  const crlf = lf.replace(/\n/g, "\r\n");
  assert.notEqual(lf, crlf);
  assert.equal(computeLockfileDigest(lf), computeLockfileDigest(crlf));
});

void test("computeLockfileDigest: a one-character change to the resolved lockfile content changes the digest", () => {
  const original = "packages:\n  foo@1.0.0: {}\n";
  const changed = "packages:\n  foo@1.0.1: {}\n";
  assert.notEqual(computeLockfileDigest(original), computeLockfileDigest(changed));
});

void test("normalizeLockfileText: strips CRLF to LF and leaves LF-only content unchanged", () => {
  const lf = "a\nb\nc\n";
  assert.equal(normalizeLockfileText(lf), lf);
  assert.equal(normalizeLockfileText(lf.replace(/\n/g, "\r\n")), lf);
});

void test("checkLockfileDigest: identical normalized lockfile content matches the recorded digest (no findings)", () => {
  const text = "packages:\n  foo@1.0.0: {}\n";
  const recordedDigest = computeLockfileDigest(text);
  const baseline = { lockfile: { path: "pnpm-lock.yaml", sha256: recordedDigest } };
  assert.deepEqual(checkLockfileDigest(baseline, computeLockfileDigest(text)), []);
});

void test("checkLockfileDigest: CRLF vs LF of the same logical lockfile content never triggers a mismatch end-to-end", () => {
  const lf = "packages:\n  foo@1.0.0: {}\n";
  const crlf = lf.replace(/\n/g, "\r\n");
  const baseline = { lockfile: { path: "pnpm-lock.yaml", sha256: computeLockfileDigest(lf) } };
  assert.deepEqual(checkLockfileDigest(baseline, computeLockfileDigest(crlf)), []);
});

void test("checkLockfileDigest: a one-character change to the resolved lockfile content causes LOCKFILE_DIGEST_MISMATCH", () => {
  const original = "packages:\n  foo@1.0.0: {}\n";
  const changed = "packages:\n  foo@1.0.1: {}\n";
  const baseline = { lockfile: { path: "pnpm-lock.yaml", sha256: computeLockfileDigest(original) } };
  const findings = checkLockfileDigest(baseline, computeLockfileDigest(changed));
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.code, "LOCKFILE_DIGEST_MISMATCH");
});

void test("checkLockfileDigest: a digest mismatch is always an ERROR-severity finding", () => {
  const baseline = { lockfile: { path: "pnpm-lock.yaml", sha256: "a".repeat(64) } };
  const findings = checkLockfileDigest(baseline, "b".repeat(64));
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.severity, "error");
  assert.equal(findings[0]?.code, "LOCKFILE_DIGEST_MISMATCH");
});

// ---------------------------------------------------------------------------
// validateBaselineStructure
// (RSP-2B-CORR2 Blocker 2: baseline structural integrity)
// ---------------------------------------------------------------------------

function validBaseline(): DependencyBaseline {
  return {
    schemaVersion: 1,
    description: "test fixture",
    lockfile: { path: "pnpm-lock.yaml", sha256: "a".repeat(64) },
    manifests: [
      {
        manifest: "package.json",
        owner: "test fixture",
        dependencies: [dep({ name: "typescript", version: "6.0.3" })],
      },
    ],
    nativeComponents: [nativeComponent({ packageName: "electron", version: "44.3.0" })],
  };
}

void test("validateBaselineStructure: a well-formed baseline produces no findings", () => {
  assert.deepEqual(validateBaselineStructure(validBaseline()), []);
});

void test("validateBaselineStructure: an unsupported schemaVersion is UNSUPPORTED_SCHEMA_VERSION", () => {
  const baseline: DependencyBaseline = { ...validBaseline(), schemaVersion: 2 };
  const findings = validateBaselineStructure(baseline);
  assert.ok(findings.some((f) => f.code === "UNSUPPORTED_SCHEMA_VERSION" && f.severity === "error"));
});

void test("validateBaselineStructure: a missing lockfile field is MALFORMED_LOCKFILE_BASELINE_ENTRY", () => {
  const mutableBaseline = validBaseline() as unknown as Record<string, unknown>;
  delete mutableBaseline.lockfile;
  const findings = validateBaselineStructure(mutableBaseline as unknown as DependencyBaseline);
  assert.ok(findings.some((f) => f.code === "MALFORMED_LOCKFILE_BASELINE_ENTRY"));
});

void test("validateBaselineStructure: a blank lockfile.sha256 is MALFORMED_LOCKFILE_BASELINE_ENTRY", () => {
  const baseline = validBaseline();
  baseline.lockfile = { path: "pnpm-lock.yaml", sha256: "   " };
  const findings = validateBaselineStructure(baseline);
  assert.ok(findings.some((f) => f.code === "MALFORMED_LOCKFILE_BASELINE_ENTRY"));
});

void test("validateBaselineStructure: two manifest entries for the same manifest path is DUPLICATE_MANIFEST_RECORD", () => {
  const manifestEntry = {
    manifest: "package.json",
    owner: "test fixture",
    dependencies: [dep({ name: "typescript", version: "6.0.3" })],
  };
  const baseline: DependencyBaseline = {
    ...validBaseline(),
    manifests: [manifestEntry, { ...manifestEntry }],
  };
  const findings = validateBaselineStructure(baseline);
  assert.ok(findings.some((f) => f.code === "DUPLICATE_MANIFEST_RECORD"));
});

void test("validateBaselineStructure: two native components with the same \"component\" identifier is DUPLICATE_NATIVE_COMPONENT_ID", () => {
  const baseline: DependencyBaseline = {
    ...validBaseline(),
    nativeComponents: [
      nativeComponent({ packageName: "electron", version: "44.3.0", component: "electron-runtime" }),
      nativeComponent({ packageName: "electron-updater", version: "1.0.0", component: "electron-runtime" }),
    ],
  };
  const findings = validateBaselineStructure(baseline);
  assert.ok(findings.some((f) => f.code === "DUPLICATE_NATIVE_COMPONENT_ID"));
});

void test("validateBaselineStructure: two native components with the same packageName@version is DUPLICATE_NATIVE_PACKAGE_IDENTITY", () => {
  const baseline: DependencyBaseline = {
    ...validBaseline(),
    nativeComponents: [
      nativeComponent({ packageName: "electron", version: "44.3.0", component: "electron-runtime-a" }),
      nativeComponent({ packageName: "electron", version: "44.3.0", component: "electron-runtime-b" }),
    ],
  };
  const findings = validateBaselineStructure(baseline);
  assert.ok(findings.some((f) => f.code === "DUPLICATE_NATIVE_PACKAGE_IDENTITY"));
});

void test("validateBaselineStructure: two native components with the same packageName@version but distinct evidenceRef is NOT DUPLICATE_NATIVE_PACKAGE_IDENTITY (RSP-6F-D: a single package version may embed more than one distinct native/WASM binary)", () => {
  const baseline: DependencyBaseline = {
    ...validBaseline(),
    nativeComponents: [
      nativeComponent({
        packageName: "meshoptimizer",
        version: "1.2.0",
        component: "meshoptimizer-embedded-simplifier-wasm",
        evidenceRef: "docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md; third-party/NATIVE_WASM_INVENTORY.md#6",
      }),
      nativeComponent({
        packageName: "meshoptimizer",
        version: "1.2.0",
        component: "meshoptimizer-embedded-tangents-wasm",
        evidenceRef: "docs/dependency-admission/RSP-6F-D_MIKKTSPACE_ADMISSION_CHECKPOINT.md; third-party/NATIVE_WASM_INVENTORY.md#7",
      }),
    ],
  };
  const findings = validateBaselineStructure(baseline);
  assert.ok(!findings.some((f) => f.code === "DUPLICATE_NATIVE_PACKAGE_IDENTITY"));
  assert.ok(!findings.some((f) => f.code === "DUPLICATE_NATIVE_COMPONENT_ID"));
});

void test("validateBaselineStructure: a native component missing a required field is MALFORMED_NATIVE_COMPONENT", () => {
  const incompleteComponent = nativeComponent({
    packageName: "electron",
    version: "44.3.0",
  }) as unknown as Record<string, unknown>;
  delete incompleteComponent.evidenceRef;
  const baseline: DependencyBaseline = {
    ...validBaseline(),
    nativeComponents: [incompleteComponent as unknown as BaselineNativeComponentEntry],
  };
  const findings = validateBaselineStructure(baseline);
  assert.ok(findings.some((f) => f.code === "MALFORMED_NATIVE_COMPONENT"));
});

void test("validateBaselineStructure: a blank-string required native-component field is also MALFORMED_NATIVE_COMPONENT", () => {
  const baseline: DependencyBaseline = {
    ...validBaseline(),
    nativeComponents: [nativeComponent({ packageName: "electron", version: "44.3.0", license: "   " })],
  };
  const findings = validateBaselineStructure(baseline);
  assert.ok(findings.some((f) => f.code === "MALFORMED_NATIVE_COMPONENT"));
});
