/**
 * RSP-6G-A: the ONE place the calibration harness reaches the built RetroStage
 * packages.
 *
 * WHY RELATIVE `dist` PATHS (RSP-6G-A placement evidence): the repository root
 * has no `node_modules/@retrostage-prep/*` links (pnpm links workspace
 * packages only inside the packages that declare them), and adding a
 * root-level workspace dependency would change `package.json` and
 * `pnpm-lock.yaml`, both out of scope. Each package publishes
 * `main: dist/index.js` / `types: dist/index.d.ts`, so this module imports those
 * built entry points by relative path. Node resolves the transitive imports of
 * every `dist` file from that package's own `node_modules`, so nothing else
 * changes.
 *
 * BUILD ORDERING: `pnpm run validate` runs `build:packages` BEFORE `typecheck`,
 * `lint` and `test`, so these built entry points exist whenever the harness is
 * type-checked, linted or tested by the canonical workflow. A standalone
 * `pnpm run typecheck` / `lint` / `geometry:calibrate` on a clean checkout needs
 * `pnpm run build:packages` first, exactly like every package that imports a
 * sibling package (each already resolves siblings through their `dist`).
 *
 * The harness is a measurement tool: it never edits, wraps or re-implements any
 * production module, and it must speak the SAME recipe vocabulary as the real
 * parsers. It therefore also imports the small operation-definition constant
 * modules by their built path (they are deliberately not re-exported from the
 * intake package index, see that index).
 */
export * as contracts from "../../packages/contracts/dist/index.js";
export * as projectDomain from "../../packages/project-domain/dist/index.js";
export * as translationCore from "../../packages/translation-core/dist/index.js";
export * as processingIr from "../../packages/processing-ir/dist/index.js";
export * as assetSemantics from "../../packages/asset-semantics/dist/index.js";
export * as inspection from "../../packages/inspection/dist/index.js";
export * as processingJobs from "../../packages/processing-jobs/dist/index.js";
export * as geometry from "../../packages/geometry/dist/index.js";
export * as intake from "../../packages/intake/dist/index.js";
export * as simplifyOperation from "../../packages/intake/dist/geometry-candidate-operation-definition.js";
export * as precisionOperation from "../../packages/intake/dist/geometry-precision-operation-definition.js";
export * as precisionAdapter from "../../packages/intake/dist/geometry-precision-adapter.js";
// RSP-6G-B: the two new operation-definition constant modules, by built path only (like the three above).
export * as cleanupOperation from "../../packages/intake/dist/asset-safe-cleanup-operation-definition.js";
export * as attributeOperation from "../../packages/intake/dist/geometry-attribute-operation-definition.js";
// RSP-6G-D: the two deep-analysis triangle budgets are exported by the job module only (not by the intake index); read from the built module so the harness never copies a product value.
export * as gltfTransformJobModule from "../../packages/intake/dist/gltf-transform-job.js";
// RSP-6G-E CORR1: the support-only real D-chain fixture (D resolution -> DF-1 target -> actual resolved recipe -> strict parsed intent -> real worker), compiled with the intake package and read from its built path like the modules above.
export * as catalogChainFixture from "../../packages/intake/dist/geometry-policy-catalog-chain-fixture.js";
