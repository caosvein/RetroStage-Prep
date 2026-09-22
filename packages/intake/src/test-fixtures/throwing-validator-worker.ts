/**
 * CORR1's validator-admission-gate correction (2026-09-19) test fixture:
 * deliberately throws synchronously at module load, simulating a genuine
 * uncaught worker-thread exception (the Worker's native "error" event
 * path) -- the ONLY realistic way `startGltfValidatorJob` normalizes to a
 * `FAILED` `ValidatorJobOutcome` (see `validator-job.test.ts`'s own doc
 * comment on the test that uses this fixture for the full rationale: the
 * real `validator-worker.ts` wraps every `validateBytes()` call in its
 * own try/catch, so malformed/hostile glTF *content* always folds into a
 * `SUCCEEDED` outcome with an error-severity diagnostic instead of a
 * job-level `FAILED`).
 *
 * Mirrors `@retrostage-prep/processing-jobs`'s own
 * `test-fixtures/throwing-worker.ts` (RSP-2D #12) -- the same technique,
 * applied to the `"gltf-validator"` trusted entrypoint name specifically
 * so `startGltfValidatorJob`'s own FAILED-outcome normalization can be
 * exercised through a real worker-thread crash, never mocked.
 */
throw new Error("CORR1 validator-admission-gate fixture: deliberate uncaught worker exception.");
