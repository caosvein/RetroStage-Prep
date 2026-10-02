/**
 * RSP-6G-D (D7): pure assembly of the per-(role, tier, relevance) tables from the raw per-cell selections.
 *
 * The raw selections (`d-selection*.ts`) are per MEASURED role and relevance and independent of one another. This module turns them into the complete
 * tables the catalog carries, with three deterministic, always-conservative derivations, each recorded per cell:
 *
 *   - BORROWED_FROM_MEASURED_ROLE: a cell that evidence cannot bind (status != CALIBRATED, or too few applicable fixtures for role variation) takes the most
 *     conservative value among the other measured roles' CALIBRATED cells (role variation is emitted only where it was measured);
 *   - MONOTONICITY_CLOSURE: along the tier axis (Conservative is at least as conservative as Balanced, as Aggressive) and the relevance axis (CLOSE_VIEW is
 *     at least as conservative as MID_VIEW, as DISTANT) a cell that is LESS conservative than its more-aggressive / more-distant neighbour is raised to it;
 *   - UNSPECIFIED_MOST_CONSERVATIVE: an UNSPECIFIED role (and, for families the existing mechanics do not already define, an UNSPECIFIED relevance) is the
 *     componentwise most conservative of the measured entries, so uncertainty never loosens anything.
 *
 * "More conservative" has a direction per family (a higher retention, a lower gate limit, a finer step). Nothing here reads a clock, file or state.
 *
 * What an empty (null) value MEANS is also per family (`nullMeaning`). For a gate limit it is "no value" (nothing could be measured: never conservative, never a
 * number to compare). For a PRECISION family it is NONE = "do not quantize this attribute", which is the finest and therefore the MOST conservative state of all:
 * it is never overridden by another role's step, it is never raised to a coarser neighbour's step, and an UNSPECIFIED role / relevance that has any NONE entry is
 * NONE (a step is never applied where a measured role's evidence says no step is safe).
 */
import { D_MEASURED_RELEVANCES, D_MEASURED_ROLES, D_TIERS, type DCalibrationStatus, type DMeasuredRelevance, type DMeasuredRole, type DRelevance, type DRole, type DTier } from "./d-protocol.ts";
import type { DCellSelection } from "./d-selection.ts";

export type DDirection = "HIGHER_IS_MORE_CONSERVATIVE" | "LOWER_IS_MORE_CONSERVATIVE";
/** What an empty value means in a family (see the module header). */
export type DNullMeaning = "NO_VALUE" | "MOST_CONSERVATIVE";
export type DDerivation = "MEASURED" | "BORROWED_FROM_MEASURED_ROLE" | "MONOTONICITY_CLOSURE" | "UNSPECIFIED_MOST_CONSERVATIVE";

export interface DFinalCell {
  readonly role: DRole;
  readonly tier: DTier;
  readonly relevance: DRelevance;
  /** The final value (null = NONE / not selectable). */
  readonly value: number | null;
  readonly status: DCalibrationStatus;
  readonly derivation: DDerivation;
  readonly closureApplied: boolean;
  /** The raw per-cell selection the value started from (null for a derived UNSPECIFIED cell). */
  readonly rawValue: number | null;
  readonly rawStatus: DCalibrationStatus | null;
  readonly applicableFixtureCount: number;
  readonly note: string | null;
}

export const dCellKey = (role: DRole, tier: DTier, relevance: DRelevance): string => `${role}|${tier}|${relevance}`;

const STATUS_RANK: Readonly<Record<DCalibrationStatus, number>> = {
  CALIBRATED: 0,
  UNCHANGED_FROM_EXISTING_WITH_EVIDENCE: 0,
  NONE_WITH_EVIDENCE: 0,
  NOT_APPLICABLE: 1,
  INSUFFICIENT_EVIDENCE: 2,
  REVIEW_REQUIRED: 3,
};
/** The weaker (less evidenced) of two statuses. */
export const weakerStatus = (a: DCalibrationStatus, b: DCalibrationStatus): DCalibrationStatus => (STATUS_RANK[a] >= STATUS_RANK[b] ? a : b);

/**
 * The status of a DERIVED cell (an UNSPECIFIED role or relevance): the weakest status among the cells it was derived from. Statuses of equal evidential
 * strength (CALIBRATED / NONE_WITH_EVIDENCE / UNCHANGED_FROM_EXISTING_WITH_EVIDENCE) are told apart by what the derived value IS, so the label never
 * depends on the order of the contributing cells: a derived NONE is NONE_WITH_EVIDENCE, a derived number is CALIBRATED, and a family in which every
 * contributor is UNCHANGED_FROM_EXISTING stays UNCHANGED_FROM_EXISTING.
 *
 * A contributor that is NOT_APPLICABLE and carries no value (a cell no fixture could measure and nothing could be borrowed for) contributed nothing to a
 * derived NUMBER, so it does not weaken that number's label: the other contributors' evidence is what the number rests on. (Without this a derived value
 * could be labelled NOT_APPLICABLE while being a number, which contradicts itself.) A contributor that does not state its value (`value` omitted) is
 * always counted.
 */
export function derivedStatus(contributing: readonly { readonly status: DCalibrationStatus; readonly value?: number | null }[], derivedValue: number | null): DCalibrationStatus {
  const counted = derivedValue === null ? contributing : contributing.filter((cell) => !(cell.status === "NOT_APPLICABLE" && cell.value === null));
  const [head, ...rest] = counted;
  if (head === undefined) return "CALIBRATED";
  const weakest = rest.reduce<DCalibrationStatus>((accumulated, cell) => weakerStatus(accumulated, cell.status), head.status);
  if (STATUS_RANK[weakest] > 0) return weakest;
  if (contributing.every((cell) => cell.status === "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE")) return "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE";
  return derivedValue === null ? "NONE_WITH_EVIDENCE" : "CALIBRATED";
}

function moreConservative(direction: DDirection, a: number, b: number): number {
  return direction === "HIGHER_IS_MORE_CONSERVATIVE" ? Math.max(a, b) : Math.min(a, b);
}

export interface DRawCell {
  readonly role: DMeasuredRole;
  readonly tier: DTier;
  readonly relevance: DMeasuredRelevance;
  readonly selection: DCellSelection<number>;
}

export interface DAssembled {
  readonly cells: ReadonlyMap<string, DFinalCell>;
  readonly findings: readonly string[];
}

const TIER_ORDER_CONSERVATIVE_FIRST: readonly DTier[] = D_TIERS;
const RELEVANCE_ORDER_CONSERVATIVE_FIRST: readonly DMeasuredRelevance[] = ["CLOSE_VIEW", "MID_VIEW", "DISTANT"];

export function assembleTierRelevanceTable(input: {
  readonly family: string;
  readonly raw: readonly DRawCell[];
  readonly direction: DDirection;
  readonly minimumFixturesForRoleVariation: number;
  /** When false, the relevance axis is not required to be monotone (a family with no relevance ordering). */
  readonly closeOverRelevance: boolean;
  /** When false, the tier axis is not required to be monotone. */
  readonly closeOverTier: boolean;
  /** TOWARD_CONSERVATIVE: raise the more-conservative neighbour. COVER_BENIGN: loosen the less-conservative neighbour (gate limits must still pass every benign measurement). */
  readonly closure: "TOWARD_CONSERVATIVE" | "COVER_BENIGN";
  /**
   * How a cell whose own evidence cannot bind it gets a value (default BINDABLE_DONORS, the original behaviour):
   *   - BINDABLE_DONORS: from the other measured roles' bindable cells (CALIBRATED, a value, enough applicable fixtures);
   *   - BINDABLE_THEN_WEAK_DONORS: as above, and a cell that no fixture could measure at all (no value, no applicable fixture) with no bindable donor takes the
   *     most conservative value among the other roles' CALIBRATED cells that have at least ONE applicable fixture, labelled INSUFFICIENT_EVIDENCE (a gate limit
   *     must be a finite number wherever the gate runs; "no benign measurement" is then covered by the most conservative measured limit, and says so);
   *   - NONE: no borrowing (a table whose empty cells mean "not applicable", e.g. an attribute limit where the attribute is not quantized).
   */
  readonly borrowing?: "BINDABLE_DONORS" | "BINDABLE_THEN_WEAK_DONORS" | "NONE";
  /**
   * What an empty (null) value means (default NO_VALUE): "NO_VALUE" = nothing could be selected here (gate limits, targets); "MOST_CONSERVATIVE" = NONE, do not
   * quantize (precision families), which closure never raises and an UNSPECIFIED entry inherits from any measured NONE.
   */
  readonly nullMeaning?: DNullMeaning;
}): DAssembled {
  const { direction } = input;
  const borrowing = input.borrowing ?? "BINDABLE_DONORS";
  const nullIsMostConservative = input.nullMeaning === "MOST_CONSERVATIVE";
  const findings: string[] = [];
  const key = (role: DRole, tier: DTier, relevance: DRelevance): string => dCellKey(role, tier, relevance);
  type WorkCell = { value: number | null; status: DCalibrationStatus; derivation: DDerivation; closureApplied: boolean; rawValue: number | null; rawStatus: DCalibrationStatus; applicable: number; note: string | null };
  const work = new Map<string, WorkCell>();
  for (const cell of input.raw) {
    work.set(key(cell.role, cell.tier, cell.relevance), {
      value: cell.selection.selectedValue,
      status: cell.selection.status,
      derivation: "MEASURED",
      closureApplied: false,
      rawValue: cell.selection.selectedValue,
      rawStatus: cell.selection.status,
      applicable: cell.selection.applicableFixtureIds.length,
      note: cell.selection.limitation,
    });
  }
  const bindable = (cell: { readonly status: DCalibrationStatus; readonly applicable: number; readonly value: number | null }): boolean => cell.status === "CALIBRATED" && cell.value !== null && cell.applicable >= input.minimumFixturesForRoleVariation;
  // 1. role borrowing.
  for (const role of D_MEASURED_ROLES) {
    if (borrowing === "NONE") break;
    for (const tier of D_TIERS) {
      for (const relevance of D_MEASURED_RELEVANCES) {
        const cell = work.get(key(role, tier, relevance));
        if (cell === undefined || bindable(cell)) continue;
        // NONE (do not quantize) is the most conservative state: another role's step would LOOSEN it, so it is never borrowed over.
        if (nullIsMostConservative && cell.value === null) continue;
        const otherCells = D_MEASURED_ROLES.filter((other) => other !== role)
          .map((other) => work.get(key(other, tier, relevance)))
          .filter((donor): donor is NonNullable<typeof donor> => donor !== undefined);
        const donors = otherCells.filter(bindable);
        if (donors.length === 0) {
          // A cell nothing could measure, with no bindable donor: the weak donors are the other roles' CALIBRATED cells measured on at least one fixture.
          if (borrowing !== "BINDABLE_THEN_WEAK_DONORS" || cell.value !== null || cell.applicable !== 0) continue;
          const weakDonors = otherCells.filter((donor) => donor.derivation === "MEASURED" && donor.status === "CALIBRATED" && donor.value !== null && donor.applicable >= 1);
          if (weakDonors.length === 0) continue;
          let weakValue: number | null = null;
          for (const donor of weakDonors) weakValue = weakValue === null ? (donor.value) : moreConservative(direction, weakValue, donor.value as number);
          cell.value = weakValue;
          cell.status = "INSUFFICIENT_EVIDENCE";
          cell.derivation = "BORROWED_FROM_MEASURED_ROLE";
          cell.note = `${input.family}: no fixture of this role could measure this cell; the most conservative CALIBRATED value of the other measured role(s) (${String(weakDonors.reduce((count, donor) => Math.max(count, donor.applicable), 0))} applicable fixture(s) at most, fewer than the ${String(input.minimumFixturesForRoleVariation)} that bind a role) is used, labelled INSUFFICIENT_EVIDENCE`;
          continue;
        }
        let value = cell.value;
        for (const donor of donors) value = value === null ? (donor.value) : moreConservative(direction, value, donor.value as number);
        cell.value = value;
        cell.derivation = "BORROWED_FROM_MEASURED_ROLE";
        cell.note = `${input.family}: own evidence ${cell.rawStatus} (${String(cell.applicable)} applicable fixture(s)); the most conservative CALIBRATED measured-role value is used`;
      }
    }
  }
  // 2. monotonicity closure along tier and relevance, to a fixed point (each pass only moves a value toward more conservative, so it terminates).
  // `more` is the neighbour that must be at least as conservative as `less`. TOWARD_CONSERVATIVE raises `more` to `less` when it is the looser one (never
  // loosens anything); COVER_BENIGN (gate limits, whose calibration guarantee is "never flag a benign candidate") instead loosens `less` up to `more`.
  const closePair = (more: WorkCell | undefined, less: WorkCell | undefined): boolean => {
    if (more === undefined || less === undefined) return false;
    if (input.closure === "TOWARD_CONSERVATIVE") {
      if (nullIsMostConservative) {
        // NONE is the most conservative state: a NONE `more` is already conservative enough, and when `less` is NONE the more conservative neighbour must be
        // NONE too (it can never be coarser than a state that quantizes nothing).
        if (more.value === null) return false;
        if (less.value === null) {
          more.value = null;
          more.closureApplied = true;
          if (more.derivation === "MEASURED") more.derivation = "MONOTONICITY_CLOSURE";
          return true;
        }
      }
      if (less.value === null) return false;
      const raised = more.value === null ? less.value : moreConservative(direction, more.value, less.value);
      if (more.value !== null && raised === more.value) return false;
      more.value = raised;
      more.closureApplied = true;
      if (more.derivation === "MEASURED") more.derivation = "MONOTONICITY_CLOSURE";
      return true;
    }
    if (more.value === null) return false;
    const loosened = less.value === null ? more.value : direction === "LOWER_IS_MORE_CONSERVATIVE" ? Math.max(less.value, more.value) : Math.min(less.value, more.value);
    if (less.value !== null && loosened === less.value) return false;
    less.value = loosened;
    less.closureApplied = true;
    if (less.derivation === "MEASURED") less.derivation = "MONOTONICITY_CLOSURE";
    return true;
  };
  let changed = true;
  let guard = 0;
  while (changed && guard < 16) {
    changed = false;
    guard += 1;
    for (const role of D_MEASURED_ROLES) {
      if (input.closeOverTier) {
        for (const relevance of D_MEASURED_RELEVANCES) {
          for (let i = TIER_ORDER_CONSERVATIVE_FIRST.length - 2; i >= 0; i -= 1) {
            if (closePair(work.get(key(role, TIER_ORDER_CONSERVATIVE_FIRST[i] as DTier, relevance)), work.get(key(role, TIER_ORDER_CONSERVATIVE_FIRST[i + 1] as DTier, relevance)))) changed = true;
          }
        }
      }
      if (input.closeOverRelevance) {
        for (const tier of D_TIERS) {
          for (let i = RELEVANCE_ORDER_CONSERVATIVE_FIRST.length - 2; i >= 0; i -= 1) {
            if (closePair(work.get(key(role, tier, RELEVANCE_ORDER_CONSERVATIVE_FIRST[i] as DMeasuredRelevance)), work.get(key(role, tier, RELEVANCE_ORDER_CONSERVATIVE_FIRST[i + 1] as DMeasuredRelevance)))) changed = true;
          }
        }
      }
    }
  }
  const cells = new Map<string, DFinalCell>();
  for (const role of D_MEASURED_ROLES) {
    for (const tier of D_TIERS) {
      for (const relevance of D_MEASURED_RELEVANCES) {
        const cell = work.get(key(role, tier, relevance));
        if (cell === undefined) continue;
        if (cell.closureApplied) findings.push(`MONOTONICITY_CLOSURE_APPLIED: ${input.family} ${role}/${tier}/${relevance}: ${String(cell.rawValue)} -> ${String(cell.value)}`);
        cells.set(key(role, tier, relevance), { role, tier, relevance, value: cell.value, status: cell.status, derivation: cell.derivation, closureApplied: cell.closureApplied, rawValue: cell.rawValue, rawStatus: cell.rawStatus, applicableFixtureCount: cell.applicable, note: cell.note });
      }
    }
  }
  /** The most conservative of the contributing FINAL values: with NONE as the most conservative state, any NONE contributor makes it NONE; otherwise the empty ones are ignored. */
  const mostConservativeValue = (contributing: readonly DFinalCell[]): number | null => {
    if (nullIsMostConservative && contributing.some((cell) => cell.value === null)) return null;
    let value: number | null = null;
    for (const cell of contributing) {
      if (cell.value !== null) value = value === null ? cell.value : moreConservative(direction, value, cell.value);
    }
    return value;
  };
  // 3. UNSPECIFIED role: componentwise most conservative of the measured roles' FINAL cells.
  for (const tier of D_TIERS) {
    for (const relevance of D_MEASURED_RELEVANCES) {
      const contributing = D_MEASURED_ROLES.map((role) => cells.get(key(role, tier, relevance))).filter((cell): cell is DFinalCell => cell !== undefined);
      if (contributing.length === 0) continue;
      const value = mostConservativeValue(contributing);
      const status = derivedStatus(contributing, value);
      cells.set(key("UNSPECIFIED", tier, relevance), { role: "UNSPECIFIED", tier, relevance, value, status, derivation: "UNSPECIFIED_MOST_CONSERVATIVE", closureApplied: false, rawValue: null, rawStatus: null, applicableFixtureCount: Math.max(...contributing.map((cell) => cell.applicableFixtureCount)), note: "componentwise most conservative of the measured roles; uncertainty never loosens" });
    }
  }
  // 4. UNSPECIFIED relevance: componentwise most conservative of the three measured relevances (for every role incl. UNSPECIFIED).
  for (const role of ["STATIC_PROP", "ENVIRONMENT_MODULE", "UNSPECIFIED"] as const) {
    for (const tier of D_TIERS) {
      const contributing = D_MEASURED_RELEVANCES.map((relevance) => cells.get(key(role, tier, relevance))).filter((cell): cell is DFinalCell => cell !== undefined);
      if (contributing.length === 0) continue;
      const value = mostConservativeValue(contributing);
      const status = derivedStatus(contributing, value);
      cells.set(key(role, tier, "UNSPECIFIED"), { role, tier, relevance: "UNSPECIFIED", value, status, derivation: "UNSPECIFIED_MOST_CONSERVATIVE", closureApplied: false, rawValue: null, rawStatus: null, applicableFixtureCount: Math.max(...contributing.map((cell) => cell.applicableFixtureCount)), note: "componentwise most conservative of the measured relevances; uncertainty never loosens" });
    }
  }
  return { cells, findings };
}

// ---------------------------------------------------------------------------
// Monotonicity proofs (machine-readable)
// ---------------------------------------------------------------------------

export interface DMonotonicityCheck {
  readonly family: string;
  readonly axis: "TIER" | "RELEVANCE" | "ROLE_UNSPECIFIED" | "RELEVANCE_UNSPECIFIED";
  readonly fixed: string;
  readonly ordered: readonly { readonly label: string; readonly value: number | null }[];
  readonly holds: boolean;
  readonly violation: string | null;
}

/** Proves, over FINAL cells, that every axis is monotone in the conservative direction and that UNSPECIFIED is never less conservative than any specified entry. */
export function proveMonotonicity(family: string, cells: ReadonlyMap<string, DFinalCell>, direction: DDirection, nullMeaning: DNullMeaning = "NO_VALUE"): readonly DMonotonicityCheck[] {
  const checks: DMonotonicityCheck[] = [];
  const geNumber = (a: number, b: number): boolean => (direction === "HIGHER_IS_MORE_CONSERVATIVE" ? a >= b : a <= b);
  /** `a` is at least as conservative as `b`. An empty value is "no value" (never a violation) unless it means NONE, the most conservative state of all. */
  const atLeast = (a: number | null, b: number | null): boolean => {
    if (nullMeaning === "MOST_CONSERVATIVE") return a === null ? true : b === null ? false : geNumber(a, b);
    return a === null || b === null || geNumber(a, b);
  };
  const roles: readonly DRole[] = ["STATIC_PROP", "ENVIRONMENT_MODULE", "UNSPECIFIED"];
  const relevances: readonly DRelevance[] = ["CLOSE_VIEW", "MID_VIEW", "DISTANT", "UNSPECIFIED"];
  for (const role of roles) {
    for (const relevance of relevances) {
      const ordered = D_TIERS.map((tier) => ({ label: tier, value: cells.get(dCellKey(role, tier, relevance))?.value ?? null }));
      let violation: string | null = null;
      for (let i = 0; i + 1 < ordered.length; i += 1) {
        const a = ordered[i]?.value ?? null;
        const b = ordered[i + 1]?.value ?? null;
        if (!atLeast(a, b)) violation = `${ordered[i]?.label} (${String(a)}) is less conservative than ${ordered[i + 1]?.label} (${String(b)})`;
      }
      checks.push({ family, axis: "TIER", fixed: `${role}/${relevance}`, ordered, holds: violation === null, violation });
    }
    for (const tier of D_TIERS) {
      const ordered = (["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const).map((relevance) => ({ label: relevance, value: cells.get(dCellKey(role, tier, relevance))?.value ?? null }));
      let violation: string | null = null;
      for (let i = 0; i + 1 < ordered.length; i += 1) {
        const a = ordered[i]?.value ?? null;
        const b = ordered[i + 1]?.value ?? null;
        if (!atLeast(a, b)) violation = `${ordered[i]?.label} (${String(a)}) is less conservative than ${ordered[i + 1]?.label} (${String(b)})`;
      }
      checks.push({ family, axis: "RELEVANCE", fixed: `${role}/${tier}`, ordered, holds: violation === null, violation });
    }
  }
  for (const tier of D_TIERS) {
    for (const relevance of relevances) {
      const unspecified = cells.get(dCellKey("UNSPECIFIED", tier, relevance))?.value ?? null;
      const specified = (["STATIC_PROP", "ENVIRONMENT_MODULE"] as const).map((role) => ({ label: role, value: cells.get(dCellKey(role, tier, relevance))?.value ?? null }));
      const holds = specified.every((entry) => atLeast(unspecified, entry.value));
      checks.push({ family, axis: "ROLE_UNSPECIFIED", fixed: `${tier}/${relevance}`, ordered: [{ label: "UNSPECIFIED", value: unspecified }, ...specified], holds, violation: holds ? null : "UNSPECIFIED role is less conservative than a measured role" });
    }
  }
  for (const role of roles) {
    for (const tier of D_TIERS) {
      const unspecified = cells.get(dCellKey(role, tier, "UNSPECIFIED"))?.value ?? null;
      const specified = (["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const).map((relevance) => ({ label: relevance, value: cells.get(dCellKey(role, tier, relevance))?.value ?? null }));
      const holds = specified.every((entry) => atLeast(unspecified, entry.value));
      checks.push({ family, axis: "RELEVANCE_UNSPECIFIED", fixed: `${role}/${tier}`, ordered: [{ label: "UNSPECIFIED", value: unspecified }, ...specified], holds, violation: holds ? null : "UNSPECIFIED relevance is less conservative than a specified relevance" });
    }
  }
  return checks;
}
