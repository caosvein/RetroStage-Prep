/**
 * RSP-6E CORR3 Blocker 1: root `package.json`'s canonical `scripts.test`
 * command is the ONLY test invocation this repository's own `pnpm run
 * validate` (and therefore every governance/CI promotion gate) actually
 * executes. `pnpm run test` runs `node --test <explicit file list>` --
 * it does NOT auto-discover `*.test.ts` files and does NOT auto-invoke
 * any package-local `test` script (`packages/geometry/package.json` and
 * `packages/intake/package.json` may each carry their own `scripts.test`
 * for standalone per-package iteration, but those are never reached by
 * the canonical root command). A test file wired ONLY into a package-local
 * script is therefore silently absent from canonical validation -- CORR1
 * already established this discipline; CORR2 was alleged (per the CORR3
 * verdict) to have regressed it for RSP-6E's own two new test files. This
 * is a genuine static proof, not a comment: it parses the ACTUAL root
 * `package.json` on disk and fails if either required substring is
 * missing from the ACTUAL `scripts.test` string, so a future edit that
 * drops either file from that command breaks this test immediately.
 *
 * Mirrors `verify-dependency-baseline.test.ts`/`verify-frozen-sources.test.ts`'s
 * own convention of a headless, dependency-free governance check --
 * this file itself is (per the same discipline it enforces) wired into
 * root `package.json`'s own `scripts.test` list.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * RSP-6E CORR3 §13: the minimum set of RSP-6E/RSP-6D test files that must
 * appear in root `package.json`'s `scripts.test` command. The last three
 * already existed before CORR3 and must remain; the first two are
 * CORR3 Blocker 1's own concern (the geometry-preservation pure-package
 * suite and the intake preservation adapter suite).
 */
const REQUIRED_CANONICAL_TEST_FILES: readonly string[] = [
  "packages/geometry/src/geometry-preservation.test.ts",
  "packages/intake/src/geometry-candidate-preservation-adapter.test.ts",
  "packages/intake/src/geometry-candidate-job.test.ts",
  "packages/intake/src/geometry-candidate-ladder-recipe.test.ts",
  "packages/intake/src/geometry-candidate-ladder-job.test.ts",
  "packages/geometry/src/geometry-quantization.test.ts",
  // RSP-6F-B: the four new Geometry Precision Candidate & intake
  // integration test files -- mirrors this list's own established
  // discipline (a test file wired only into a package-local script is
  // silently absent from canonical `pnpm run test`/`pnpm run validate`).
  "packages/geometry/src/geometry-precision-candidate.test.ts",
  "packages/intake/src/geometry-precision-adapter.test.ts",
  "packages/intake/src/geometry-precision-operation-definition.test.ts",
  "packages/intake/src/geometry-precision-recipe.test.ts",
  // RSP-6F-C: final-geometry degeneracy evidence pure-core test matrix
  // (DGN1-8) -- mirrors this list's own established discipline exactly.
  "packages/geometry/src/geometry-final-integrity.test.ts",
  // RSP-6G-B1: Asset-Safe Cleanup -- the pure planner suite (geometry), the
  // Document-level/worker adapter suite, the operation-definition, recipe/
  // identity, candidate-worker integration (incl. the with/without-cleanup
  // differential) and ladder integration suites. Mirrors this list's own
  // established discipline exactly.
  "packages/geometry/src/asset-safe-cleanup.test.ts",
  "packages/intake/src/asset-safe-cleanup-adapter.test.ts",
  "packages/intake/src/asset-safe-cleanup-operation-definition.test.ts",
  "packages/intake/src/asset-safe-cleanup-recipe.test.ts",
  "packages/intake/src/asset-safe-cleanup-candidate.test.ts",
  "packages/intake/src/asset-safe-cleanup-ladder.test.ts",
  "packages/intake/src/geometry-attribute-ladder.test.ts",
  "packages/intake/src/geometry-attribute-protocol-and-guards.test.ts",
  "packages/intake/src/geometry-attribute-candidate.test.ts",
  "packages/intake/src/geometry-attribute-adapter.test.ts",
  "packages/intake/src/geometry-attribute-recipe.test.ts",
  "packages/intake/src/geometry-attribute-operation-definition.test.ts",
  "packages/geometry/src/geometry-attribute-quantization.test.ts",
  // RSP-6F-D: the tangent-correctness pure-core suite (necessity
  // evaluation, corner-domain handling, regeneration, and the admitted
  // meshoptimizer implementation) plus the three intake integration
  // suites (the operation-definition's own repair-insertion/invalidation
  // proof, and the glTF-specific necessity/regeneration adapters) --
  // mirrors this list's own established discipline exactly.
  "packages/geometry/src/tangent-necessity.test.ts",
  "packages/geometry/src/tangent-corner-domain.test.ts",
  "packages/geometry/src/tangent-regeneration.test.ts",
  "packages/geometry/src/meshoptimizer-tangents.test.ts",
  "packages/intake/src/tangent-regeneration-operation-definition.test.ts",
  "packages/intake/src/tangent-necessity-adapter.test.ts",
  "packages/intake/src/tangent-regeneration-adapter.test.ts",
  "packages/intake/src/tangent-toolchain-identity.test.ts",
  // RSP-6G-A: the geometry-calibration measurement harness suites (test-only
  // tooling; no production behavior). Mirrors this list's own discipline: a
  // harness test wired nowhere would be silently absent from canonical validation.
  "tools/geometry-calibration/built-packages.test.ts",
  "tools/geometry-calibration/canonical-json.test.ts",
  "tools/geometry-calibration/mesh-generators.test.ts",
  "tools/geometry-calibration/gltf-source.test.ts",
  "tools/geometry-calibration/grid.test.ts",
  "tools/geometry-calibration/reference-views.test.ts",
  "tools/geometry-calibration/family-tiers.test.ts",
  "tools/geometry-calibration/recipes.test.ts",
  "tools/geometry-calibration/evidence.test.ts",
  "tools/geometry-calibration/report.test.ts",
  "tools/geometry-calibration/measure-helpers.test.ts",
  "tools/geometry-calibration/measure-budget-independence.test.ts",
  "tools/geometry-calibration/corpus.test.ts",
  "tools/geometry-calibration/scope-guard.test.ts",
  "tools/geometry-calibration/cli.test.ts",
  "tools/geometry-calibration/corpus-eligibility.test.ts",
  "tools/geometry-calibration/jobs.test.ts",
  "tools/geometry-calibration/heavy-ladder.test.ts",
  "tools/geometry-calibration/calibrate.test.ts",
  "tools/geometry-calibration/completeness.test.ts",
  // RSP-6G-C: the preservation-and-policy-mechanics suites (reference rig,
  // gate extension, target resolution, precision-only execution, full-coverage
  // policy round-trip, and the harness policy-mechanics/orientation/compat
  // suites). Mirrors this list's own discipline: a C suite wired nowhere would
  // be silently absent from canonical validation.
  "packages/geometry/src/geometry-policy-mechanics.test.ts",
  "packages/geometry/src/geometry-preservation-gate-extension.test.ts",
  "packages/geometry/src/geometry-reference-rig.test.ts",
  "packages/geometry/src/geometry-target-resolution.test.ts",
  "packages/intake/src/geometry-full-coverage-policy-roundtrip.test.ts",
  "packages/intake/src/geometry-gate-evidence-wiring.test.ts",
  "packages/intake/src/geometry-precision-only-execution.test.ts",
  "packages/intake/src/geometry-precision-only-recipe.test.ts",
  "packages/intake/src/geometry-prepared-target-resolution.test.ts",
  "tools/geometry-calibration/historical-compat.test.ts",
  "tools/geometry-calibration/orientation-sliver.test.ts",
  "tools/geometry-calibration/policy-mechanics.test.ts",
  // RSP-6G-D: the Geometry Policy Catalog V1 / resolver / admission-policy
  // suites (geometry + intake) and the separate D calibration tooling suites.
  // The measuring commands themselves (calibrate, heavy ladder) are explicit
  // developer commands and are NOT part of canonical `pnpm run test`; only
  // their mechanics, catalog validation and the budget-independence proof are.
  "packages/geometry/src/geometry-policy-resolver.test.ts",
  // RSP-6G-D CORR1: the mesh-local position-precision scale-risk evidence suite
  // (the information-budget channel tests live in the resolver suite above).
  "packages/geometry/src/geometry-precision-scale-risk.test.ts",
  "packages/geometry/src/geometry-policy-catalog.test.ts",
  "packages/intake/src/geometry-calibrated-recipe-builder.test.ts",
  "packages/intake/src/geometry-admission-policy.test.ts",
  "packages/intake/src/geometry-policy-catalog-integration.test.ts",
  "tools/geometry-calibration/deviation-probe.test.ts",
  "tools/geometry-calibration/d-protocol.test.ts",
  "tools/geometry-calibration/d-derive.test.ts",
  "tools/geometry-calibration/d-selection.test.ts",
  "tools/geometry-calibration/d-declared.test.ts",
  "tools/geometry-calibration/d-execution.test.ts",
  "tools/geometry-calibration/d-heavy-mechanics.test.ts",
  "tools/geometry-calibration/d-heavy-child.test.ts",
  "tools/geometry-calibration/d-heavy-runner.test.ts",
  "tools/geometry-calibration/d-catalog-generator.test.ts",
  "tools/geometry-calibration/d-catalog-validation.test.ts",
  "tools/geometry-calibration/d-budget-compare.test.ts",
  "tools/geometry-calibration/d-budget-independence.test.ts",
  "tools/geometry-calibration/d-scale-probe.test.ts",
  "tools/geometry-calibration/d-corr1-evidence.test.ts",
  "tools/geometry-calibration/d-report.test.ts",
  "tools/geometry-calibration/d-cli.test.ts",
  "tools/geometry-calibration/d-scope-guard.test.ts",
  // RSP-6G-E: the pure candidate-disposition evaluator and explicit-intent suggestion suites (geometry), the thin intake adapter / ladder assembly / real-worker
  // integration suites (intake) and the E evidence harness suite (tools). The evidence command itself (`geometry:calibration:e`) is an explicit developer command
  // and is NOT part of canonical `pnpm run test`; its mechanics, the declared case matrices and a bounded real-worker corpus subset are.
  "packages/geometry/src/geometry-candidate-disposition.test.ts",
  "packages/geometry/src/geometry-candidate-suggestion.test.ts",
  // RSP-6G-E CORR1: the narrow candidate <-> calibrated-policy binding (the binder, its refusals and the named blocker regression). The chain fixture it runs over
  // (`geometry-policy-catalog-chain-fixture.ts`) is support-only and not a test file.
  "packages/intake/src/geometry-candidate-catalog-binding.test.ts",
  // RSP-6G-E CORR2: the authentic-resolution authority (governed catalog snapshot + resolver recompute) and the named forged-resolution / forged-catalog regressions.
  "packages/intake/src/geometry-candidate-catalog-authentication.test.ts",
  "packages/intake/src/geometry-candidate-disposition-adapter.test.ts",
  "packages/intake/src/geometry-candidate-ladder-disposition.test.ts",
  "packages/intake/src/geometry-candidate-disposition-integration.test.ts",
  "tools/geometry-calibration/e-disposition-evidence.test.ts",
];

interface RootPackageJsonShape {
  readonly scripts?: {
    readonly test?: unknown;
  };
}

function readRootPackageJson(): RootPackageJsonShape {
  const raw = readFileSync(join(REPO_ROOT, "package.json"), "utf8");
  return JSON.parse(raw) as RootPackageJsonShape;
}

function readCanonicalTestCommand(): string {
  const pkg = readRootPackageJson();
  const testScript = pkg.scripts?.test;
  assert.equal(typeof testScript, "string", "root package.json's scripts.test must be a string (the canonical `node --test <files>` invocation)");
  return testScript as string;
}

void test("RSP-6E CORR3 Blocker 1: root package.json's scripts.test is the canonical `node --test` invocation, not a delegating/wrapper command", () => {
  const testScript = readCanonicalTestCommand();
  assert.match(testScript, /^node --test\b/, "scripts.test must remain the explicit `node --test <files>` runner -- CORR3 explicitly forbids restructuring/replacing this runner");
});

for (const requiredFile of REQUIRED_CANONICAL_TEST_FILES) {
  void test(`RSP-6E CORR3 Blocker 1/§13: root package.json's scripts.test explicitly includes "${requiredFile}"`, () => {
    const testScript = readCanonicalTestCommand();
    assert.ok(
      testScript.includes(requiredFile),
      `root package.json's scripts.test does not include "${requiredFile}" -- a test file absent from this exact command is never executed by canonical \`pnpm run test\`/\`pnpm run validate\`, however correct its own package-local wiring is.`,
    );
  });
}

void test("RSP-6E CORR3 Blocker 1: this governance proof itself is wired into root package.json's own scripts.test (self-referential, matching verify-frozen-sources.test.ts/verify-dependency-baseline.test.ts's own convention)", () => {
  const testScript = readCanonicalTestCommand();
  assert.ok(
    testScript.includes("tools/governance/verify-canonical-test-wiring.test.ts"),
    "root package.json's scripts.test does not include this file's own path -- a static proof that is not itself canonically executed would be dead code, not a real gate.",
  );
});
