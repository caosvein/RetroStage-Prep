/**
 * RSP-6G-D: tier and precision DISTINGUISHABILITY tables (pure: rows in, tables out; no clock, file or state).
 *
 * Two axes are analysed, both over ADJACENT levels, per role and relevance, from measured rows only:
 *   TIER       Conservative|Balanced and Balanced|Aggressive (precision held fixed at one level), rows from E3 (PRECISION_NONE, every usable fixture) and E4b.
 *   PRECISION  NONE|High, High|Medium and Medium|Coarse (tier held fixed at one tier), rows from E4b.
 *
 * Per fixture a pair is
 *   IDENTICAL_OUTPUT  the two candidates are byte-identical (or both are the unreduced prepared topology),
 *   SEPARATED         the outputs differ and the oracle deviation of the HIGHER (more aggressive / coarser) level exceeds the lower's by at least
 *                     `distinguishabilityRelativeSeparation` of the larger deviation,
 *   NOT_SEPARATED     the outputs differ but the deviations are within that relative separation,
 *   INVERTED          the higher level deviates LESS by at least that relative separation (a monotonicity violation of the pair, reported, never hidden),
 *   NOT_MEASURED      a row is missing, not generated or carries no oracle.
 * A (role, relevance, held-fixed, pair) cell is DISTINGUISHABLE when at least `distinguishableMinFixtureFraction` of its measured fixtures are SEPARATED;
 * otherwise it is INDISTINGUISHABLE and carries `TIER_INDISTINGUISHABLE` / `PRECISION_TIER_INDISTINGUISHABLE`. The tables never invent a separation.
 */
import type { DCandidateRow } from "./d-measure-core.ts";
import { D_E4B_LEVELS, D_MEASURED_RELEVANCES, D_MEASURED_ROLES, D_PRECISION_NONE, D_TIERS, type DE4bLevel, type DMeasuredRelevance, type DMeasuredRole, type DSelectionRuleParameters, type DTier } from "./d-protocol.ts";
import type { DFixtureFacts } from "./d-selection.ts";

export type DPairAxis = "TIER" | "PRECISION";
export type DFixturePairVerdict = "IDENTICAL_OUTPUT" | "SEPARATED" | "NOT_SEPARATED" | "INVERTED" | "NOT_MEASURED";
export type DDistinguishVerdict = "DISTINGUISHABLE" | "INDISTINGUISHABLE" | "NOT_APPLICABLE";
export type DDistinguishFinding = "TIER_INDISTINGUISHABLE" | "PRECISION_TIER_INDISTINGUISHABLE";

export interface DPairFixtureEvidence {
  readonly fixtureId: string;
  readonly verdict: DFixturePairVerdict;
  readonly lowerDeviation: number | null;
  readonly higherDeviation: number | null;
  readonly lowerTriangles: number | null;
  readonly higherTriangles: number | null;
  readonly relativeSeparation: number | null;
}

export interface DDistinguishRow {
  readonly axis: DPairAxis;
  readonly role: DMeasuredRole;
  readonly relevance: DMeasuredRelevance;
  /** TIER axis: the precision level held fixed. PRECISION axis: the tier held fixed. */
  readonly heldFixed: string;
  readonly lower: string;
  readonly higher: string;
  readonly measuredFixtures: number;
  readonly identicalOutput: number;
  readonly separated: number;
  readonly notSeparated: number;
  readonly inverted: number;
  readonly notMeasured: number;
  readonly separatedFraction: number | null;
  readonly medianRelativeSeparation: number | null;
  readonly verdict: DDistinguishVerdict;
  readonly finding: DDistinguishFinding | null;
  readonly fixtures: readonly DPairFixtureEvidence[];
}

export interface DDistinguishability {
  readonly rows: readonly DDistinguishRow[];
  /** E4b PRECISION_NONE rows are the same recipes as the E3 benign rows: their output digests must agree (a cross-check, never a selection input). */
  readonly crossCheck: { readonly compared: number; readonly equalOutput: number; readonly mismatches: readonly string[] };
  readonly findings: readonly string[];
}

const TIER_PAIRS: readonly (readonly [DTier, DTier])[] = [
  ["Conservative", "Balanced"],
  ["Balanced", "Aggressive"],
];
const LEVEL_PAIRS: readonly (readonly [DE4bLevel, DE4bLevel])[] = [
  ["PRECISION_NONE", "PRECISION_HIGH"],
  ["PRECISION_HIGH", "PRECISION_MEDIUM"],
  ["PRECISION_MEDIUM", "PRECISION_COARSE"],
];

type RowKey = string;
const keyOf = (fixtureId: string, tier: DTier, relevance: DMeasuredRelevance, level: DE4bLevel): RowKey => `${fixtureId}|${tier}|${relevance}|${level}`;

/** The identity of a candidate's output: the output digest, or the unreduced prepared topology when no candidate was needed. */
function outputKey(row: DCandidateRow): string | null {
  if (row.dataSha256 !== null) return row.dataSha256;
  if (row.candidateKind === "NO_REDUCTION" || row.resolvedKind === "NO_REDUCTION_NEEDED") return "PREPARED_TOPOLOGY";
  return null;
}

function deviationOf(row: DCandidateRow): number | null {
  if (row.dataSha256 === null && (row.candidateKind === "NO_REDUCTION" || row.resolvedKind === "NO_REDUCTION_NEEDED")) return 0;
  return row.oracle?.symmetricMax ?? null;
}

function triangleCountOf(row: DCandidateRow): number | null {
  return row.candidateTriangleCount ?? row.preparedTriangleCount;
}

function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 === 1 ? sorted[mid] : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  return value === undefined ? null : Number(value.toPrecision(9));
}

function pairEvidence(fixtureId: string, lower: DCandidateRow | undefined, higher: DCandidateRow | undefined, relativeSeparation: number): DPairFixtureEvidence {
  const missing: DPairFixtureEvidence = { fixtureId, verdict: "NOT_MEASURED", lowerDeviation: null, higherDeviation: null, lowerTriangles: null, higherTriangles: null, relativeSeparation: null };
  if (lower === undefined || higher === undefined) return missing;
  const lowerOutput = outputKey(lower);
  const higherOutput = outputKey(higher);
  const lowerDeviation = deviationOf(lower);
  const higherDeviation = deviationOf(higher);
  if (lowerOutput === null || higherOutput === null || lowerDeviation === null || higherDeviation === null) return missing;
  const base = { fixtureId, lowerDeviation, higherDeviation, lowerTriangles: triangleCountOf(lower), higherTriangles: triangleCountOf(higher) };
  if (lowerOutput === higherOutput) return { ...base, verdict: "IDENTICAL_OUTPUT", relativeSeparation: 0 };
  const larger = Math.max(lowerDeviation, higherDeviation);
  const separation = larger === 0 ? 0 : Number(((higherDeviation - lowerDeviation) / larger).toPrecision(9));
  const verdict: DFixturePairVerdict = separation >= relativeSeparation ? "SEPARATED" : separation <= -relativeSeparation ? "INVERTED" : "NOT_SEPARATED";
  return { ...base, verdict, relativeSeparation: separation };
}

function summarize(input: {
  readonly axis: DPairAxis;
  readonly role: DMeasuredRole;
  readonly relevance: DMeasuredRelevance;
  readonly heldFixed: string;
  readonly lower: string;
  readonly higher: string;
  readonly fixtures: readonly DPairFixtureEvidence[];
  readonly params: DSelectionRuleParameters;
}): DDistinguishRow {
  const count = (verdict: DFixturePairVerdict): number => input.fixtures.filter((entry) => entry.verdict === verdict).length;
  const measured = input.fixtures.length - count("NOT_MEASURED");
  const separated = count("SEPARATED");
  const fraction = measured === 0 ? null : Number((separated / measured).toPrecision(9));
  const verdict: DDistinguishVerdict = fraction === null ? "NOT_APPLICABLE" : fraction >= input.params.distinguishableMinFixtureFraction ? "DISTINGUISHABLE" : "INDISTINGUISHABLE";
  return {
    axis: input.axis,
    role: input.role,
    relevance: input.relevance,
    heldFixed: input.heldFixed,
    lower: input.lower,
    higher: input.higher,
    measuredFixtures: measured,
    identicalOutput: count("IDENTICAL_OUTPUT"),
    separated,
    notSeparated: count("NOT_SEPARATED"),
    inverted: count("INVERTED"),
    notMeasured: count("NOT_MEASURED"),
    separatedFraction: fraction,
    medianRelativeSeparation: medianOf(input.fixtures.flatMap((entry) => (entry.relativeSeparation === null ? [] : [entry.relativeSeparation]))),
    verdict,
    finding: verdict === "INDISTINGUISHABLE" ? (input.axis === "TIER" ? "TIER_INDISTINGUISHABLE" : "PRECISION_TIER_INDISTINGUISHABLE") : null,
    fixtures: input.fixtures,
  };
}

function parseE3(row: DCandidateRow): { readonly tier: DTier; readonly relevance: DMeasuredRelevance } | null {
  const match = /^e3\/benign\/(Conservative|Balanced|Aggressive)\/(CLOSE_VIEW|MID_VIEW|DISTANT)$/u.exec(row.spec.specId);
  return match === null ? null : { tier: match[1] as DTier, relevance: match[2] as DMeasuredRelevance };
}

function parseE4b(row: DCandidateRow): { readonly tier: DTier; readonly relevance: DMeasuredRelevance; readonly level: DE4bLevel } | null {
  const match = /^e4b\/(Conservative|Balanced|Aggressive)\/(CLOSE_VIEW|MID_VIEW|DISTANT)\/(PRECISION_NONE|PRECISION_HIGH|PRECISION_MEDIUM|PRECISION_COARSE)$/u.exec(row.spec.specId);
  return match === null ? null : { tier: match[1] as DTier, relevance: match[2] as DMeasuredRelevance, level: match[3] as DE4bLevel };
}

export function analyzeDistinguishability(input: { readonly fixtures: readonly DFixtureFacts[]; readonly E3: readonly DCandidateRow[]; readonly E4b: readonly DCandidateRow[]; readonly params: DSelectionRuleParameters }): DDistinguishability {
  const { fixtures, params } = input;
  const e3 = new Map<RowKey, DCandidateRow>();
  for (const row of input.E3) {
    const parsed = parseE3(row);
    if (parsed !== null) e3.set(keyOf(row.fixtureId, parsed.tier, parsed.relevance, D_PRECISION_NONE), row);
  }
  const e4b = new Map<RowKey, DCandidateRow>();
  for (const row of input.E4b) {
    const parsed = parseE4b(row);
    if (parsed !== null) e4b.set(keyOf(row.fixtureId, parsed.tier, parsed.relevance, parsed.level), row);
  }
  const rows: DDistinguishRow[] = [];
  const findings: string[] = [];
  const mismatches: string[] = [];
  let compared = 0;
  let equalOutput = 0;
  for (const [key, row] of e4b) {
    if (!key.endsWith(`|${D_PRECISION_NONE}`)) continue;
    const reference = e3.get(key);
    if (reference === undefined) continue;
    compared += 1;
    if (outputKey(reference) === outputKey(row)) equalOutput += 1;
    else mismatches.push(key);
  }
  const roleFixtures = (role: DMeasuredRole): readonly DFixtureFacts[] => fixtures.filter((fixture) => fixture.role === role);
  for (const role of D_MEASURED_ROLES) {
    for (const relevance of D_MEASURED_RELEVANCES) {
      // TIER axis. PRECISION_NONE uses E3 (every usable fixture); the precision levels use E4b (the declared interplay subset).
      for (const level of D_E4B_LEVELS) {
        const source = level === D_PRECISION_NONE ? e3 : e4b;
        for (const [lowerTier, higherTier] of TIER_PAIRS) {
          const evidence = roleFixtures(role).flatMap((fixture) => {
            const lower = source.get(keyOf(fixture.id, lowerTier, relevance, level));
            const higher = source.get(keyOf(fixture.id, higherTier, relevance, level));
            if (lower === undefined && higher === undefined) return [];
            return [pairEvidence(fixture.id, lower, higher, params.distinguishabilityRelativeSeparation)];
          });
          rows.push(summarize({ axis: "TIER", role, relevance, heldFixed: level, lower: lowerTier, higher: higherTier, fixtures: evidence, params }));
        }
      }
      // PRECISION axis (E4b only: the level rows exist for the declared interplay subset).
      for (const tier of D_TIERS) {
        for (const [lowerLevel, higherLevel] of LEVEL_PAIRS) {
          const evidence = roleFixtures(role).flatMap((fixture) => {
            const lower = e4b.get(keyOf(fixture.id, tier, relevance, lowerLevel));
            const higher = e4b.get(keyOf(fixture.id, tier, relevance, higherLevel));
            if (lower === undefined && higher === undefined) return [];
            return [pairEvidence(fixture.id, lower, higher, params.distinguishabilityRelativeSeparation)];
          });
          rows.push(summarize({ axis: "PRECISION", role, relevance, heldFixed: tier, lower: lowerLevel, higher: higherLevel, fixtures: evidence, params }));
        }
      }
    }
  }
  for (const row of rows) {
    if (row.finding !== null) findings.push(`${row.finding}: ${row.axis} ${row.role} ${row.relevance} (${row.heldFixed} held) ${row.lower}|${row.higher}: ${String(row.separated)}/${String(row.measuredFixtures)} fixtures separated`);
  }
  if (mismatches.length > 0) findings.push(`E4B_NONE_DIFFERS_FROM_E3: ${String(mismatches.length)} of ${String(compared)} PRECISION_NONE recipes produced a different output than the identical E3 recipe`);
  return { rows, crossCheck: { compared, equalOutput, mismatches }, findings };
}
