import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * RSP-2B dependency/native baseline verifier.
 *
 * Cross-checks `third-party/dependency-baseline.json` (the small,
 * hand-maintained record of direct dependencies and admitted native/WASM
 * components) against the actual, current repository truth:
 *
 *   1. Each governed manifest's real `dependencies`/`devDependencies`
 *      (package.json, apps/desktop/package.json,
 *      packages/contracts/package.json) vs. the baseline's recorded
 *      entries for that manifest -- catches an added, removed, or
 *      version-changed direct dependency, plus malformed/duplicate/
 *      incomplete baseline entries.
 *   2. Each recorded native/WASM component vs. `pnpm-lock.yaml` -- catches
 *      a recorded component silently disappearing or changing version.
 *   3. The resolved dependency tree vs. the recorded native/WASM baseline,
 *      two ways:
 *        a. `pnpm-lock.yaml`'s own `cpu:`/`os:` platform markers (the
 *           pattern used by "thin package + per-platform
 *           optionalDependencies" native modules, e.g. rolldown,
 *           lightningcss) -- flags any package tagged for CURRENT_VALIDATION_PLATFORM
 *           (win32-x64; see that constant's doc comment and
 *           classifyLockfilePlatformPackages below) that is not recorded as
 *           an admitted native/WASM component. This is validator
 *           enforcement scope, not a canonical product claim -- RetroStage
 *           Prep's final Windows-only vs. cross-platform support is NOT
 *           frozen (source 05 OD-004). Other-OS/other-CPU variants of the
 *           same optionalDependencies fan-out (darwin, linux, android,
 *           etc.) are expected pnpm lockfile portability metadata, not
 *           physically installed on the current validation machine, and
 *           are reported separately as observational, non-blocking
 *           findings (see OTHER_PLATFORM_NATIVE_VARIANT_OBSERVED) rather
 *           than silently erased.
 *        b. A bounded filesystem scan of `node_modules/.pnpm/*` for
 *           `*.node`/`*.wasm` files -- also catches "fat" packages that
 *           bundle every platform's binary inside one npm package with
 *           their own runtime dispatch (e.g.
 *           `@electron-internal/extract-zip`), which never show up as
 *           `cpu:`/`os:`-tagged lockfile entries.
 *
 * Known, documented limitation: check 3 is a heuristic, not a proof. A
 * native/WASM component that is neither `cpu:`/`os:`-tagged in the
 * lockfile nor ships a `*.node`/`*.wasm` file under its own
 * `node_modules/.pnpm/<pkg>/node_modules/` subtree (for example, one that
 * shells out to a separately-installed system binary) would not be
 * detected here. Per RSP-2B, a periodic manual review of the resolved
 * tree remains the authoritative check; this validator exists to catch
 * routine drift between reviews, not to replace review.
 *
 *   4. (RSP-2B-CORR2) The FULL resolved `pnpm-lock.yaml` content vs. a
 *      recorded SHA-256 digest in the baseline (`baseline.lockfile.sha256`)
 *      -- see computeLockfileDigest/checkLockfileDigest below. Checks 1-3
 *      above only ever look at direct manifest dependencies and specific
 *      native/WASM identities; none of them would catch a *non-native*
 *      transitive dependency changing version, being added, or being
 *      removed while every governed manifest's direct dependencies stay
 *      byte-identical. Binding the baseline to a digest of the lockfile's
 *      complete content closes that gap: any resolved-tree change at all
 *      changes the digest and fails validation with
 *      `LOCKFILE_DIGEST_MISMATCH`, forcing an explicit, authorized
 *      baseline update rather than letting drift pass silently.
 *   5. (RSP-2B-CORR2) The baseline JSON's own internal structural
 *      integrity (validateBaselineStructure below) -- an unsupported
 *      schemaVersion, a duplicate manifest record, a duplicate native
 *      component identifier/packageName@version, missing required
 *      native-component metadata, or a malformed `lockfile` field all
 *      fail validation rather than being silently tolerated or crashing
 *      the process. This is deliberately a fail-closed check on the
 *      baseline's own shape, independent of whether it currently matches
 *      the repository.
 *
 * This tool is governance/bootstrap tooling only. It performs read-only
 * inspection and never writes to `third-party/**`, `pnpm-lock.yaml`, or
 * any manifest under any code path.
 */

export type DependencyClass = "dependency" | "devDependency";

export interface BaselineDependencyEntry {
  name: string;
  version: string;
  dependencyClass: DependencyClass;
  license: string;
  role: string;
  upstream: string;
}

export interface BaselineManifestEntry {
  manifest: string;
  owner: string;
  dependencies: BaselineDependencyEntry[];
}

export interface BaselineNativeComponentEntry {
  component: string;
  packageName: string;
  version: string;
  parentManifest: string;
  license: string;
  type: string;
  reviewStatus: "accepted" | "flagged" | "rejected";
  shippingDisposition: string;
  evidenceRef: string;
}

export interface BaselineLockfileEntry {
  path: string;
  sha256: string;
}

export interface DependencyBaseline {
  schemaVersion: number;
  description: string;
  lockfile: BaselineLockfileEntry;
  manifests: BaselineManifestEntry[];
  nativeComponents: BaselineNativeComponentEntry[];
}

export interface Finding {
  severity: "error" | "warning";
  code: string;
  message: string;
}

export interface ActualDependency {
  name: string;
  version: string;
  dependencyClass: DependencyClass;
}

function repoRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // tools/governance/ -> repo root is two levels up
  return join(here, "..", "..");
}

export function loadBaseline(path: string): DependencyBaseline {
  const raw = readFileSync(path, "utf8");
  return JSON.parse(raw) as DependencyBaseline;
}

/**
 * RSP-2B-CORR2: binds the dependency baseline to the FULL resolved
 * `pnpm-lock.yaml` content, not just the package headers/native packages
 * the other checks in this module inspect. Without this, a non-native
 * transitive dependency could change version (or be added/removed) while
 * every governed manifest's direct dependencies stayed byte-identical,
 * and the validator would still report PASS.
 *
 * Normalizes CRLF -> LF before hashing so a line-ending difference between
 * a Windows checkout and a Linux/CI checkout of the identical logical
 * content never produces a spurious digest mismatch; the digest covers
 * the lockfile's complete text, not a subset of it.
 */
export function normalizeLockfileText(lockfileText: string): string {
  return lockfileText.replace(/\r\n/g, "\n");
}

export function computeLockfileDigest(lockfileText: string): string {
  return createHash("sha256").update(normalizeLockfileText(lockfileText), "utf8").digest("hex");
}

/**
 * Compares the actual, freshly-computed lockfile digest against the one
 * recorded in the baseline. Pure function (no filesystem access) so it is
 * directly unit-testable. A mismatch is always an "error"-severity
 * finding -- there is no partial-credit or warning form of this check,
 * because a resolved-tree change that was not gathered against an
 * authorized dependency-admission review is exactly the "STOP and report"
 * condition the rest of this module exists to catch. This validator never
 * auto-updates the recorded digest; an intentional lockfile change
 * requires an explicit, authorized baseline update alongside it.
 */
export function checkLockfileDigest(
  baseline: Pick<DependencyBaseline, "lockfile">,
  actualDigestHex: string,
): Finding[] {
  if (baseline.lockfile.sha256 === actualDigestHex) return [];
  return [
    {
      severity: "error",
      code: "LOCKFILE_DIGEST_MISMATCH",
      message:
        `${baseline.lockfile.path}'s normalized SHA-256 digest ("${actualDigestHex}") does not ` +
        `match the baseline's recorded digest ("${baseline.lockfile.sha256}"). The resolved ` +
        `dependency tree has changed relative to the last authorized dependency-admission ` +
        `review. This requires explicit review and an authorized baseline update -- the ` +
        `validator does not auto-update the recorded digest.`,
    },
  ];
}

const SUPPORTED_BASELINE_SCHEMA_VERSION = 1;

const REQUIRED_NATIVE_COMPONENT_FIELDS: (keyof BaselineNativeComponentEntry)[] = [
  "component",
  "packageName",
  "version",
  "parentManifest",
  "license",
  "type",
  "reviewStatus",
  "shippingDisposition",
  "evidenceRef",
];

/**
 * RSP-2B-CORR2: fails closed on internally contradictory or malformed
 * baseline data, independent of whether the baseline currently matches
 * the repository. `loadBaseline()`'s `JSON.parse(...) as DependencyBaseline`
 * cast is unchecked at runtime -- a hand-edited baseline.json can be valid
 * JSON while still violating the shape this module assumes everywhere
 * else, so this is the one place that shape is actually verified before
 * anything downstream trusts it.
 */
export function validateBaselineStructure(baseline: DependencyBaseline): Finding[] {
  const findings: Finding[] = [];

  if (baseline.schemaVersion !== SUPPORTED_BASELINE_SCHEMA_VERSION) {
    findings.push({
      severity: "error",
      code: "UNSUPPORTED_SCHEMA_VERSION",
      message: `dependency-baseline.json "schemaVersion" is ${JSON.stringify(baseline.schemaVersion)}; this validator only supports ${String(SUPPORTED_BASELINE_SCHEMA_VERSION)}.`,
    });
  }

  const lockfileEntry: Partial<BaselineLockfileEntry> | undefined = baseline.lockfile;
  if (
    lockfileEntry === undefined ||
    typeof lockfileEntry.path !== "string" ||
    lockfileEntry.path.trim() === "" ||
    typeof lockfileEntry.sha256 !== "string" ||
    lockfileEntry.sha256.trim() === ""
  ) {
    findings.push({
      severity: "error",
      code: "MALFORMED_LOCKFILE_BASELINE_ENTRY",
      message: `dependency-baseline.json "lockfile" field is missing or malformed -- expected { "path": string, "sha256": string }.`,
    });
  }

  const manifestPathCounts = new Map<string, number>();
  for (const manifestEntry of baseline.manifests) {
    manifestPathCounts.set(manifestEntry.manifest, (manifestPathCounts.get(manifestEntry.manifest) ?? 0) + 1);
  }
  for (const [manifestPath, count] of manifestPathCounts) {
    if (count > 1) {
      findings.push({
        severity: "error",
        code: "DUPLICATE_MANIFEST_RECORD",
        message: `dependency-baseline.json records ${String(count)} manifest entries for "${manifestPath}" -- expected exactly one.`,
      });
    }
  }

  const componentIdCounts = new Map<string, number>();
  const packageIdentityEntries = new Map<string, BaselineNativeComponentEntry[]>();
  for (const component of baseline.nativeComponents) {
    componentIdCounts.set(component.component, (componentIdCounts.get(component.component) ?? 0) + 1);
    const packageIdentity = `${component.packageName}@${component.version}`;
    const existingForIdentity = packageIdentityEntries.get(packageIdentity);
    if (existingForIdentity === undefined) {
      packageIdentityEntries.set(packageIdentity, [component]);
    } else {
      existingForIdentity.push(component);
    }

    const missingFields = REQUIRED_NATIVE_COMPONENT_FIELDS.filter((field) => {
      const value: unknown = component[field];
      return typeof value !== "string" || value.trim() === "";
    });
    if (missingFields.length > 0) {
      const label = component.component === undefined || component.component === "" ? "<unnamed native component>" : component.component;
      findings.push({
        severity: "error",
        code: "MALFORMED_NATIVE_COMPONENT",
        message: `Native/WASM baseline entry "${label}" is missing required field(s): ${missingFields.join(", ")}.`,
      });
    }
  }
  for (const [componentId, count] of componentIdCounts) {
    if (count > 1) {
      findings.push({
        severity: "error",
        code: "DUPLICATE_NATIVE_COMPONENT_ID",
        message: `dependency-baseline.json records ${String(count)} native components with the identifier "${componentId}" -- expected a unique "component" identifier per entry.`,
      });
    }
  }
  // A single installed package@version MAY legitimately embed more than one
  // distinct native/WASM binary (e.g. meshoptimizer@1.2.0 ships both its
  // simplifier subpath's embedded WASM and, as of RSP-6F-D, its tangents
  // subpath's embedded WASM -- two separate compiled artifacts inside the
  // same already-admitted package version, each with its own component id
  // and its own evidenceRef). That is not a duplicate baseline record, so
  // this check does not flag on packageName@version repetition alone. What
  // IS still a genuine defect is two entries for the same package identity
  // that cite the identical evidenceRef -- that is the same evidence
  // recorded twice, i.e. an actual accidental/redundant duplicate entry
  // rather than two distinct admitted binaries.
  for (const [packageIdentity, entries] of packageIdentityEntries) {
    if (entries.length <= 1) continue;
    const evidenceRefCounts = new Map<string, number>();
    for (const entry of entries) {
      evidenceRefCounts.set(entry.evidenceRef, (evidenceRefCounts.get(entry.evidenceRef) ?? 0) + 1);
    }
    for (const [evidenceRef, count] of evidenceRefCounts) {
      if (count > 1) {
        findings.push({
          severity: "error",
          code: "DUPLICATE_NATIVE_PACKAGE_IDENTITY",
          message: `dependency-baseline.json records ${String(count)} native component entries for package identity "${packageIdentity}" that cite the identical evidenceRef "${evidenceRef}" -- expected a unique evidenceRef per distinct embedded binary (multiple entries for the same packageName@version are permitted only when each documents a genuinely distinct native/WASM component with its own evidence).`,
        });
      }
    }
  }

  return findings;
}

interface PackageJsonShape {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export function readManifestDependencies(manifestPath: string): ActualDependency[] {
  const raw = readFileSync(manifestPath, "utf8");
  const parsed = JSON.parse(raw) as PackageJsonShape;
  const result: ActualDependency[] = [];
  for (const [name, version] of Object.entries(parsed.dependencies ?? {})) {
    result.push({ name, version, dependencyClass: "dependency" });
  }
  for (const [name, version] of Object.entries(parsed.devDependencies ?? {})) {
    result.push({ name, version, dependencyClass: "devDependency" });
  }
  return result;
}

/**
 * Compares one manifest's actual direct dependencies against its recorded
 * baseline entries. Pure function (no filesystem access) so it is directly
 * unit-testable against fixture data.
 */
export function compareManifestToBaseline(
  manifestLabel: string,
  actual: ActualDependency[],
  baselineEntries: BaselineDependencyEntry[],
): Finding[] {
  const findings: Finding[] = [];

  const actualByName = new Map(actual.map((dep) => [dep.name, dep]));

  const baselineByName = new Map<string, BaselineDependencyEntry[]>();
  for (const entry of baselineEntries) {
    const existing = baselineByName.get(entry.name);
    if (existing === undefined) {
      baselineByName.set(entry.name, [entry]);
    } else {
      existing.push(entry);
    }
  }

  for (const [name, entries] of baselineByName) {
    if (entries.length > 1) {
      findings.push({
        severity: "error",
        code: "DUPLICATE_ENTRY",
        message: `${manifestLabel}: duplicate baseline entry for "${name}" (${String(entries.length)} entries recorded).`,
      });
    }
  }

  for (const entry of baselineEntries) {
    const missing: string[] = [];
    if (entry.name === "") missing.push("name");
    if (entry.version === "") missing.push("version");
    if (entry.license === "") missing.push("license");
    if (entry.role === "") missing.push("role");
    if (entry.upstream === "") missing.push("upstream");
    if (missing.length > 0) {
      const label = entry.name === "" ? "<unnamed>" : entry.name;
      findings.push({
        severity: "error",
        code: "MISSING_METADATA",
        message: `${manifestLabel}: baseline entry "${label}" is missing required field(s): ${missing.join(", ")}.`,
      });
    }
  }

  for (const dep of actual) {
    if (!baselineByName.has(dep.name)) {
      findings.push({
        severity: "error",
        code: "UNRECORDED_DEPENDENCY",
        message: `${manifestLabel}: "${dep.name}"@${dep.version} is present in the manifest but not recorded in the dependency baseline.`,
      });
    }
  }

  for (const [name, entries] of baselineByName) {
    const actualDep = actualByName.get(name);
    if (actualDep === undefined) {
      findings.push({
        severity: "error",
        code: "STALE_BASELINE_ENTRY",
        message: `${manifestLabel}: baseline records "${name}" but it is no longer present in the manifest.`,
      });
      continue;
    }
    for (const entry of entries) {
      if (entry.version !== actualDep.version) {
        findings.push({
          severity: "error",
          code: "VERSION_MISMATCH",
          message: `${manifestLabel}: "${name}" baseline version "${entry.version}" does not match manifest version "${actualDep.version}".`,
        });
      }
      if (entry.dependencyClass !== actualDep.dependencyClass) {
        findings.push({
          severity: "error",
          code: "CLASS_MISMATCH",
          message: `${manifestLabel}: "${name}" baseline class "${entry.dependencyClass}" does not match manifest class "${actualDep.dependencyClass}".`,
        });
      }
    }
  }

  return findings;
}

const PACKAGE_HEADER_PATTERN = /^ {2}(?:'([^']+)'|([^\s':][^\s:]*)):\s*$/;

/**
 * pnpm writes this lockfile as two concatenated YAML documents (separated
 * by "---"): a small preamble document resolving `packageManagerDependencies`
 * (pnpm's own self-distribution -- the `@pnpm/exe.*` / `pnpm@<version>`
 * entries), followed by the real document for this project's own
 * dependencies -- each with its own "packages:"/"snapshots:" pair. The
 * project's real "packages:" section is therefore the LAST one in the
 * file, not the first; using the first would silently scope every check
 * in this module to the nine-package pnpm-self-distribution preamble
 * instead of the ~126-package real dependency tree.
 */
function extractPackagesSection(lockfileText: string): string[] {
  const lines = lockfileText.split("\n");

  let packagesStart = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === "packages:") packagesStart = i;
  }
  if (packagesStart === -1) return [];

  let snapshotsStart = -1;
  for (let i = packagesStart + 1; i < lines.length; i++) {
    if (lines[i] === "snapshots:") {
      snapshotsStart = i;
      break;
    }
  }

  const end = snapshotsStart === -1 ? lines.length : snapshotsStart;
  return lines.slice(packagesStart + 1, end);
}

/** Every `name@version` package identity declared in the lockfile's `packages:` section. */
export function findPackageHeaders(lockfileText: string): Set<string> {
  const ids = new Set<string>();
  for (const line of extractPackagesSection(lockfileText)) {
    const match = PACKAGE_HEADER_PATTERN.exec(line);
    if (match === null) continue;
    const id = match[1] ?? match[2];
    if (id !== undefined) ids.add(id);
  }
  return ids;
}

/**
 * RSP-2B-CORR1 platform-scope correction.
 *
 * CURRENT_VALIDATION_PLATFORM is the platform this validator currently
 * enforces native/WASM admission evidence against -- it is win32-x64
 * because that is the only platform any native binary in this repository
 * has been physically observed/hashed on so far (see
 * docs/dependency-admission/RSP-1B_DESKTOP_SHELL_ADMISSION.md and
 * third-party/NATIVE_WASM_INVENTORY.md) and the only platform the current
 * validation machine can install/verify a `*.node` binary for.
 *
 * This is CURRENT VALIDATION PLATFORM SCOPE ONLY. It is explicitly **not**
 * a claim that RetroStage Prep is a canonically Windows-only product.
 * RetroStage Prep's final Windows-only vs. cross-platform product support
 * is NOT frozen (source 05 OD-004: Windows is strongly aligned with
 * RetroStage Maker, but exclusivity is not committed). Enabling a
 * different target platform in the future requires that platform's own
 * native admission/review -- it is not pre-admitted merely by a package
 * variant for it already appearing in `pnpm-lock.yaml`.
 *
 * Packages using the "thin package + per-platform optionalDependencies"
 * native-module pattern (rolldown, lightningcss) cause pnpm to resolve and
 * list EVERY platform variant of the binding in `pnpm-lock.yaml`'s
 * `packages:` section -- e.g. `@rolldown/binding-darwin-arm64`,
 * `@rolldown/binding-linux-x64-musl`, `@rolldown/binding-android-arm-eabi`,
 * and a dozen more -- purely so the lockfile stays reproducible if someone
 * ever installs on a different OS/CPU. None of these are ever physically
 * installed under node_modules on the current (win32-x64) validation
 * machine; only the single `os: [win32]` + `cpu: [x64]` variant is.
 *
 * classifyLockfilePlatformPackages splits every cpu:/os:-tagged package
 * into two buckets rather than silently dropping either:
 *   - currentPlatform: tagged for CURRENT_VALIDATION_PLATFORM -- these are
 *     the only ones subject to native/WASM admission enforcement
 *     (findUncoveredPlatformPackages), because they are the only ones that
 *     can actually be physically present here.
 *   - otherPlatform: cpu:/os:-tagged for some other platform -- these
 *     remain fully observable (see main()'s
 *     OTHER_PLATFORM_NATIVE_VARIANT_OBSERVED summary finding) as
 *     "LOCKFILE-DECLARED / NOT OBSERVED ON CURRENT PLATFORM": never
 *     treated as a physically-installed or unreviewed-binary blocker
 *     merely for existing in the lockfile, and never treated as admitted
 *     for a future target platform merely for existing in the lockfile
 *     either.
 */
export const CURRENT_VALIDATION_PLATFORM = { cpu: "x64", os: "win32" } as const;

export type PlatformPackageClassification = "current-platform" | "other-platform";

export interface ClassifiedPlatformPackages {
  currentPlatform: string[];
  otherPlatform: string[];
}

function parseBracketList(line: string): string[] {
  const match = /\[([^\]]*)\]/.exec(line);
  if (match === null || match[1] === undefined) return [];
  return match[1]
    .split(",")
    .map((entry) => entry.trim().replace(/^['"]|['"]$/g, ""))
    .filter((entry) => entry.length > 0);
}

function classifyPlatformTags(cpu: string[], os: string[]): PlatformPackageClassification {
  const cpuMatchesCurrent = cpu.length === 0 || cpu.includes(CURRENT_VALIDATION_PLATFORM.cpu);
  const osMatchesCurrent = os.length === 0 || os.includes(CURRENT_VALIDATION_PLATFORM.os);
  return cpuMatchesCurrent && osMatchesCurrent ? "current-platform" : "other-platform";
}

/**
 * Classifies every cpu:/os:-tagged package in the lockfile's `packages:`
 * section relative to CURRENT_VALIDATION_PLATFORM. See the module-level
 * doc comment above for why neither bucket is ever silently dropped.
 */
export function classifyLockfilePlatformPackages(lockfileText: string): ClassifiedPlatformPackages {
  const currentPlatform: string[] = [];
  const otherPlatform: string[] = [];
  let current: string | undefined;
  let currentCpu: string[] = [];
  let currentOs: string[] = [];

  const flush = (): void => {
    if (current === undefined) return;
    const isPlatformTagged = currentCpu.length > 0 || currentOs.length > 0;
    if (!isPlatformTagged) return;
    if (classifyPlatformTags(currentCpu, currentOs) === "current-platform") {
      currentPlatform.push(current);
    } else {
      otherPlatform.push(current);
    }
  };

  for (const line of extractPackagesSection(lockfileText)) {
    const headerMatch = PACKAGE_HEADER_PATTERN.exec(line);
    if (headerMatch !== null) {
      flush();
      current = headerMatch[1] ?? headerMatch[2];
      currentCpu = [];
      currentOs = [];
      continue;
    }
    if (/^ {4}cpu:\s*\[/.test(line)) {
      currentCpu = parseBracketList(line);
    }
    if (/^ {4}os:\s*\[/.test(line)) {
      currentOs = parseBracketList(line);
    }
  }
  flush();

  return { currentPlatform, otherPlatform };
}

/**
 * `name@version` identities tagged for CURRENT_VALIDATION_PLATFORM
 * (win32-x64) -- the subset of classifyLockfilePlatformPackages() that
 * native/WASM admission enforcement (findUncoveredPlatformPackages) checks.
 * Kept as a small named wrapper so call sites and existing tests can name
 * "the enforced set" without re-destructuring the classification result.
 */
export function findLockfilePlatformPackages(lockfileText: string): string[] {
  return classifyLockfilePlatformPackages(lockfileText).currentPlatform;
}

/** pnpm's own self-distribution -- not a project dependency, never reviewable as one. */
const IGNORED_PLATFORM_PACKAGE_PREFIX = "@pnpm/exe.";

export function findUncoveredPlatformPackages(
  platformPackageIds: string[],
  nativeComponents: BaselineNativeComponentEntry[],
): string[] {
  const covered = new Set(nativeComponents.map((c) => `${c.packageName}@${c.version}`));
  return platformPackageIds.filter((id) => {
    if (id.startsWith(IGNORED_PLATFORM_PACKAGE_PREFIX)) return false;
    return !covered.has(id);
  });
}

export function findNativeComponentDrift(
  nativeComponents: BaselineNativeComponentEntry[],
  packageHeaders: Set<string>,
): Finding[] {
  const findings: Finding[] = [];
  for (const component of nativeComponents) {
    const id = `${component.packageName}@${component.version}`;
    if (!packageHeaders.has(id)) {
      findings.push({
        severity: "error",
        code: "NATIVE_COMPONENT_DRIFT",
        message: `Native/WASM baseline records "${id}" (${component.component}) but it was not found in pnpm-lock.yaml -- the lockfile has drifted relative to the recorded native/WASM baseline (component removed, or its version changed).`,
      });
    }
  }
  return findings;
}

/** pnpm's `.pnpm` virtual-store directory naming: scoped "/" becomes "+". */
export function pnpmStoreDirNameFor(packageName: string, version: string): string {
  return `${packageName.replace("/", "+")}@${version}`;
}

/**
 * `readdirSync(dir, { withFileTypes: true })` wrapped so the returned
 * `Dirent<string>[]` type is inferred directly from this one call site.
 * containsNativeBinary previously declared its own `entries` variable as
 * `ReturnType<typeof readdirSync>` ahead of the call -- `readdirSync` has
 * many overloads, and that bare `ReturnType<typeof ...>` resolved to a
 * *different*, `Dirent<NonSharedBuffer>[]`-typed overload than the one the
 * actual `{ withFileTypes: true }` call returns, which `tsc` (correctly)
 * rejected as a type mismatch even though the runtime value was always the
 * right shape (`node --experimental-strip-types`, used for this repo's
 * quick sanity checks, does not type-check, so this was only caught by a
 * real `tsc` run). Returning directly from inside the try block sidesteps
 * the ambiguous overload lookup entirely.
 */
function tryReaddirWithFileTypes(dir: string) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return undefined;
  }
}

function containsNativeBinary(dir: string, remainingDepth: number): boolean {
  const entries = tryReaddirWithFileTypes(dir);
  if (entries === undefined) return false;
  for (const entry of entries) {
    if (entry.isFile() && /\.(node|wasm)$/i.test(entry.name)) {
      return true;
    }
    if (entry.isDirectory() && remainingDepth > 0) {
      if (containsNativeBinary(join(dir, entry.name), remainingDepth - 1)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Bounded scan of `node_modules/.pnpm/*` for a native (`*.node`/`*.wasm`)
 * binary in a package not recorded as an admitted native/WASM component.
 * Electron's own store directory is skipped deliberately: it is reviewed
 * as one distinct unit (docs/dependency-admission/RSP-1B) and its `dist/`
 * carries thousands of unrelated Chromium files that would make this scan
 * needlessly slow to no additional evidentiary benefit.
 */
export function findUncoveredNativeBinaryPackages(
  pnpmStoreDir: string,
  nativeComponents: BaselineNativeComponentEntry[],
): string[] {
  if (!existsSync(pnpmStoreDir)) return [];

  const covered = new Set(
    nativeComponents.map((c) => pnpmStoreDirNameFor(c.packageName, c.version)),
  );

  let storeDirs: string[];
  try {
    storeDirs = readdirSync(pnpmStoreDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }

  const uncovered: string[] = [];
  for (const dirName of storeDirs) {
    if (dirName.startsWith("@pnpm+exe.")) continue;
    if (dirName.startsWith("electron@")) continue;
    if (covered.has(dirName)) continue;
    if (containsNativeBinary(join(pnpmStoreDir, dirName, "node_modules"), 6)) {
      uncovered.push(dirName);
    }
  }
  return uncovered;
}

function main(): void {
  const root = repoRoot();
  const baseline = loadBaseline(join(root, "third-party", "dependency-baseline.json"));
  const findings: Finding[] = [];

  // RSP-2B-CORR2: fail closed on the baseline's own structural integrity
  // before trusting it for anything else below.
  const structuralFindings = validateBaselineStructure(baseline);
  findings.push(...structuralFindings);
  const lockfileEntryIsWellFormed = !structuralFindings.some(
    (f) => f.code === "MALFORMED_LOCKFILE_BASELINE_ENTRY",
  );

  const manifestTargets: { manifest: string; path: string }[] = [
    { manifest: "package.json", path: join(root, "package.json") },
    { manifest: "apps/desktop/package.json", path: join(root, "apps/desktop/package.json") },
    {
      manifest: "packages/contracts/package.json",
      path: join(root, "packages/contracts/package.json"),
    },
    {
      // RSP-2D: packages/processing-jobs is now a real workspace package;
      // this hardcoded list must cover it for its (empty) dependency set
      // to actually be checked against the baseline below.
      manifest: "packages/processing-jobs/package.json",
      path: join(root, "packages/processing-jobs/package.json"),
    },
    {
      // RSP-2E: packages/asset-semantics is now a real workspace package;
      // this hardcoded list must cover it for its (empty) dependency set
      // to actually be checked against the baseline below.
      manifest: "packages/asset-semantics/package.json",
      path: join(root, "packages/asset-semantics/package.json"),
    },
    {
      // RSP-2F: packages/workspace-storage is now a real workspace package;
      // this hardcoded list must cover it for its (empty) dependency set
      // to actually be checked against the baseline below.
      manifest: "packages/workspace-storage/package.json",
      path: join(root, "packages/workspace-storage/package.json"),
    },
    {
      // RSP-3: packages/project-domain is now a real workspace package;
      // this hardcoded list must cover it so its one direct dependency
      // (the workspace dependency on @retrostage-prep/contracts) is
      // actually checked against the baseline below.
      manifest: "packages/project-domain/package.json",
      path: join(root, "packages/project-domain/package.json"),
    },
    {
      // Pre-existing RSP-4 dependency-verifier manifest coverage gap,
      // discovered and reported (not silently fixed) during the RSP-5
      // admission review -- see
      // docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md
      // §7. packages/translation-core is a real workspace package (added
      // in RSP-4) whose dependencies were never checked by this verifier
      // because this hardcoded list omitted it. The admission doc left
      // backfilling this as "a separate decision for the owner/reviewer";
      // the owner authorized this narrow correction at the RSP-5 Headless
      // Core Checkpoint B admission checkpoint. Both of packages/
      // translation-core's declared dependencies were already present and
      // correct in third-party/dependency-baseline.json -- only this
      // coverage list was missing them.
      manifest: "packages/translation-core/package.json",
      path: join(root, "packages/translation-core/package.json"),
    },
    {
      // Same pre-existing RSP-4 coverage gap and same owner authorization
      // as packages/translation-core immediately above -- see that
      // entry's comment. packages/processing-ir's declared dependencies
      // were already present and correct in
      // third-party/dependency-baseline.json; only this coverage list was
      // missing it.
      manifest: "packages/processing-ir/package.json",
      path: join(root, "packages/processing-ir/package.json"),
    },
    {
      // RSP-5 (task #47/#56, per
      // docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md
      // §7): packages/inspection is now a real workspace package; this
      // hardcoded list must cover it for its dependencies to actually be
      // checked against the baseline below.
      manifest: "packages/inspection/package.json",
      path: join(root, "packages/inspection/package.json"),
    },
    {
      // RSP-5 (task #47/#56, same admission doc §7): packages/intake is
      // now a real workspace package; this hardcoded list must cover it
      // for its dependencies to actually be checked against the baseline
      // below. UPDATE (RSP-5 Headless Core Checkpoint B, 2026-09-17): the
      // baseline entry for this manifest (below) now DOES record
      // "gltf-validator" -- the admission doc's §2 flagged finding
      // (permanent pre-release/stale-publish status) was resolved by
      // retrospective owner acceptance on 2026-09-17 (see that baseline
      // entry's own comment and
      // docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md
      // §8). This note previously said the decision had not yet been
      // made and the dependency was intentionally left unrecorded; that
      // was accurate at the time it was written but is stale now that
      // the decision has been made and recorded.
      manifest: "packages/intake/package.json",
      path: join(root, "packages/intake/package.json"),
    },
    {
      // RSP-5 step 3 (Babylon.js dependency admission): packages/preview-babylon
      // is now a real workspace package, admitting @babylonjs/core,
      // @babylonjs/loaders, and babylonjs-gltf2interface (all pinned
      // 9.26.2) -- this hardcoded list must cover it for those
      // dependencies to actually be checked against the baseline below.
      // See docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md
      // §4 and its CORR2 addendum.
      manifest: "packages/preview-babylon/package.json",
      path: join(root, "packages/preview-babylon/package.json"),
    },
    {
      // RSP-6C (2026-09-24): packages/geometry now has a real, first
      // third-party direct dependency (`meshoptimizer` 1.2.0, the
      // static-geometry-candidate simplification core) -- previously this
      // package had zero third-party dependencies (only internal
      // `@retrostage-prep/*` workspace links) and so was never added to
      // this hardcoded coverage list, exactly the same "package existed
      // but had nothing to check yet, so it was never listed" situation
      // RSP-5's own admission doc §7 already documented for
      // translation-core/processing-ir. This hardcoded list must cover it
      // now for that one real dependency to actually be checked against
      // the baseline below. See
      // docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md.
      manifest: "packages/geometry/package.json",
      path: join(root, "packages/geometry/package.json"),
    },
  ];

  for (const target of manifestTargets) {
    const baselineEntry = baseline.manifests.find((m) => m.manifest === target.manifest);
    if (baselineEntry === undefined) {
      findings.push({
        severity: "error",
        code: "MISSING_MANIFEST_BASELINE",
        message: `No dependency baseline recorded for manifest "${target.manifest}".`,
      });
      continue;
    }
    const actual = readManifestDependencies(target.path);
    findings.push(...compareManifestToBaseline(target.manifest, actual, baselineEntry.dependencies));
  }

  const lockfileText = readFileSync(join(root, "pnpm-lock.yaml"), "utf8");

  // RSP-2B-CORR2: bind the baseline to the full resolved lockfile content,
  // not only package headers or native packages -- see this module's
  // doc comment (check 4) and checkLockfileDigest's own doc comment. Only
  // run the comparison when the baseline's own "lockfile" field is
  // well-formed (otherwise MALFORMED_LOCKFILE_BASELINE_ENTRY above already
  // fails validation, and baseline.lockfile.sha256 may not be a real string).
  if (lockfileEntryIsWellFormed) {
    const actualLockfileDigest = computeLockfileDigest(lockfileText);
    findings.push(...checkLockfileDigest(baseline, actualLockfileDigest));
  }

  const packageHeaders = findPackageHeaders(lockfileText);
  findings.push(...findNativeComponentDrift(baseline.nativeComponents, packageHeaders));

  const platformClassification = classifyLockfilePlatformPackages(lockfileText);
  for (const id of findUncoveredPlatformPackages(
    platformClassification.currentPlatform,
    baseline.nativeComponents,
  )) {
    findings.push({
      severity: "error",
      code: "UNREVIEWED_NATIVE_COMPONENT",
      message: `pnpm-lock.yaml resolves platform-specific package "${id}" (cpu/os-tagged, CURRENT_VALIDATION_PLATFORM win32-x64) that is not recorded in the native/WASM baseline. Per RSP-2B policy: STOP and report before accepting -- do not silently classify it as accepted.`,
    });
  }

  // RSP-2B-CORR1: other-platform optionalDependencies variants of the same
  // packages (darwin, linux, android, win32-arm64, ...) are never physically
  // installed here and are never treated as an admission blocker merely for
  // existing in the lockfile -- but they must not disappear silently either.
  // Reported as a single, non-blocking (severity "warning") observational
  // finding: visible and auditable, without requiring binary-evidence
  // fields (hash/size) that only apply to a platform actually observed.
  if (platformClassification.otherPlatform.length > 0) {
    const sortedOtherPlatform = [...platformClassification.otherPlatform].sort();
    findings.push({
      severity: "warning",
      code: "OTHER_PLATFORM_NATIVE_VARIANT_OBSERVED",
      message:
        `LOCKFILE-DECLARED / NOT OBSERVED ON CURRENT PLATFORM: ` +
        `${String(sortedOtherPlatform.length)} other-platform native package variant(s) ` +
        `are declared in pnpm-lock.yaml for optionalDependencies portability. Current ` +
        `observed native-binary evidence is win32-x64. Other platform-specific optional ` +
        `native packages may be represented in the pnpm lockfile for portability but are ` +
        `not physically observed or admitted by the current Windows-x64 evidence. Future ` +
        `platform support requires corresponding native admission evidence. Not a blocker; ` +
        `not pre-admitted for any future target platform by this listing. Full list: ` +
        `${sortedOtherPlatform.join(", ")}`,
    });
  }

  const pnpmStoreDir = join(root, "node_modules", ".pnpm");
  for (const dirName of findUncoveredNativeBinaryPackages(pnpmStoreDir, baseline.nativeComponents)) {
    findings.push({
      severity: "error",
      code: "UNREVIEWED_NATIVE_COMPONENT_FS",
      message: `node_modules/.pnpm/${dirName} contains a native (*.node/*.wasm) binary but is not recorded in the native/WASM baseline. Per RSP-2B policy: STOP and report before accepting -- do not silently classify it as accepted.`,
    });
  }

  for (const finding of findings) {
    const prefix = finding.severity === "error" ? "FAIL" : "WARN";
    console.log(`${prefix} [${finding.code}] ${finding.message}`);
  }

  const errorCount = findings.filter((f) => f.severity === "error").length;
  const totalDependencyEntries = baseline.manifests.reduce(
    (sum, m) => sum + m.dependencies.length,
    0,
  );
  if (errorCount === 0) {
    console.log(
      `PASS: dependency/native baseline matches manifests and lockfile ` +
        `(${String(totalDependencyEntries)} direct dependency entries, ` +
        `${String(baseline.nativeComponents.length)} native/WASM component entries checked).`,
    );
  } else {
    console.error(`FAIL: ${String(errorCount)} dependency/native baseline finding(s) -- see above.`);
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main();
}
