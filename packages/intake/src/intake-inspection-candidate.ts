/**
 * RSP-5 prompt §6 step 7 ("`IntakeInspectionCandidate` orchestration"):
 * the single governed entry point that ties every earlier intake stage
 * together for one candidate root file -- preflight, resource-graph
 * resolution, the Khronos-validator worker job, the glTF-Transform
 * structural-inspection worker job, and `assembleInspectionResult` -- and
 * produces exactly one typed, terminal `IntakeInspectionCandidateOutcome`.
 *
 * SEQUENCING: the validator job and the glTF-Transform job run on ONE
 * shared `ProcessingJobRunner`, SEQUENTIALLY (validator first, then
 * glTF-Transform) -- never concurrently. This is not an arbitrary choice:
 * `ProcessingJobRunner` is a single-active-job runner by construction
 * (RSP-2D) -- `startJob()` throws synchronously if called while a job is
 * still active, including while a prior job's Worker thread is merely in
 * the process of exiting -- so this orchestration awaits each job's
 * `outcome` in full (through physical Worker exit) before starting the
 * next. This also matches Source 03's "at most one physically live
 * processing worker" boundary at the one-runner-per-candidate level.
 * glTF-Transform's start is additionally CONDITIONAL, not merely
 * sequential: it is only ever started once the validator job's own
 * `outcome` has been checked and found admissible -- see "CORR1's
 * validator-admission-gate correction" below.
 *
 * FAIL-VISIBLE, NEVER FAIL-SILENT: five situations end this candidate's
 * own pipeline before a full two-worker inspection ever completes. Four
 * of them are checked BEFORE the Khronos Validator ever receives this
 * source's bytes at all; the fifth is checked AFTER the Khronos
 * Validator has run but BEFORE glTF-Transform ever receives them --
 *  - preflight itself does not admit the root file (`BLOCKED_PREFLIGHT`:
 *    there is no parsed JSON to build anything from at all, OR --
 *    CORR1 blockers #1/#2, 2026-09-18 -- the parsed root JSON names an
 *    unsupported/unknown/decoder-dependent extension in
 *    `extensionsRequired`, which now fails closed at preflight time,
 *    before either worker job, `ProcessingJobRunner`, or even resource-
 *    graph resolution exists -- see `preflight.ts`'s own
 *    `checkRequiredExtensionCapability` doc comment for why this is
 *    where blocker #2's "detect before Khronos validation / before any
 *    glTF-Transform Document construction" requirement is enforced, and
 *    why it is structurally, not just behaviorally, a zero-call proof);
 *  - CORR1-A: `resolveGltfResourceGraph` classified at least one declared
 *    `buffers`/`images` reference as an unsafe/hostile reference --
 *    traversal, an absolute/drive-relative/UNC path, an unsupported
 *    scheme, malformed percent-encoding, a NUL/control character, or a
 *    symlink/junction containment escape (`BLOCKED_UNSAFE_REFERENCE`).
 *    This is a HARD, candidate-level stop, checked immediately after
 *    resource-graph resolution and before the root is even read again,
 *    let alone before `ProcessingJobRunner`/either worker job is
 *    constructed -- a hostile reference is never merely recorded as
 *    evidence inside an otherwise-`INSPECTED` result (an earlier
 *    implementation pass did exactly that; CORR1-A corrected it). A
 *    merely MISSING resource, or a mundane RESOURCE_BUDGET/
 *    MALFORMED_RESOURCE block (an oversized/malformed `data:` URI, an
 *    over-budget or non-regular-file external resource), is NOT an unsafe
 *    reference and does not trigger this stop -- see
 *    `resource-graph.ts`'s `BlockedReferenceCategory`;
 *  - CORR1-E: a declared external resource or the root file itself
 *    changed (mtime/size) between an initial stat and a final stat taken
 *    around its own read (`SOURCE_CHANGED_DURING_INTAKE`) -- RSP-5 prompt
 *    §11's "coherent snapshot protocol"; see this outcome variant's own
 *    doc comment;
 *  - CORR1's validator-admission-gate correction (2026-09-19,
 *    `state: "BLOCKED_VALIDATION"`): checked immediately after the
 *    Khronos Validator job's own `outcome` resolves, strictly before
 *    `startGltfTransformJob` is ever called -- glTF-Transform is never
 *    started, and no glTF-Transform Document is ever constructed, for a
 *    source whose validator job did not reach `SUCCEEDED` (`FAILED`/
 *    `TIMED_OUT`; a validator worker's own read/parse/malformed-result
 *    failure already folds into `SUCCEEDED` with an error-severity
 *    diagnostic by `startGltfValidatorJob`'s own design -- see
 *    `validator-job.ts`'s own doc comment -- so this branch only ever
 *    fires for a genuine job-level failure or timeout) OR whose
 *    normalized report (via `validator-translation.ts`'s
 *    `translateValidatorReport`, this module's existing deterministic
 *    severity policy, left UNCHANGED by this correction) contains one or
 *    more `"error"`-severity diagnostics. See `ValidationBlockReason`'s
 *    own doc comment for the two ways this can fire. There is
 *    deliberately NO third, "recoverable class of validator error"
 *    branch here: no such class is defined anywhere in this codebase,
 *    and this correction does not invent one merely to let a source with
 *    blocking validator errors continue past admission -- every
 *    error-severity diagnostic blocks, unconditionally (RSP-5 prompt
 *    Part I §16-17: "validator errors block accepted full intake unless
 *    an explicitly admitted recoverable class exists"). A warning/info-
 *    only validator report is NOT blocked here -- per §17's existing
 *    deterministic warning policy, glTF-Transform still runs for those,
 *    exactly as it always has. This supersedes the OLDER ordering
 *    (previously documented in the "Every other job-level failure mode"
 *    paragraph and the CORR1 blocker #5 paragraph below, both
 *    2026-09-18), under which `startGltfTransformJob` ran
 *    unconditionally, immediately after the validator job's own
 *    `outcome` resolved, regardless of what that outcome was, purely to
 *    "gather maximum evidence." That unconditional ordering was itself a
 *    security-order defect: glTF-Transform's Document construction is a
 *    materially larger, more deeply untrusted-input-facing attack
 *    surface than the Khronos Validator alone (RSP-5 prompt Part I
 *    §16-17's own ordering: "glTF-Transform Document construction may
 *    occur only after validation admission passes"), and running it
 *    against a source the Validator has already rejected -- even solely
 *    to collect additional diagnostic evidence from it -- processes an
 *    inadmissible source's bytes with that larger surface before
 *    admission, which is exactly the ordering §16-17 prohibits; or
 *  - the caller cancels the candidate (`CANCELLED`), including a
 *    cancellation that arrives while the validator or glTF-Transform job
 *    is itself already terminating as `CANCELLED`.
 * Because of the validator-admission gate above, the validator job can
 * no longer itself ever contribute an `IntakeInspectionJobFailure` entry:
 * by the time `jobFailures` is computed below, `validatorOutcome.state`
 * is always `"SUCCEEDED"` with zero blocking error-severity diagnostics
 * (the gate above already returned `BLOCKED_VALIDATION` otherwise) --
 * `IntakeInspectionJobFailure.job` is narrowed to `"gltf-transform"`
 * accordingly (see that type's own doc comment). Every remaining
 * glTF-Transform-only failure mode (`FAILED`/`TIMED_OUT`/`READ_FAILED`/
 * `BLOCKED_MISSING_REQUIRED_EXTENSION`/`MALFORMED_WORKER_RESULT`) is a
 * SIXTH candidate-level terminal outcome, `state: "INSPECTION_JOB_UNSUCCESSFUL"`
 * (CORR1's candidate-terminal-semantics correction, 2026-09-18,
 * superseding CORR1 blocker #5's design below -- deliberately NOT reusing
 * the "blocker #1/#2" numbering above, which names a different, earlier
 * 2026-09-18 correction in this same file) -- the candidate's own honest
 * outer state, never `"INSPECTED"`, whenever glTF-Transform did not
 * reach `INSPECTED` for a source that DID already pass the validator-
 * admission gate above. `jobFailures` names which non-success state
 * glTF-Transform ended in. The same `assembleInspectionResult` call this
 * candidate always ran for an admitted source is still run
 * unconditionally after glTF-Transform's own `outcome` resolves
 * (regardless of what that outcome was) and attached as `partialResult`:
 * a complete-OR-honestly-degraded `InspectionResult` carrying whatever
 * partial diagnostic/evidence data glTF-Transform did produce before
 * failing, if any, with `InspectionResult.structuralInspectionComplete`
 * (see that field's own doc comment, `inspection-result.ts`) still
 * `false` for a `gltf-transform` job failure -- but
 * `structuralInspectionComplete` being `false`, and `partialResult`
 * itself, are now supporting evidence ATTACHED TO an honestly-named
 * `INSPECTION_JOB_UNSUCCESSFUL` outcome, never the sole signal
 * substituting for the outer `state` while that outer state stays
 * `"INSPECTED"`. `contentSelectionIdentities` is deliberately NOT
 * computed for `INSPECTION_JOB_UNSUCCESSFUL` (unlike `INSPECTED`): those
 * identities exist for RSP-6/translation-planning purposes (explicitly
 * out of scope for this correction), and computing them over
 * admittedly-unsuccessful, possibly-partial evidence would overstate
 * confidence in data this very outcome is declaring unsuccessful.
 *
 * CORR1 blocker #5 (2026-09-18, now superseded by the candidate-terminal-
 * semantics correction above, which is itself now further narrowed by
 * the validator-admission-gate correction above -- a validator-side
 * failure was already removed from `INSPECTION_JOB_UNSUCCESSFUL`'s scope
 * entirely by that later correction, not merely re-labeled): the earlier
 * design kept the candidate's outer `state` as `"INSPECTED"` for every
 * job-level failure mode, validator included, and relied entirely on
 * `structuralInspectionComplete: false`, several layers inside `result`,
 * as the sole "this was not fully successful" signal. A caller reading
 * only `outcome.state` -- a reasonable, common pattern for a
 * discriminated-union outcome type, and the exact pattern every other
 * variant in this same union is designed for -- could not tell a
 * genuinely successful inspection from a
 * `FAILED`/`TIMED_OUT`/`READ_FAILED`/`MALFORMED_WORKER_RESULT` job
 * outcome without also inspecting that nested field. `BLOCKED_MISSING_REQUIRED_EXTENSION`
 * specifically is now a defense-in-depth backstop only for the common
 * case (an unsupported/unknown/decoder-dependent REQUIRED extension
 * already fails the whole candidate closed at preflight time -- see this
 * doc comment's own `BLOCKED_PREFLIGHT` bullet above, CORR1 blockers
 * #1/#2); it still exists to catch a source whose required extension is
 * genuinely `SUPPORTED` per `extension-gate.ts`'s own classification but
 * that glTF-Transform's `registerExtensions([...])` list has, by a
 * future hand-edit, drifted out of lockstep with (see
 * `extension-gate.ts`'s own doc comment for that hand-kept invariant) --
 * a defense-in-depth scenario, not the primary path; when it does occur,
 * it is now one of the `jobFailures` reasons `INSPECTION_JOB_UNSUCCESSFUL`
 * reports, exactly like any other gltf-transform job failure.
 */

import { stat } from "node:fs/promises";
import { dirname } from "node:path";

import { createInspectionDiagnostic, type InspectionDiagnostic, type InspectionResult } from "@retrostage-prep/inspection";
import type { ContentSelectionIdentity } from "@retrostage-prep/contracts";
import {
  ProcessIsolatedJobRunner,
  ProcessingJobRunner,
  type ProcessingJobFailureInfo,
  type ProcessingJobProgressEvent,
} from "@retrostage-prep/processing-jobs";

import { assembleInspectionResult } from "./inspection-assembly.ts";
import { computeInspectionContentSelectionIdentities } from "./content-selection-identity.ts";
import {
  resolveGltfResourceGraph,
  type ResourceChangeEvidence,
  type UnsafeReferenceEvidence,
} from "./resource-graph.ts";
import { createIntakeTrustedWorkerEntrypoints, startGltfValidatorJob, type ValidatorJobOutcome } from "./validator-job.ts";
import {
  DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE,
  DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET,
  startGltfTransformJob,
  type GltfTransformInspection,
  type GltfTransformJobOutcome,
} from "./gltf-transform-job.ts";
import type { GeometryAnalysisBudgetWire, GltfTransformWorkerPayload, PrimitiveGeometrySemanticsEntry } from "./gltf-transform-worker-protocol.ts";
import type { IntakePreflightBudget, IntakePreflightResult, PreflightBlocked } from "./preflight.ts";
import { DEFAULT_INTAKE_PREFLIGHT_BUDGET, preflightSource } from "./preflight.ts";
import { hashBuffer } from "./content-hash.ts";
import { IntakeReadError, readBoundedFile } from "./bounded-read.ts";
import { createLargeSourceTrustedProcessEntrypoints, startLargeSourcePreflightJob } from "./large-source-job.ts";

export interface StartIntakeInspectionCandidateInput {
  readonly rootFilePath: string;
  readonly preflightBudget?: IntakePreflightBudget;
  /** Per-resource byte budget for external/data URI resources in either GLB or glTF. */
  readonly resolvedResourceBytesBudget?: number;
  readonly totalResolvedResourceBytesBudget?: number;
  readonly maxDeclaredResourceReferences?: number;
  readonly validatorTimeoutMs?: number;
  readonly gltfTransformTimeoutMs?: number;
  /**
   * RSP-6A CORR1: the execution-safety budget for the bounded, per-
   * primitive deep geometry-topology/orientation scan
   * `gltf-transform-job.ts`'s worker now runs as part of ordinary
   * structural inspection. Optional -- when omitted, this candidate
   * applies `gltf-transform-job.ts`'s own
   * `DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET` (see that constant's
   * own doc comment for why this is an execution-safety bound, never a
   * supported-asset maximum). Mirrors `gltfTransformTimeoutMs`'s own
   * optional-override-with-owned-default pattern immediately above.
   *
   * RSP-6A CORR2 (blocker E): this budget now also carries a required
   * SOURCE-LEVEL cumulative field
   * (`maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource`),
   * defaulted from `gltf-transform-job.ts`'s
   * `DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE`
   * under the same omitted-means-default rule, so a caller overriding one
   * field must supply both.
   */
  readonly geometryAnalysisBudget?: GeometryAnalysisBudgetWire;
  /**
   * RSP-5 large-source route: when `true`, a standalone `.gltf` root
   * rejected ONLY for exceeding the ordinary `preflightBudget.maxRootJsonBytes`
   * ceiling (`RSP5-INTAKE-PREFLIGHT-009`) is retried through a bounded,
   * disposable, process-isolated admission job (see large-source-job.ts)
   * instead of being rejected outright -- fixing the real-world case of a
   * large-but-legitimate `.gltf` (e.g. the owner's reported
   * 87,135,103-byte source) without raising `maxRootJsonBytes` itself or
   * weakening any other admission gate. Defaults to `false`: existing
   * callers (and this module's own existing test suite) keep their
   * current, unchanged behavior unless they explicitly opt in. The real
   * production caller opts in -- see apps/desktop's own wiring and
   * docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md.
   */
  readonly allowLargeSourceRoute?: boolean;
  readonly largeSourceMaxRootJsonBytes?: number;
  readonly largeSourceTimeoutMs?: number;
  readonly largeSourceKillGracePeriodMs?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
  /**
   * CORR1-A test-observability hook, in the same spirit as {@link onProgress}:
   * called exactly once, synchronously before the corresponding worker job
   * actually starts, for each of the two worker jobs this candidate may run
   * ("validator" before {@link startGltfValidatorJob}, "gltf-transform"
   * before {@link startGltfTransformJob}). Never called at all when the
   * candidate resolves `BLOCKED_PREFLIGHT` or `BLOCKED_UNSAFE_REFERENCE` --
   * this is exactly what lets a test assert zero validator/glTF-Transform
   * invocation for a blocked candidate without mocking either job module.
   * Optional and side-effect-free from this module's own perspective (it
   * does not gate or alter behavior); production callers may simply omit
   * it.
   */
  readonly onWorkerJobStart?: (job: "validator" | "gltf-transform" | "large-source") => void;
  /**
   * CORR1-E test-observability hook, in the same spirit as
   * {@link onWorkerJobStart}: called, if provided, immediately after this
   * module's own bounded root snapshot read and BEFORE the
   * root-file snapshot-consistency final stat is taken. Lets a test
   * deterministically mutate the root file at exactly the window that
   * check is meant to detect, without any race/sleep-based timing.
   * Production callers omit it; it never alters production behavior.
   */
  readonly onRootBytesRead?: (rootFilePath: string) => Promise<void> | void;
  /**
   * CORR1-E test-observability hook: forwarded verbatim to
   * {@link resolveGltfResourceGraph}'s own `onResourceBytesRead` parameter
   * for both GLB and glTF. Production callers omit it.
   */
  readonly onResourceBytesRead?: (resolvedPath: string) => Promise<void> | void;
}

/**
 * Why {@link IntakeInspectionCandidateOutcome}'s `"BLOCKED_VALIDATION"`
 * variant fired -- see that variant's own doc comment, and this module's
 * own doc comment ("CORR1's validator-admission-gate correction"), for
 * the full rationale. Exactly one of two kinds, never both.
 */
export type ValidationBlockReason =
  | {
      /**
       * The Khronos Validator job itself did not reach `SUCCEEDED` -- a
       * genuine job-level `FAILED` or `TIMED_OUT` (see
       * `ValidatorJobOutcome`). A validator worker's own internal read/
       * parse/malformed-result failure is NOT reported this way -- by
       * `startGltfValidatorJob`'s own design it already folds into
       * `SUCCEEDED` with an error-severity diagnostic instead (see
       * `validator-job.ts`'s own doc comment), which this
       * `ValidationBlockReason`'s sibling `"BLOCKING_ERROR_DIAGNOSTICS"`
       * kind catches. A `CANCELLED` validator outcome never reaches
       * here either -- it resolves the whole candidate to
       * `state: "CANCELLED"` instead.
       */
      readonly kind: "JOB_UNSUCCESSFUL";
      readonly jobOutcomeState: "FAILED" | "TIMED_OUT";
    }
  | {
      /**
       * The Khronos Validator job reached `SUCCEEDED`, but its own
       * normalized report (`validator-translation.ts`'s
       * `translateValidatorReport`) contains one or more `"error"`-
       * severity diagnostics. No "recoverable class" of validator error
       * is defined anywhere in this codebase (RSP-5 prompt Part I
       * §16-17) -- every diagnostic in this list is unconditionally
       * blocking; nothing here is ever filtered down further before
       * being reported.
       */
      readonly kind: "BLOCKING_ERROR_DIAGNOSTICS";
      readonly blockingDiagnostics: readonly InspectionDiagnostic[];
    };

export type IntakeInspectionCandidateOutcome =
  | { readonly state: "BLOCKED_RESOURCE_GRAPH"; readonly diagnostics: readonly InspectionDiagnostic[] }
  | { readonly state: "INSPECTION_INCOMPLETE"; readonly diagnostics: readonly InspectionDiagnostic[]; readonly partialResult: InspectionResult }
  | {
      readonly state: "INSPECTED";
      readonly result: InspectionResult;
      /**
       * CORR1-B: the real RSP-4 `translation-core` selection-identity
       * authority (`computeContentSelectionIdentity` over `result`'s own
       * `SourceGraphHash`), one per logical item `result` discovered,
       * keyed by that item's own `InspectionStructuralLocator.value` -- see
       * `content-selection-identity.ts`'s own doc comment for the full
       * mapping and why this composition lives here rather than inside
       * `@retrostage-prep/inspection` itself. Never a second, independent
       * hash framework: every value here came from calling
       * `translation-core`'s own exports, not from re-deriving one.
       */
      readonly contentSelectionIdentities: ReadonlyMap<string, ContentSelectionIdentity>;
      /**
       * RSP-6A CORR1: real, buffer-backed RSP-6A geometry-semantics
       * evidence, one entry per triangle-family primitive, computed
       * INSIDE `gltf-transform-job.ts`'s own bounded worker_threads
       * execution (never here, never in the renderer) -- see
       * `gltf-transform-worker-protocol.ts`'s `PrimitiveGeometrySemanticsEntry`
       * doc comment. Deliberately NOT folded into `result`
       * (`InspectionResult`): `@retrostage-prep/inspection` must not
       * depend on `@retrostage-prep/geometry`'s types (RSP-6A addendum A
       * / this package's own layering), so this travels as a sibling
       * field instead, exactly like `contentSelectionIdentities` above.
       */
      readonly geometrySemantics: readonly PrimitiveGeometrySemanticsEntry[];
    }
  | {
      readonly state: "BLOCKED_PREFLIGHT";
      /** The non-admitted preflight branch's own `kind` (`BLOCKED_INVALID_SOURCE` | `BLOCKED_RESOURCE_BUDGET` | `BLOCKED_UNSUPPORTED_SOURCE_FEATURE` | `RESOURCE_MISSING`) -- never collapsed into one generic failure (matches `preflight.ts`'s own outcome-naming discipline). Also used for a CONTENT-level block from the RSP-5 large-source route (large-source-job.ts's own `PreflightBlocked` result) -- that route enforces the exact same content checks (structural budget, required-extension capability, JSON shape) as the ordinary path, so a content-level rejection from either route is reported identically here. */
      readonly preflightKind: Exclude<IntakePreflightResult["kind"], "ADMITTED_FOR_FULL_INSPECTION">;
      readonly diagnostics: readonly InspectionDiagnostic[];
    }
  | {
      /**
       * RSP-5 large-source route: the process-isolated admission job
       * itself did not reach a content decision at all -- a genuine
       * job-level `FAILED` or `TIMED_OUT` (see
       * `LargeSourcePreflightJobOutcome`, large-source-job.ts). Distinct
       * from `BLOCKED_PREFLIGHT`, which is a real, evaluated content
       * decision (bad JSON, unsupported extension, budget exceeded) --
       * this variant means no such decision was ever reached. The
       * candidate stops here, fail-closed: it NEVER falls back to
       * parsing this (already known to be oversized) root in-process as a
       * weaker, unisolated substitute.
       */
      readonly state: "BLOCKED_LARGE_SOURCE_JOB";
      readonly reason: "FAILED" | "TIMED_OUT";
      readonly diagnostics: readonly InspectionDiagnostic[];
    }
  | {
      /**
       * CORR1-A: at least one declared `buffers`/`images` reference failed
       * `resolveGltfResourceGraph`'s containment/scheme check (traversal,
       * absolute/drive-relative/UNC path, an unsupported scheme, malformed
       * percent-encoding, a NUL/control character, or a symlink/junction
       * escape). The candidate stops here, fail-closed, before the Khronos
       * Validator or glTF-Transform ever run -- it is never `INSPECTED`
       * with the violation merely recorded as evidence. See
       * `resource-graph.ts`'s `UnsafeReferenceEvidence`/`unsafeReferences`.
       */
      readonly state: "BLOCKED_UNSAFE_REFERENCE";
      readonly unsafeReferences: readonly UnsafeReferenceEvidence[];
      readonly diagnostics: readonly InspectionDiagnostic[];
    }
  | {
      /**
       * CORR1-E: RSP-5 prompt §11's "coherent snapshot protocol" step 5
       * ("reject if any resource changed during intake") and step 6
       * ("never publish a mixed-revision SourceGraphHash"). Resolves here,
       * fail-closed, before the Khronos Validator or glTF-Transform ever
       * run -- exactly like `BLOCKED_UNSAFE_REFERENCE` -- whenever either:
       *  - a declared `buffers`/`images` resource's resolved local file's
       *    mtime/size differed between the stat taken before
       *    `resolveGltfResourceGraph` read it and the stat taken
       *    immediately after (`changedResources` non-empty); or
       *  - the ROOT file itself changed between preflight's own initial
       *    stat (`PreflightAdmitted.rootMtimeMs`/`rootContainerBytes`) and
       *    a fresh stat taken immediately after this module's own full
       *    `readFile(input.rootFilePath)` for the worker payload's
       *    `rootBytes` (`changedResources` empty in this case -- `reason`
       *    alone describes it).
       * A merely MISSING or budget/malformed-blocked resource is not a
       * "changed" condition and does not trigger this stop.
       */
      readonly state: "SOURCE_CHANGED_DURING_INTAKE";
      readonly reason: string;
      readonly changedResources: readonly ResourceChangeEvidence[];
      readonly diagnostics: readonly InspectionDiagnostic[];
    }
  | {
      /**
       * CORR1's validator-admission-gate correction (2026-09-19): the
       * Khronos Validator did not admit this source for full inspection
       * -- either the validator job itself did not reach `SUCCEEDED`, or
       * it did but its own normalized report contains a blocking
       * `"error"`-severity diagnostic (see `reason`,
       * {@link ValidationBlockReason}). Resolves here, fail-closed,
       * strictly BEFORE `startGltfTransformJob` is ever called --
       * glTF-Transform never receives this source's bytes, and no
       * glTF-Transform Document is ever constructed for it. Unlike
       * `INSPECTION_JOB_UNSUCCESSFUL`, this variant carries no
       * `partialResult`: no glTF-Transform evidence was ever gathered to
       * begin with, so there is nothing partial to attach here --
       * `diagnostics` (the validator job's own full, bounded, normalized
       * diagnostics, per this module's existing deterministic severity
       * policy) is the complete evidence this outcome has to offer. See
       * this module's own doc comment ("CORR1's validator-admission-gate
       * correction") for the full rationale, including why this
       * supersedes the older "run both jobs unconditionally to gather
       * maximum evidence" ordering.
       */
      readonly state: "BLOCKED_VALIDATION";
      readonly reason: ValidationBlockReason;
      readonly diagnostics: readonly InspectionDiagnostic[];
    }
  | {
      /**
       * CORR1's candidate-terminal-semantics correction (2026-09-18,
       * further narrowed by the 2026-09-19 validator-admission-gate
       * correction): for a source that already passed the validator-
       * admission gate (see `BLOCKED_VALIDATION`), the glTF-Transform job
       * still did not reach `INSPECTED` -- see this module's own doc
       * comment ("Because of the validator-admission gate above...") for
       * the full rationale and why this supersedes the earlier CORR1
       * blocker #5 design (which kept `state: "INSPECTED"` for these same
       * cases). `partialResult` is always the
       * same complete-OR-honestly-degraded `InspectionResult`
       * `assembleInspectionResult` would have produced for an `INSPECTED`
       * outcome -- real, non-fabricated evidence from whichever job(s) DID
       * succeed -- attached here as supporting evidence, never as a
       * substitute for this honest outer `state`.
       */
      readonly state: "INSPECTION_JOB_UNSUCCESSFUL";
      /** Non-empty -- exactly one `"gltf-transform"` entry, since this variant is only ever returned when the glTF-Transform job (the only job that can still fail here -- see `IntakeInspectionJobFailure.job`'s own doc comment) did not reach `INSPECTED`. */
      readonly jobFailures: readonly IntakeInspectionJobFailure[];
      readonly diagnostics: readonly InspectionDiagnostic[];
      readonly partialResult: InspectionResult;
    }
  | { readonly state: "CANCELLED" };

/** Names which worker job failed to reach its successful terminal state, and which non-success state it ended in instead -- see `IntakeInspectionCandidateOutcome`'s own `"INSPECTION_JOB_UNSUCCESSFUL"` variant. */
export interface IntakeInspectionJobFailure {
  /**
   * Always `"gltf-transform"` -- narrowed from the earlier
   * `"validator" | "gltf-transform"` union by CORR1's validator-
   * admission-gate correction (2026-09-19): a validator job that did not
   * reach `SUCCEEDED`, or one that did but whose normalized report
   * contained a blocking error diagnostic, now resolves the whole
   * candidate to `state: "BLOCKED_VALIDATION"` before `jobFailures` is
   * ever computed (see this module's own doc comment) -- so, by
   * construction, a validator-side entry can never appear here any more.
   * Kept as an explicit labeled field, rather than dropped outright, so
   * this type's shape stays self-describing and stable if a future job
   * is ever added to this candidate's pipeline.
   */
  readonly job: "gltf-transform";
  /** The failed job's own non-success terminal state. Never `"SUCCEEDED"`/`"INSPECTED"`/`"CANCELLED"` -- a `"CANCELLED"` job outcome resolves the whole candidate to `state: "CANCELLED"` instead (see this module's own cancellation handling), never this variant. */
  readonly jobOutcomeState: "FAILED" | "TIMED_OUT" | "READ_FAILED" | "MALFORMED_WORKER_RESULT" | "BLOCKED_MISSING_REQUIRED_EXTENSION";
}

export interface IntakeInspectionCandidateHandle {
  readonly outcome: Promise<IntakeInspectionCandidateOutcome>;
  /** Requests cancellation. Idempotent; safe to call before the pipeline has started, between its two worker-job stages, or on an already-terminal candidate. */
  cancel(): void;
}

function validatorFailureDiagnostic(code: string, message: string): InspectionDiagnostic {
  return createInspectionDiagnostic({ severity: "error", code, message, source: "VALIDATOR" });
}

function gltfTransformFailureDiagnostic(code: string, message: string): InspectionDiagnostic {
  return createInspectionDiagnostic({ severity: "error", code, message, source: "GLTF_TRANSFORM" });
}

/**
 * RSP-5 large-source route: identifies a preflight block that is
 * SPECIFICALLY the ordinary path's root-JSON byte-size ceiling for a
 * standalone `.gltf` root (`RSP5-INTAKE-PREFLIGHT-009`, `preflight.ts`'s
 * `preflightSource` non-GLB branch) -- never any other
 * `BLOCKED_RESOURCE_BUDGET` reason (the container-size check, the GLB
 * JSON-chunk-size check, the structural-entry budget, or the
 * decoded-accessor budget all use their own distinct codes and are NOT
 * retried through the large-source route: routing a structural/decoded-
 * accessor-budget rejection through a higher byte-size ceiling would
 * admit a source that is oversized for a DIFFERENT reason this route
 * does not relax). This is a pure code match, not a heuristic -- the
 * SAME diagnostic code `preflightSource` itself emits for exactly this
 * one condition.
 *
 * EXPORTED (RSP-5 correction, 2026-09-22): `apps/desktop/src/main/
 * preview-snapshot-staging.ts` re-runs the ordinary, in-process
 * `preflightSource` a second time -- AFTER intake's own candidate
 * pipeline already reached `INSPECTED` -- to build the preview snapshot,
 * and needs this exact same predicate to decide whether ITS OWN
 * ordinary-preflight rejection should escalate to the large-source route
 * too. Before this correction, that module had no way to reach the
 * large-source route at all, so a source admitted via intake's
 * large-source escalation was rejected a second time at the preview-
 * staging step, using the ordinary path's own smaller ceiling -- see
 * that module's own doc comment and
 * docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md.
 */
export function isOversizedGltfRootJsonBlock(preflight: IntakePreflightResult): boolean {
  return (
    preflight.kind === "BLOCKED_RESOURCE_BUDGET" &&
    preflight.diagnostics.some((entry) => entry.diagnostic.code === "RSP5-INTAKE-PREFLIGHT-009")
  );
}

function largeSourceJobFailureDiagnostic(failure: ProcessingJobFailureInfo): InspectionDiagnostic {
  return createInspectionDiagnostic({
    severity: "error",
    code: `RSP5-INTAKE-LARGESOURCE:JOB_FAILED:${failure.code}`,
    message: failure.message,
    source: "PREFLIGHT",
  });
}

function largeSourceJobTimeoutDiagnostic(timeoutMs: number): InspectionDiagnostic {
  return createInspectionDiagnostic({
    severity: "error",
    code: "RSP5-INTAKE-LARGESOURCE:JOB_TIMED_OUT",
    message: `The process-isolated large-source admission job did not complete within ${String(timeoutMs)}ms and was terminated.`,
    source: "PREFLIGHT",
  });
}

function largeSourceBlockedDiagnostics(blocked: PreflightBlocked): readonly InspectionDiagnostic[] {
  return blocked.diagnostics.length > 0
    ? blocked.diagnostics
    : [
        createInspectionDiagnostic({
          severity: "error",
          code: `RSP5-INTAKE-LARGESOURCE:${blocked.kind}`,
          message: "The large-source route's own content checks blocked this source.",
          source: "PREFLIGHT",
        }),
      ];
}

/** Translates a completed (non-CANCELLED) `ValidatorJobOutcome` into the diagnostics `assembleInspectionResult` expects. Never throws -- every outcome state maps to a diagnostics array, possibly empty. */
function validatorDiagnosticsFromOutcome(outcome: Exclude<ValidatorJobOutcome, { state: "CANCELLED" }>): readonly InspectionDiagnostic[] {
  switch (outcome.state) {
    case "SUCCEEDED":
      return outcome.diagnostics;
    case "FAILED":
      return [validatorFailureDiagnostic(`GLTF_VALIDATOR:JOB_FAILED:${outcome.failure.code}`, outcome.failure.message)];
    case "TIMED_OUT":
      return [
        validatorFailureDiagnostic(
          "GLTF_VALIDATOR:JOB_TIMED_OUT",
          `The Khronos glTF Validator job did not complete within ${String(outcome.timeoutMs)}ms and was terminated.`,
        ),
      ];
  }
}

/** Translates a completed (non-CANCELLED) `GltfTransformJobOutcome` into an optional inspection plus diagnostics. Never throws. */
function gltfTransformDataFromOutcome(outcome: Exclude<GltfTransformJobOutcome, { state: "CANCELLED" }>): {
  readonly inspection: GltfTransformInspection | undefined;
  readonly diagnostics: readonly InspectionDiagnostic[];
} {
  switch (outcome.state) {
    case "INSPECTED":
      return { inspection: outcome.inspection, diagnostics: outcome.diagnostics };
    case "BLOCKED_MISSING_REQUIRED_EXTENSION":
    case "READ_FAILED":
    case "MALFORMED_WORKER_RESULT":
      return { inspection: undefined, diagnostics: outcome.diagnostics };
    case "FAILED":
      return {
        inspection: undefined,
        diagnostics: [gltfTransformFailureDiagnostic(`GLTF_TRANSFORM:JOB_FAILED:${outcome.failure.code}`, outcome.failure.message)],
      };
    case "TIMED_OUT":
      return {
        inspection: undefined,
        diagnostics: [
          gltfTransformFailureDiagnostic(
            "GLTF_TRANSFORM:JOB_TIMED_OUT",
            `The glTF-Transform structural-inspection job did not complete within ${String(outcome.timeoutMs)}ms and was terminated.`,
          ),
        ],
      };
  }
}

/**
 * RSP-6A CORR2 (gap 2): binds each worker-produced geometry-semantics
 * entry to the governed RSP-4 `ContentSelectionIdentity` this
 * composition boundary computes over the fully assembled
 * `InspectionResult` (see `content-selection-identity.ts`'s own doc
 * comment for why that computation cannot happen any earlier -- it needs
 * the whole `InspectionResult`, which does not exist yet when
 * `gltf-transform-worker.ts` runs `buildPrimitiveGeometrySemantics`).
 * Looks up the SAME map, by the exact same `InspectionStructuralLocator.value`
 * string both `identities` and `entry.primitiveLocatorValue` already use
 * -- never a new hash or selector. `GeometrySemanticReport` is otherwise
 * returned exactly as the worker produced it; this is immutable
 * enrichment only, never a redesign of that report shape. A primitive
 * whose locator is, for some reason, absent from `identities` (never
 * expected in practice -- every triangle-family primitive
 * `packages/geometry` analyzed was necessarily also walked by
 * `computeInspectionContentSelectionIdentities`) is returned unchanged
 * rather than fabricating a value.
 */
function bindContentSelectionIdentityToGeometrySemantics(
  entries: readonly PrimitiveGeometrySemanticsEntry[],
  identities: ReadonlyMap<string, ContentSelectionIdentity>,
): readonly PrimitiveGeometrySemanticsEntry[] {
  return entries.map((entry) => {
    const identityValue = identities.get(entry.primitiveLocatorValue);
    if (identityValue === undefined) {
      return entry;
    }
    return {
      ...entry,
      report: {
        ...entry.report,
        identity: { ...entry.report.identity, contentSelectionIdentityValue: identityValue },
      },
    };
  });
}

/**
 * Starts one intake inspection candidate for `input.rootFilePath`. Never
 * throws for an expected admission/parse/job failure mode -- every such
 * case resolves the returned handle's `outcome` to a typed terminal state
 * (see this module's doc comment).
 */
export function startIntakeInspectionCandidate(input: StartIntakeInspectionCandidateInput): IntakeInspectionCandidateHandle {
  let cancelRequested = false;
  let activeJob: { cancel(): void } | undefined;

  const cancel = (): void => {
    cancelRequested = true;
    activeJob?.cancel();
  };

  const outcome = (async (): Promise<IntakeInspectionCandidateOutcome> => {
    let preflight = await preflightSource(input.rootFilePath, input.preflightBudget);
    if (cancelRequested) {
      return { state: "CANCELLED" };
    }
    // RSP-5 large-source route: retried ONLY for the exact ordinary-path
    // rejection this route exists to fix (see isOversizedGltfRootJsonBlock's
    // own doc comment) and ONLY when the caller has explicitly opted in.
    // Never entered for any other BLOCKED_* reason -- every other
    // admission gate keeps rejecting exactly as it always has.
    if (input.allowLargeSourceRoute === true && isOversizedGltfRootJsonBlock(preflight)) {
      input.onWorkerJobStart?.("large-source");
      const processRunner = new ProcessIsolatedJobRunner(createLargeSourceTrustedProcessEntrypoints());
      const largeSourceHandle = startLargeSourcePreflightJob({
        runner: processRunner,
        rootFilePath: input.rootFilePath,
        preflightBudget: input.preflightBudget ?? DEFAULT_INTAKE_PREFLIGHT_BUDGET,
        ...(input.largeSourceMaxRootJsonBytes !== undefined ? { maxLargeRootJsonBytes: input.largeSourceMaxRootJsonBytes } : {}),
        ...(input.largeSourceTimeoutMs !== undefined ? { timeoutMs: input.largeSourceTimeoutMs } : {}),
        ...(input.largeSourceKillGracePeriodMs !== undefined ? { killGracePeriodMs: input.largeSourceKillGracePeriodMs } : {}),
        ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
      });
      activeJob = largeSourceHandle;
      const largeSourceOutcome = await largeSourceHandle.outcome;
      activeJob = undefined;
      if (cancelRequested || largeSourceOutcome.state === "CANCELLED") {
        return { state: "CANCELLED" };
      }
      if (largeSourceOutcome.state === "ADMITTED") {
        // Adopt the isolated job's own admitted result: from this point
        // onward the candidate proceeds through the EXACT SAME pipeline
        // (resource-graph resolution, validator job, gltf-transform job)
        // any ordinarily-admitted source would -- no special-cased, weaker
        // path for a large source past this point.
        preflight = largeSourceOutcome.preflight;
      } else if (largeSourceOutcome.state === "BLOCKED") {
        return {
          state: "BLOCKED_PREFLIGHT",
          preflightKind: largeSourceOutcome.blocked.kind,
          diagnostics: largeSourceBlockedDiagnostics(largeSourceOutcome.blocked),
        };
      } else {
        // FAILED or TIMED_OUT at the job-isolation level itself: never
        // silently fall back to an in-process parse of this
        // already-known-oversized root as a weaker, unisolated substitute
        // -- fail the whole candidate closed instead.
        return {
          state: "BLOCKED_LARGE_SOURCE_JOB",
          reason: largeSourceOutcome.state,
          diagnostics:
            largeSourceOutcome.state === "FAILED"
              ? [largeSourceJobFailureDiagnostic(largeSourceOutcome.failure)]
              : [largeSourceJobTimeoutDiagnostic(largeSourceOutcome.timeoutMs)],
        };
      }
    }
    if (preflight.kind !== "ADMITTED_FOR_FULL_INSPECTION") {
      return { state: "BLOCKED_PREFLIGHT", preflightKind: preflight.kind, diagnostics: preflight.diagnostics };
    }

    const isGlb = preflight.detectedFormat === "GLB";
    const rootBytes = await readBoundedFile(input.rootFilePath, preflight.rootContainerBytes, () => cancelRequested);
    const jsonBytes = isGlb ? rootBytes.subarray(20, 20 + preflight.rootJsonBytes) : rootBytes;
    if (hashBuffer(jsonBytes) !== preflight.rootJsonHash) {
      return { state: "SOURCE_CHANGED_DURING_INTAKE", reason: "Root JSON bytes changed after preflight.", changedResources: [], diagnostics: [] };
    }
    await input.onRootBytesRead?.(input.rootFilePath);
    const resourceGraph = await resolveGltfResourceGraph(
          preflight.gltfJson,
          input.rootFilePath,
          dirname(input.rootFilePath),
          input.resolvedResourceBytesBudget,
          input.onResourceBytesRead,
          {
            rootContentHash: hashBuffer(rootBytes),
            ...(input.totalResolvedResourceBytesBudget !== undefined ? { maxTotalResolvedBytes: input.totalResolvedResourceBytesBudget } : {}),
            ...(input.maxDeclaredResourceReferences !== undefined ? { maxDeclaredReferences: input.maxDeclaredResourceReferences } : {}),
            cancelled: () => cancelRequested,
          },
        );
    if (cancelRequested) {
      return { state: "CANCELLED" };
    }
    // CORR1-A: fail the whole candidate closed here, before the root is
    // even read again and long before either worker job/runner exists --
    // a hostile/unsafe reference must never reach full validator/
    // glTF-Transform inspection, not even as an "INSPECTED with blocked
    // evidence" result.
    if (resourceGraph.unsafeReferences.length > 0) {
      return { state: "BLOCKED_UNSAFE_REFERENCE", unsafeReferences: resourceGraph.unsafeReferences, diagnostics: resourceGraph.diagnostics };
    }
    // CORR1-E: snapshot-protocol step 5 for declared external resources --
    // see resource-graph.ts's own ResourceChangeEvidence doc comment.
    if (resourceGraph.changedDuringIntake.length > 0) {
      return {
        state: "SOURCE_CHANGED_DURING_INTAKE",
        reason: `${String(resourceGraph.changedDuringIntake.length)} declared resource(s) changed while intake was reading them.`,
        changedResources: resourceGraph.changedDuringIntake,
        diagnostics: resourceGraph.diagnostics,
      };
    }

    if (resourceGraph.resourceSummaries.some((entry) => entry.status !== "RESOLVED")) {
      return { state: "BLOCKED_RESOURCE_GRAPH", diagnostics: [...resourceGraph.diagnostics, createInspectionDiagnostic({
        severity: "error", code: "RSP5-INTAKE:UNRESOLVED_RESOURCES", message: "Every declared resource must resolve within budget before full inspection.", source: "RESOURCE_GRAPH",
      })] };
    }
    // CORR1-E: snapshot-protocol steps 4/5/6 for the ROOT file itself --
    // this is the second, full read of `input.rootFilePath` (the first was
    // preflight's own bounded read); compare a fresh stat taken right now
    // against preflight's own initial evidence (`rootMtimeMs`/
    // `rootContainerBytes`) so a root file that changed between preflight
    // admission and this full read is never silently treated as if
    // `rootBytes` and the already-parsed `preflight.gltfJson` still agree.
    let rootFinalStats;
    try {
      rootFinalStats = await stat(input.rootFilePath);
    } catch {
      return {
        state: "SOURCE_CHANGED_DURING_INTAKE",
        reason: "the root file became unreadable immediately after being read in full (removed or replaced while intake was reading it).",
        changedResources: [],
        diagnostics: [],
      };
    }
    if (rootFinalStats.mtimeMs !== preflight.rootMtimeMs || rootFinalStats.size !== preflight.rootContainerBytes) {
      return {
        state: "SOURCE_CHANGED_DURING_INTAKE",
        reason: `the root file's modification time or size changed while intake was reading it (observed ${String(preflight.rootContainerBytes)} bytes at mtimeMs ${String(preflight.rootMtimeMs)} at admission, ${String(rootFinalStats.size)} bytes at mtimeMs ${String(rootFinalStats.mtimeMs)} immediately after the full read).`,
        changedResources: [],
        diagnostics: [],
      };
    }
    const resourceMap: Readonly<Record<string, Uint8Array>> = Object.fromEntries(resourceGraph.resourceBytesByDeclaredUri);

    const runner = new ProcessingJobRunner(createIntakeTrustedWorkerEntrypoints());

    input.onWorkerJobStart?.("validator");
    const validatorHandle = startGltfValidatorJob({
      runner,
      rootBytes,
      format: isGlb ? "glb" : "gltf",
      uri: input.rootFilePath,
      resourceMap,
      ...(input.validatorTimeoutMs !== undefined ? { timeoutMs: input.validatorTimeoutMs } : {}),
      ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
    });
    activeJob = validatorHandle;
    const validatorOutcome = await validatorHandle.outcome;
    activeJob = undefined;
    if (cancelRequested || validatorOutcome.state === "CANCELLED") {
      return { state: "CANCELLED" };
    }
    const validatorDiagnostics = validatorDiagnosticsFromOutcome(validatorOutcome);

    // CORR1's validator-admission-gate correction (2026-09-19): glTF-
    // Transform must never receive this source's bytes until the Khronos
    // Validator job has both (a) reached SUCCEEDED itself, and (b)
    // produced a normalized report with zero blocking "error"-severity
    // diagnostics -- see this module's own doc comment
    // ("CORR1's validator-admission-gate correction") and
    // `ValidationBlockReason`'s own doc comment for the full rationale.
    // Deliberately no "recoverable class" escape hatch: none is defined
    // anywhere in this codebase, and none is invented here merely to let
    // an otherwise-blocking source continue past this gate.
    if (validatorOutcome.state !== "SUCCEEDED") {
      return {
        state: "BLOCKED_VALIDATION",
        reason: { kind: "JOB_UNSUCCESSFUL", jobOutcomeState: validatorOutcome.state },
        diagnostics: validatorDiagnostics,
      };
    }
    const blockingValidatorDiagnostics = validatorDiagnostics.filter((entry) => entry.diagnostic.severity === "error");
    if (blockingValidatorDiagnostics.length > 0) {
      return {
        state: "BLOCKED_VALIDATION",
        reason: { kind: "BLOCKING_ERROR_DIAGNOSTICS", blockingDiagnostics: blockingValidatorDiagnostics },
        diagnostics: validatorDiagnostics,
      };
    }

    // RSP-6A CORR1: always populated -- see StartIntakeInspectionCandidateInput.geometryAnalysisBudget's own doc comment.
    const geometryAnalysisBudget: GeometryAnalysisBudgetWire =
      input.geometryAnalysisBudget ?? {
        maxTriangleCountForDeepTopologyAnalysis: DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET,
        maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE,
      };
    const gltfTransformPayload: GltfTransformWorkerPayload = isGlb
      ? { format: "glb", sourceGraphHash: resourceGraph.sourceGraphHash, glbBytes: rootBytes, gltfJson: preflight.gltfJson, resourceMap, geometryAnalysisBudget }
      : { format: "gltf", sourceGraphHash: resourceGraph.sourceGraphHash, gltfJson: preflight.gltfJson, resourceMap, geometryAnalysisBudget };

    input.onWorkerJobStart?.("gltf-transform");
    const gltfTransformHandle = startGltfTransformJob({
      runner,
      payload: gltfTransformPayload,
      ...(input.gltfTransformTimeoutMs !== undefined ? { timeoutMs: input.gltfTransformTimeoutMs } : {}),
      ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
    });
    activeJob = gltfTransformHandle;
    const gltfTransformOutcome = await gltfTransformHandle.outcome;
    activeJob = undefined;
    if (cancelRequested || gltfTransformOutcome.state === "CANCELLED") {
      return { state: "CANCELLED" };
    }
    const { inspection, diagnostics: gltfTransformDiagnostics } = gltfTransformDataFromOutcome(gltfTransformOutcome);

    // CORR1's candidate-terminal-semantics correction (2026-09-18),
    // narrowed by the 2026-09-19 validator-admission-gate correction:
    // collect whether the ONLY job that can still fail at this point --
    // glTF-Transform -- did not reach its successful terminal state.
    // `validatorOutcome.state` is unconditionally `"SUCCEEDED"` with zero
    // blocking error diagnostics here (the gate above already returned
    // `BLOCKED_VALIDATION` otherwise), so it is deliberately NOT
    // re-checked -- doing so would be dead code, and would silently
    // reintroduce the possibility of a `job: "validator"` entry that
    // `IntakeInspectionJobFailure.job`'s own narrowed type declares can
    // never occur.
    const jobFailures: IntakeInspectionJobFailure[] = [];
    if (gltfTransformOutcome.state !== "INSPECTED") {
      jobFailures.push({ job: "gltf-transform", jobOutcomeState: gltfTransformOutcome.state });
    }

    const result = assembleInspectionResult({
      rootFilePath: input.rootFilePath,
      preflight,
      resourceGraph,
      validatorDiagnostics,
      ...(inspection !== undefined ? { gltfTransformInspection: inspection } : {}),
      gltfTransformDiagnostics,
    });

    if (jobFailures.length > 0) {
      return { state: "INSPECTION_JOB_UNSUCCESSFUL", jobFailures, diagnostics: result.diagnostics, partialResult: result };
    }
    if (!result.structuralInspectionComplete) {
      return { state: "INSPECTION_INCOMPLETE", diagnostics: result.diagnostics, partialResult: result };
    }

    const contentSelectionIdentities = computeInspectionContentSelectionIdentities(result);
    // inspection is always defined here: jobFailures.length === 0 (checked
    // above) means gltfTransformOutcome.state === "INSPECTED", which is the
    // only gltfTransformDataFromOutcome branch that supplies `inspection`
    // -- the `?? []` is a defensive fallback only, never expected to fire.
    //
    // RSP-6A CORR2 (gap 2): bind each geometry-semantics entry to the
    // governed RSP-4 `ContentSelectionIdentity` this composition boundary
    // just computed above -- the ONLY place in this pipeline that value
    // is available (`@retrostage-prep/geometry` never computes one
    // itself, and `gltf-transform-worker.ts` runs before a full
    // `InspectionResult`, hence before `contentSelectionIdentities`,
    // exists at all -- see `content-selection-identity.ts`'s own doc
    // comment on why this composition lives here). No new hash or
    // selector is invented: `bindContentSelectionIdentityToGeometrySemantics`
    // only enriches the already-produced, immutable
    // `GeometrySemanticReport`s with a value looked up from the exact
    // same map `contentSelectionIdentities` above returns.
    const geometrySemantics = bindContentSelectionIdentityToGeometrySemantics(
      inspection?.geometrySemantics ?? [],
      contentSelectionIdentities,
    );
    return { state: "INSPECTED", result, contentSelectionIdentities, geometrySemantics };
  })().catch((error: unknown): IntakeInspectionCandidateOutcome => {
    if (cancelRequested || (error instanceof IntakeReadError && error.kind === "CANCELLED")) return { state: "CANCELLED" };
    if (error instanceof IntakeReadError && error.kind === "SOURCE_CHANGED") {
      return { state: "SOURCE_CHANGED_DURING_INTAKE", reason: error.message, changedResources: [], diagnostics: [] };
    }
    const code = error instanceof IntakeReadError ? error.kind : "READ_OR_INSPECTION_FAILED";
    return { state: "BLOCKED_RESOURCE_GRAPH", diagnostics: [createInspectionDiagnostic({ severity: "error", code: `RSP5-INTAKE:${code}`, message: error instanceof Error ? error.message : "Intake failed.", source: "RESOURCE_GRAPH" })] };
  });

  return { outcome, cancel };
}
