/**
 * Test category: static scope guards for the RSP-6G-A harness. It is a
 * measurement tool: it reaches production only through the built package
 * entry points, imports no new dependency, writes files only from the CLI,
 * and keeps clocks and randomness out of its logical modules.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = join(here, "..", "..");

const moduleFiles = readdirSync(here).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
const testFiles = readdirSync(here).filter((name) => name.endsWith(".test.ts"));
const read = (name: string): string => readFileSync(join(here, name), "utf8");
/** This file names the forbidden things in order to forbid them, so the text scans skip it. */
const scanned = [...moduleFiles, ...testFiles].filter((name) => name !== "scope-guard.test.ts");

/** Strips comments so a rule is judged on code, not on prose that names the forbidden thing. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

void test("the harness has modules and tests to guard", () => {
  assert.ok(moduleFiles.length >= 20);
  assert.ok(testFiles.length >= 10);
});

void test("only built-packages.ts reaches production packages, and only through their built dist outputs", () => {
  for (const name of scanned) {
    const text = code(read(name));
    if (name === "built-packages.ts") {
      const targets = [...text.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1] ?? "");
      assert.ok(targets.length >= 10, "built-packages.ts re-exports the package namespaces");
      for (const target of targets) assert.match(target, /^\.\.\/\.\.\/packages\/[a-z-]+\/dist\/[a-z0-9-]+\.js$/, `built-packages.ts import ${target}`);
      continue;
    }
    // RSP-6G-D: the catalog generator names (as a plain string, never an import) the ONE generated module it writes; that single literal is pinned here.
    const generatedModuleLiteral = '"packages/geometry/src/geometry-policy-catalog.ts"';
    let scannedText = text;
    if (name === "d-catalog-generator.ts") {
      assert.equal(text.split(generatedModuleLiteral).length - 1, 1, "d-catalog-generator.ts names the generated catalog module exactly once");
      scannedText = text.replace(generatedModuleLiteral, '""');
    }
    assert.doesNotMatch(scannedText, /packages\/[a-z-]+\/(?:src|dist)/, `${name} must use ./built-packages.ts instead of reaching into packages`);
    assert.doesNotMatch(scannedText, /@retrostage-prep\//, `${name} must not import package names directly`);
  }
});

void test("no forbidden dependency is imported and the dependency manifests are unchanged in kind", () => {
  for (const name of scanned) {
    assert.doesNotMatch(code(read(name)), /@gltf-transform\/functions|xatlas|manifold-3d|simplify-js/, name);
  }
  const rootPackage = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as { readonly dependencies?: object; readonly devDependencies?: Readonly<Record<string, string>> };
  assert.equal(rootPackage.dependencies, undefined, "the root manifest has no runtime dependencies (NO NEW DEPENDENCY)");
  assert.deepEqual(Object.keys(rootPackage.devDependencies ?? {}).sort(), ["@types/node", "eslint", "typescript", "typescript-eslint"]);
});

void test("only node built-ins are imported besides local files", () => {
  const allowed = /^(?:node:[a-z_/]+|\.\/[a-z0-9-]+\.ts|\.\.\/\.\.\/packages\/[a-z-]+\/dist\/[a-z0-9-]+\.js)$/;
  for (const name of scanned) {
    for (const match of code(read(name)).matchAll(/from\s+"([^"]+)"/g)) {
      assert.match(match[1] ?? "", allowed, `${name} imports ${match[1] ?? ""}`);
    }
  }
});

void test("logical modules use no clock, randomness or process identity", () => {
  const logicalModules = ["canonical-json.ts", "mesh-generators.ts", "gltf-source.ts", "source-facts.ts", "grid.ts", "family-tiers.ts", "recipes.ts", "reference-views.ts", "evidence.ts", "corpus.ts", "budgets.ts", "harness-version.ts", "measure-completeness.ts"];
  for (const name of logicalModules) {
    assert.doesNotMatch(code(read(name)), /Date\.now|new Date|Math\.random|performance\.now|process\.hrtime|process\.pid|randomUUID|os\.hostname|hostname\(/, name);
  }
});

/**
 * RSP-6G-D additive extension: the D calibration run has its OWN file-I/O modules (a resumable stage store and a separate D CLI). They are listed here by
 * name and pinned exactly by `d-scope-guard.test.ts`; every other module, including every other D module, keeps the original rule.
 */
const D_FILE_WRITING_MODULES: readonly string[] = ["d-stage-store.ts", "d-cli.ts"];
const D_FS_IMPORTING_MODULES: readonly string[] = ["d-stage-store.ts", "d-cli.ts"];

/**
 * RSP-6G-E additive extension, the same shape as the D one above: the E evidence run has its own file-I/O modules. `e-cli.ts` is the only E module that WRITES
 * (the optional report files) and, with `e-corpus.ts` (which only READS the recorded D evidence text), the only one that imports `node:fs`. They are listed by
 * name and pinned exactly by ET10 in `e-disposition-evidence.test.ts`; every other module, including every other E module, keeps the original rule.
 */
const E_FILE_WRITING_MODULES: readonly string[] = ["e-cli.ts"];
const E_FS_IMPORTING_MODULES: readonly string[] = ["e-cli.ts", "e-corpus.ts"];

void test("only the CLI writes files (and only the pinned-version reader reads package.json)", () => {
  for (const name of moduleFiles) {
    const text = code(read(name));
    const writes = /writeFileSync|writeFile\(|appendFileSync|mkdirSync|rmSync|unlinkSync|createWriteStream|renameSync/.test(text);
    assert.equal(writes, name === "cli.ts" || D_FILE_WRITING_MODULES.includes(name) || E_FILE_WRITING_MODULES.includes(name), `${name}: file writes ${writes ? "found" : "absent"}`);
    const importsFs = /from\s+"node:fs(?:\/promises)?"/.test(text);
    assert.equal(importsFs, name === "cli.ts" || name === "pinned-versions.ts" || D_FS_IMPORTING_MODULES.includes(name) || E_FS_IMPORTING_MODULES.includes(name), `${name}: node:fs import ${importsFs ? "found" : "absent"}`);
  }
});

void test("production behaviour is untouched by construction: the harness never assigns to a production namespace", () => {
  for (const name of moduleFiles) {
    assert.doesNotMatch(code(read(name)), /^\s*(?:geometry|intake|processingJobs|simplifyOperation|precisionOperation|precisionAdapter|inspection|translationCore|processingIr|projectDomain|assetSemantics|contracts)(?:\.[A-Za-z_]+)+\s*=[^=]/m, name);
  }
});

void test("the harness carries the not-golden and test-only statements in source", () => {
  assert.match(read("harness-version.ts"), /THIS IS NOT RSP-19 GOLDEN TRANSLATION CORPUS V1/);
  assert.match(read("harness-version.ts"), /TEST-ONLY PARAMETER GRID: NOT PRODUCT High\/Medium\/Coarse OR Conservative\/Balanced\/Aggressive NUMBERS; NO DEFAULT; NO RECOMMENDATION/);
});
