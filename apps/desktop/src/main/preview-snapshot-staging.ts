/**
 * RSP-5 step 6 (minimal desktop UI flow): builds the one
 * `PreviewSourceSnapshot` (`@retrostage-prep/preview-babylon`) a preview
 * session is allowed to render from, once -- and only once --
 * `@retrostage-prep/intake`'s `startIntakeInspectionCandidate` has
 * reached `state: "INSPECTED"` for a root file.
 *
 * WHY THIS IS A SEPARATE, SECOND READ (an honest, documented limitation
 * of this minimal step, not an oversight). `IntakeInspectionCandidateOutcome`'s
 * `"INSPECTED"` variant carries only the normalized `InspectionResult` --
 * counts, summaries, diagnostics -- and deliberately never the raw bytes
 * `intake`'s own worker-job pipeline read internally (see
 * `packages/inspection`'s own "summary contract, not a scene-graph clone"
 * principle). `PreviewSourceSnapshot`'s own doc comment
 * (`packages/preview-babylon/src/preview-source-snapshot.ts`) describes
 * the IDEAL as one read shared by both inspection and preview; reaching
 * that would mean threading raw bytes out of `intake`'s internal worker-
 * job payload construction across its own module boundary -- a
 * `packages/intake` API change beyond this "minimal desktop UI flow"
 * step's own scope. This module instead performs one FRESH, independently
 * consistency-checked read after `INSPECTED`, and -- as real, load-bearing
 * defense-in-depth, not merely documentation -- refuses to stage a
 * snapshot whose freshly re-computed `SourceGraphHash` does not exactly
 * match the hash `InspectionResult` already recorded (see
 * `buildPreviewSourceSnapshot`'s `expectedSourceGraphHash` parameter and
 * CORR1-E's own "never publish a mixed-revision SourceGraphHash"
 * discipline, which this mirrors at the preview-staging boundary rather
 * than only at the intake boundary). A file that changed between
 * inspection and preview staging is refused, never silently previewed.
 *
 * This module deliberately reuses `@retrostage-prep/intake`'s own exported
 * `preflightSource`/`resolveGltfResourceGraph` -- the SAME bounded,
 * content-based GLB/glTF detection and JSON-chunk parsing
 * (`preflightSource`), and the SAME relative-local-only-containment
 * resource-graph resolver (`resolveGltfResourceGraph`) the real
 * `startIntakeInspectionCandidate` pipeline itself calls first (see
 * `packages/intake/src/intake-inspection-candidate.ts`) -- rather than
 * re-implementing any of that logic a third time.
 *
 * RSP-5 correction, task 15 (2026-09-21): this module previously routed
 * every `.glb` root through `buildTrivialResourceGraph`'s root-only,
 * no-URI-resolution shortcut (keyed off a raw GLB-magic-bytes sniff),
 * regardless of what the GLB's own JSON chunk actually declared --
 * `buildTrivialResourceGraph`'s own doc comment warns "do not use for
 * GLB/glTF roots with declared URIs", and the real pipeline never does:
 * `intake-inspection-candidate.ts` calls `resolveGltfResourceGraph` for
 * EVERY candidate, GLB or glTF alike. Any GLB whose JSON chunk declares
 * an external or `data:`-URI buffer/image (common -- e.g. a GLB with no
 * embedded BIN chunk, carrying its one buffer as a `data:` URI) therefore
 * produced a strictly smaller resource graph here than intake's own
 * pipeline had already computed for the identical, unchanged file --
 * hence a DIFFERENT `SourceGraphHash` and a false "the source file
 * changed" refusal on every such preview, never a real file change. Now
 * every root -- GLB or glTF -- is re-parsed via `preflightSource` (the
 * exact function `startIntakeInspectionCandidate` itself calls first) and
 * always resolved via `resolveGltfResourceGraph`, so both sides walk the
 * identical declared-buffers/images set and `buildTrivialResourceGraph`
 * is no longer called from this module at all.
 */

import { readFile } from "node:fs/promises";
import { basename, dirname } from "node:path";

import {
  createLargeSourceTrustedProcessEntrypoints,
  DEFAULT_INTAKE_PREFLIGHT_BUDGET,
  hashBuffer,
  isOversizedGltfRootJsonBlock,
  preflightSource,
  resolveGltfResourceGraph,
  startLargeSourcePreflightJob,
} from "@retrostage-prep/intake";
import type { GltfResourceGraphResolution, IntakePreflightBudget, PreflightAdmitted, PreflightBlocked } from "@retrostage-prep/intake";
import type { InspectionResult } from "@retrostage-prep/inspection";
import type { PreviewSourceSnapshot } from "@retrostage-prep/preview-babylon";
import { ProcessIsolatedJobRunner } from "@retrostage-prep/processing-jobs";

export type BuildPreviewSnapshotOutcome =
  | { readonly ok: true; readonly snapshot: PreviewSourceSnapshot }
  | { readonly ok: false; readonly reason: string };

/** Renders a {@link PreflightBlocked}'s own diagnostics into one detail string, or "" if it carries none -- shared by both the ordinary and large-source-escalation refusal paths below so their wording stays built the same way. */
function preflightBlockedDetail(preflightBlocked: PreflightBlocked): string {
  return preflightBlocked.diagnostics.map((d) => d.diagnostic.message).join("; ");
}

/**
 * Optional overrides for {@link buildPreviewSourceSnapshot}'s own RSP-5
 * large-source escalation (2026-09-22 correction). Every field defaults
 * to matching production's actual, single call path (`preview-ipc.ts` ->
 * `toHeavyJobOutcomeEvent`, which passes no overrides at all) --
 * `allowLargeSourceRoute` defaults to `true` because `HeavyJobCoordinator`
 * itself now always requests the large-source route for every candidate
 * (see `heavy-job-coordinator.ts`'s own `#pump()` doc comment), so a
 * candidate that reaches this function with `state: "INSPECTED"` may
 * already have been admitted through it. `preflightBudget` defaults to
 * `DEFAULT_INTAKE_PREFLIGHT_BUDGET`, matching `preflightSource`'s own
 * implicit default -- this module's ordinary preflight call used to be
 * un-overridable (`preflightSource(rootFilePath)`, no second argument);
 * exposing it here fixes a latent, separate consistency gap for free
 * (a caller that admitted a candidate under a NON-default
 * `preflightBudget` would otherwise have this second, independent read
 * silently re-check it against the default budget instead), and lets
 * tests force the same "oversized relative to a tiny budget" fixture
 * trick `heavy-job-coordinator.test.ts`'s own real end-to-end test
 * already uses, rather than needing a genuine 64+ MiB fixture file.
 */
export interface BuildPreviewSnapshotOptions {
  readonly preflightBudget?: IntakePreflightBudget;
  readonly allowLargeSourceRoute?: boolean;
  readonly largeSourceMaxRootJsonBytes?: number;
  readonly largeSourceTimeoutMs?: number;
  readonly largeSourceKillGracePeriodMs?: number;
}

/**
 * Builds the one {@link PreviewSourceSnapshot} a preview session for
 * `rootFilePath` is allowed to render from. `expectedSourceGraphHash`
 * MUST be the `SourceGraphHash` the governing `INSPECTED` outcome's own
 * `InspectionResult.sourceGraphHash` recorded -- see this module's own
 * doc comment for why this fresh read is independently re-checked against
 * it rather than trusted on the basis of "intake already said this was
 * safe a moment ago."
 *
 * RSP-5 correction (2026-09-22): the ordinary preflight re-check below
 * used to be the only path this function could take, so a candidate that
 * intake's own pipeline had admitted through the RSP-5 large-source
 * process-isolated route (`BLOCKED_LARGE_SOURCE_JOB` never having fired,
 * `state: "INSPECTED"` reached) was rejected A SECOND TIME here, by the
 * ordinary path's own smaller root-JSON ceiling -- observed live against
 * the owner's real 87,135,103-byte file: intake admitted it correctly,
 * but this function still refused it with `RSP5-PREVIEW-SNAPSHOT-STAGING`,
 * citing the ordinary 64 MiB ceiling. Fixed by mirroring
 * `intake-inspection-candidate.ts`'s own escalation exactly: on an
 * ordinary-preflight block that `isOversizedGltfRootJsonBlock` identifies
 * as SPECIFICALLY the oversized-standalone-`.gltf`-root case, retry via
 * `startLargeSourcePreflightJob` on a freshly constructed
 * `ProcessIsolatedJobRunner` (own, disposable runner per call -- the SAME
 * pattern `intake-inspection-candidate.ts` itself uses; this package owns
 * no shared/long-lived runner instance). Deliberately NOT a raised byte
 * ceiling on the plain in-process `preflightSource` call below: that call
 * still parses the root JSON synchronously on the caller's own thread
 * (Electron's main process here), so simply widening ITS ceiling would
 * let an ~80+ MiB synchronous `JSON.parse`/traversal run unisolated in
 * the main process -- blocking the whole UI for the many seconds this
 * parse takes, with no crash/OOM containment -- reintroducing, at this
 * second read, exactly the risk the isolated child process exists to
 * eliminate at the first. Only the escalation path below ever runs the
 * large parse; the ordinary path's own ceiling is unchanged.
 */
/**
 * The shared core both `buildPreviewSourceSnapshot` (below) and
 * `preview-subset-prune-staging.ts`'s `buildPreviewSubsetPrunePayload`
 * need: a fresh, hash-verified re-read of `rootFilePath`'s bytes, its
 * `preflightSource` admission (including the RSP-5 large-source
 * escalation), and its resolved resource graph. Extracted so that
 * escalation logic is never duplicated a third time -- see this module's
 * own doc comment's "never re-implemented a third time" discipline,
 * which this extraction itself follows rather than merely cites.
 */
export interface ResolvedAdmittedPreviewSource {
  readonly rootBytes: Buffer;
  readonly primaryFileName: string;
  readonly preflight: PreflightAdmitted;
  readonly graph: GltfResourceGraphResolution;
}

export type ResolveAdmittedPreviewSourceOutcome =
  | ({ readonly ok: true } & ResolvedAdmittedPreviewSource)
  | { readonly ok: false; readonly reason: string };

export async function resolveAdmittedPreviewSource(
  rootFilePath: string,
  expectedSourceGraphHash: InspectionResult["sourceGraphHash"],
  options: BuildPreviewSnapshotOptions = {},
): Promise<ResolveAdmittedPreviewSourceOutcome> {
  let rootBytes: Buffer;
  try {
    rootBytes = await readFile(rootFilePath);
  } catch (error) {
    return {
      ok: false,
      reason: `could not read the source file for preview: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  const primaryFileName = basename(rootFilePath);
  const preflightBudget = options.preflightBudget ?? DEFAULT_INTAKE_PREFLIGHT_BUDGET;

  let preflight = await preflightSource(rootFilePath, preflightBudget);
  if (preflight.kind !== "ADMITTED_FOR_FULL_INSPECTION") {
    if ((options.allowLargeSourceRoute ?? true) && isOversizedGltfRootJsonBlock(preflight)) {
      // Own, disposable process-isolated runner for this one escalation
      // attempt -- never shared/long-lived, matching
      // intake-inspection-candidate.ts's own precedent exactly (see this
      // function's own doc comment above).
      const processRunner = new ProcessIsolatedJobRunner(createLargeSourceTrustedProcessEntrypoints());
      const largeSourceHandle = startLargeSourcePreflightJob({
        runner: processRunner,
        rootFilePath,
        preflightBudget,
        ...(options.largeSourceMaxRootJsonBytes !== undefined ? { maxLargeRootJsonBytes: options.largeSourceMaxRootJsonBytes } : {}),
        ...(options.largeSourceTimeoutMs !== undefined ? { timeoutMs: options.largeSourceTimeoutMs } : {}),
        ...(options.largeSourceKillGracePeriodMs !== undefined ? { killGracePeriodMs: options.largeSourceKillGracePeriodMs } : {}),
      });
      const largeSourceOutcome = await largeSourceHandle.outcome;
      if (largeSourceOutcome.state === "ADMITTED") {
        // Adopt the isolated job's own admitted result and fall through
        // to the SAME resource-graph resolution/hash-check/snapshot
        // construction below every ordinarily-admitted source already
        // goes through -- no special-cased, weaker path for a large
        // source past this point (mirrors intake's own "adopt and
        // continue" discipline in intake-inspection-candidate.ts).
        preflight = largeSourceOutcome.preflight;
      } else if (largeSourceOutcome.state === "BLOCKED") {
        const detail = preflightBlockedDetail(largeSourceOutcome.blocked);
        return {
          ok: false,
          reason:
            detail.length > 0
              ? `the source did not pass the large-source admission check: ${detail}`
              : "the source did not pass the large-source admission check",
        };
      } else {
        return {
          ok: false,
          reason:
            largeSourceOutcome.state === "TIMED_OUT"
              ? "the large-source admission check timed out"
              : "the large-source admission check failed",
        };
      }
    } else {
      // Surface preflight's own diagnostic message(s) rather than a bare
      // generic sentence (matching this correction's own "never the bare
      // generic sentence" discipline -- see App.tsx's blocked-outcome
      // descriptions) -- e.g. "Root file is not valid JSON." for a file
      // that is neither a recognized GLB container nor valid glTF JSON.
      const detail = preflightBlockedDetail(preflight);
      return {
        ok: false,
        reason:
          detail.length > 0
            ? `the source file no longer passes the same bounded preflight check inspection originally admitted it under: ${detail}`
            : "the source file no longer passes the same bounded preflight check inspection originally admitted it under",
      };
    }
  }

  const graph = await resolveGltfResourceGraph(preflight.gltfJson, rootFilePath, dirname(rootFilePath), undefined, undefined, {
    rootContentHash: hashBuffer(rootBytes),
  });
  if (graph.unsafeReferences.length > 0) {
    return { ok: false, reason: "the source declares an unsafe external resource reference" };
  }
  if (graph.changedDuringIntake.length > 0) {
    return { ok: false, reason: "a declared external resource changed while it was being staged for preview" };
  }
  if (String(graph.sourceGraphHash) !== String(expectedSourceGraphHash)) {
    return {
      ok: false,
      reason: "the source file (or one of its external resources) changed between inspection and preview staging",
    };
  }

  return { ok: true, rootBytes, primaryFileName, preflight, graph };
}

/**
 * Builds the one {@link PreviewSourceSnapshot} a preview session for
 * `rootFilePath` is allowed to render from -- a thin wrapper over
 * {@link resolveAdmittedPreviewSource} (see that function's own doc
 * comment for the actual re-read/escalation/hash-verification logic).
 */
export async function buildPreviewSourceSnapshot(
  rootFilePath: string,
  expectedSourceGraphHash: InspectionResult["sourceGraphHash"],
  options: BuildPreviewSnapshotOptions = {},
): Promise<BuildPreviewSnapshotOutcome> {
  const resolved = await resolveAdmittedPreviewSource(rootFilePath, expectedSourceGraphHash, options);
  if (!resolved.ok) {
    return resolved;
  }
  return {
    ok: true,
    snapshot: {
      primaryBytes: new Uint8Array(resolved.rootBytes),
      primaryFileName: resolved.primaryFileName,
      resolvedResources: resolved.graph.resourceBytesByDeclaredUri,
    },
  };
}
