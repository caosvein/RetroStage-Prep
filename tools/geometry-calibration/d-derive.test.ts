/**
 * Test category: RSP-6G-D pure tier x relevance table assembly (role borrowing, monotonicity closure, UNSPECIFIED derivation) and the machine-readable
 * monotonicity proofs. Synthetic selections only: this proves the DERIVATION RULES (always toward more conservative, never inventing evidence), not any
 * measured number.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { assembleTierRelevanceTable, dCellKey, derivedStatus, proveMonotonicity, weakerStatus, type DDirection, type DRawCell } from "./d-derive.ts";
import { D_MEASURED_RELEVANCES, D_MEASURED_ROLES, D_RELEVANCES, D_ROLES, D_TIERS, type DCalibrationStatus, type DMeasuredRelevance, type DMeasuredRole, type DTier } from "./d-protocol.ts";
import type { DCellSelection } from "./d-selection.ts";

function selection(value: number | null, status: DCalibrationStatus, applicable: number): DCellSelection<number> {
  return { selectedValue: value, status, table: [], applicableFixtureIds: Array.from({ length: applicable }, (_, index) => `fx-${String(index)}`), nonApplicable: [], bindingFixtureIds: [], headroom: null, limitation: null };
}

type Spec = (role: DMeasuredRole, tier: DTier, relevance: DMeasuredRelevance) => { readonly value: number | null; readonly status?: DCalibrationStatus; readonly applicable?: number };

function rawCells(spec: Spec): readonly DRawCell[] {
  const cells: DRawCell[] = [];
  for (const role of D_MEASURED_ROLES) {
    for (const tier of D_TIERS) {
      for (const relevance of D_MEASURED_RELEVANCES) {
        const { value, status = "CALIBRATED", applicable = 5 } = spec(role, tier, relevance);
        cells.push({ role, tier, relevance, selection: selection(value, status, applicable) });
      }
    }
  }
  return cells;
}

const tierIndex = (tier: DTier): number => D_TIERS.indexOf(tier);
const relevanceIndex = (relevance: DMeasuredRelevance): number => D_MEASURED_RELEVANCES.indexOf(relevance);

/** retention-like: HIGHER is more conservative; Conservative > Balanced > Aggressive and CLOSE > MID > DISTANT. */
const monotoneRetention: Spec = (_role, tier, relevance) => ({ value: 0.9 - 0.1 * tierIndex(tier) - 0.02 * relevanceIndex(relevance) });

function assemble(raw: readonly DRawCell[], direction: DDirection, closure: "TOWARD_CONSERVATIVE" | "COVER_BENIGN" = "TOWARD_CONSERVATIVE") {
  return assembleTierRelevanceTable({ family: "test", raw, direction, minimumFixturesForRoleVariation: 3, closeOverRelevance: true, closeOverTier: true, closure });
}

void test("DV1: a fully measured table assembles to a complete 3 roles x 3 tiers x 4 relevances table with UNSPECIFIED derived, never measured", () => {
  const { cells, findings } = assemble(rawCells(monotoneRetention), "HIGHER_IS_MORE_CONSERVATIVE");
  assert.equal(cells.size, D_ROLES.length * D_TIERS.length * D_RELEVANCES.length);
  assert.deepEqual(findings, [], "a monotone input needs no closure");
  for (const role of D_ROLES) {
    for (const tier of D_TIERS) {
      for (const relevance of D_RELEVANCES) {
        const cell = cells.get(dCellKey(role, tier, relevance));
        assert.ok(cell !== undefined, `${role}/${tier}/${relevance}`);
        const derivedUnspecified = role === "UNSPECIFIED" || relevance === "UNSPECIFIED";
        assert.equal(cell.derivation === "UNSPECIFIED_MOST_CONSERVATIVE", derivedUnspecified, `${role}/${tier}/${relevance}: ${cell.derivation}`);
        if (derivedUnspecified) assert.equal(cell.rawValue, null, "a derived UNSPECIFIED cell has no raw selection");
      }
    }
  }
});

void test("DV2: UNSPECIFIED is the componentwise most conservative of the measured entries, in both directions", () => {
  for (const direction of ["HIGHER_IS_MORE_CONSERVATIVE", "LOWER_IS_MORE_CONSERVATIVE"] as const) {
    const sign = direction === "HIGHER_IS_MORE_CONSERVATIVE" ? 1 : -1;
    // The two roles differ so that the more conservative one is identifiable; both are monotone along tier and relevance.
    const spec: Spec = (role, tier, relevance) => ({ value: 10 + sign * (3 * (2 - tierIndex(tier)) + (2 - relevanceIndex(relevance)) + (role === "STATIC_PROP" ? 1 : 0)) });
    const { cells } = assemble(rawCells(spec), direction);
    const better = (a: number, b: number): number => (direction === "HIGHER_IS_MORE_CONSERVATIVE" ? Math.max(a, b) : Math.min(a, b));
    for (const tier of D_TIERS) {
      for (const relevance of D_MEASURED_RELEVANCES) {
        const prop = cells.get(dCellKey("STATIC_PROP", tier, relevance))?.value as number;
        const env = cells.get(dCellKey("ENVIRONMENT_MODULE", tier, relevance))?.value as number;
        assert.equal(cells.get(dCellKey("UNSPECIFIED", tier, relevance))?.value, better(prop, env), `${tier}/${relevance} UNSPECIFIED role`);
      }
      for (const role of D_ROLES) {
        const explicit = D_MEASURED_RELEVANCES.map((relevance) => cells.get(dCellKey(role, tier, relevance))?.value as number);
        assert.equal(cells.get(dCellKey(role, tier, "UNSPECIFIED"))?.value, explicit.reduce(better), `${role}/${tier} UNSPECIFIED relevance`);
      }
    }
  }
});

void test("DV3: a cell evidence cannot bind borrows the most conservative CALIBRATED value of the other measured role, and says so", () => {
  const spec: Spec = (role, tier, relevance) => {
    const base = monotoneRetention(role, tier, relevance).value as number;
    if (role === "ENVIRONMENT_MODULE" && tier === "Balanced" && relevance === "MID_VIEW") return { value: 0.1, status: "INSUFFICIENT_EVIDENCE" };
    if (role === "ENVIRONMENT_MODULE" && tier === "Aggressive" && relevance === "DISTANT") return { value: 0.2, status: "CALIBRATED", applicable: 1 };
    return { value: base };
  };
  const { cells } = assemble(rawCells(spec), "HIGHER_IS_MORE_CONSERVATIVE");
  const borrowed = cells.get(dCellKey("ENVIRONMENT_MODULE", "Balanced", "MID_VIEW"));
  assert.ok(borrowed !== undefined);
  assert.equal(borrowed.derivation, "BORROWED_FROM_MEASURED_ROLE");
  assert.equal(borrowed.value, Math.max(0.1, monotoneRetention("STATIC_PROP", "Balanced", "MID_VIEW").value as number), "the donor is more conservative than the unbindable own value, so it wins");
  assert.equal(borrowed.rawValue, 0.1);
  assert.equal(borrowed.rawStatus, "INSUFFICIENT_EVIDENCE");
  const fewFixtures = cells.get(dCellKey("ENVIRONMENT_MODULE", "Aggressive", "DISTANT"));
  assert.ok(fewFixtures !== undefined);
  assert.equal(fewFixtures.derivation, "BORROWED_FROM_MEASURED_ROLE", "too few applicable fixtures cannot support a role-specific value");
  assert.ok(fewFixtures.note?.includes("applicable fixture"), "the note records why");
});

void test("DV4: role variation is emitted only where measured: two equally evidenced roles with different values keep their own values", () => {
  const spec: Spec = (role, tier, relevance) => ({ value: (monotoneRetention(role, tier, relevance).value as number) + (role === "STATIC_PROP" ? 0.05 : 0) });
  const { cells } = assemble(rawCells(spec), "HIGHER_IS_MORE_CONSERVATIVE");
  const prop = cells.get(dCellKey("STATIC_PROP", "Conservative", "CLOSE_VIEW"));
  const env = cells.get(dCellKey("ENVIRONMENT_MODULE", "Conservative", "CLOSE_VIEW"));
  assert.ok(prop !== undefined && env !== undefined);
  assert.ok((prop.value as number) > (env.value as number));
  assert.equal(prop.derivation, "MEASURED");
  assert.equal(env.derivation, "MEASURED");
});

void test("DV5: TOWARD_CONSERVATIVE closure raises a tier that is less conservative than its more aggressive neighbour (it never loosens anything)", () => {
  const spec: Spec = (role, tier, relevance) => {
    const base = monotoneRetention(role, tier, relevance).value as number;
    // An inversion: Conservative at DISTANT is lower than Balanced at DISTANT.
    return tier === "Conservative" && relevance === "DISTANT" && role === "STATIC_PROP" ? { value: 0.3 } : { value: base };
  };
  const input = rawCells(spec);
  const before = JSON.stringify(input);
  const { cells, findings } = assemble(input, "HIGHER_IS_MORE_CONSERVATIVE");
  assert.equal(JSON.stringify(input), before, "the raw input is not mutated");
  const closed = cells.get(dCellKey("STATIC_PROP", "Conservative", "DISTANT"));
  const balanced = cells.get(dCellKey("STATIC_PROP", "Balanced", "DISTANT"));
  assert.ok(closed !== undefined && balanced !== undefined);
  assert.ok((closed.value as number) >= (balanced.value as number), "Conservative is at least as conservative as Balanced after closure");
  assert.equal(closed.closureApplied, true);
  assert.equal(closed.derivation, "MONOTONICITY_CLOSURE");
  assert.equal(closed.rawValue, 0.3, "the measured value stays visible");
  assert.ok(findings.some((finding) => finding.startsWith("MONOTONICITY_CLOSURE_APPLIED") && finding.includes("STATIC_PROP/Conservative/DISTANT")));
  for (const cell of cells.values()) {
    if (cell.rawValue !== null && cell.value !== null) assert.ok(cell.value >= cell.rawValue || cell.derivation === "BORROWED_FROM_MEASURED_ROLE", `${cell.role}/${cell.tier}/${cell.relevance}: closure never lowers a retention`);
  }
});

void test("DV6: COVER_BENIGN closure loosens the less conservative neighbour so a gate limit still passes every benign measurement", () => {
  // Gate limits: LOWER is more conservative. Conservative must be <= Balanced <= Aggressive. Here Balanced (0.02) is below Conservative (0.05).
  const spec: Spec = (_role, tier) => ({ value: tier === "Conservative" ? 0.05 : tier === "Balanced" ? 0.02 : 0.1 });
  const { cells } = assemble(rawCells(spec), "LOWER_IS_MORE_CONSERVATIVE", "COVER_BENIGN");
  const balanced = cells.get(dCellKey("STATIC_PROP", "Balanced", "CLOSE_VIEW"));
  assert.ok(balanced !== undefined);
  assert.equal(balanced.value, 0.05, "Balanced is loosened up to Conservative's benign-covering limit instead of tightening Conservative below a benign measurement");
  assert.equal(balanced.closureApplied, true);
  const conservative = cells.get(dCellKey("STATIC_PROP", "Conservative", "CLOSE_VIEW"));
  assert.equal(conservative?.value, 0.05, "the benign-covering limit is untouched");
  const proofs = proveMonotonicity("gate", cells, "LOWER_IS_MORE_CONSERVATIVE");
  assert.ok(proofs.every((proof) => proof.holds), "the closed table is monotone");
});

void test("DV7: NONE (null) values propagate: an all-NONE family stays NONE for UNSPECIFIED and never turns into a number", () => {
  const { cells } = assemble(rawCells(() => ({ value: null, status: "NONE_WITH_EVIDENCE" })), "HIGHER_IS_MORE_CONSERVATIVE");
  for (const cell of cells.values()) assert.equal(cell.value, null, `${cell.role}/${cell.tier}/${cell.relevance}`);
  assert.equal(cells.get(dCellKey("UNSPECIFIED", "Aggressive", "UNSPECIFIED"))?.status, "NONE_WITH_EVIDENCE");
});

void test("DV8: an UNSPECIFIED cell is never evidenced more strongly than the weakest cell it was derived from", () => {
  const spec: Spec = (role, tier, relevance) => (role === "ENVIRONMENT_MODULE" && tier === "Balanced" && relevance === "CLOSE_VIEW" ? { value: monotoneRetention(role, tier, relevance).value, status: "REVIEW_REQUIRED" } : { value: monotoneRetention(role, tier, relevance).value });
  const { cells } = assemble(rawCells(spec), "HIGHER_IS_MORE_CONSERVATIVE");
  assert.equal(cells.get(dCellKey("UNSPECIFIED", "Balanced", "CLOSE_VIEW"))?.status, "REVIEW_REQUIRED");
  assert.equal(cells.get(dCellKey("UNSPECIFIED", "Balanced", "UNSPECIFIED"))?.status, "REVIEW_REQUIRED");
  assert.equal(cells.get(dCellKey("STATIC_PROP", "Balanced", "UNSPECIFIED"))?.status, "CALIBRATED", "a role whose own cells are all evidenced stays evidenced");
});

void test("DV9: weakerStatus orders statuses by how little evidence they carry, symmetrically", () => {
  const order: readonly DCalibrationStatus[] = ["CALIBRATED", "NOT_APPLICABLE", "INSUFFICIENT_EVIDENCE", "REVIEW_REQUIRED"];
  for (let i = 0; i < order.length; i += 1) {
    for (let j = 0; j < order.length; j += 1) {
      const expected = order[Math.max(i, j)] as DCalibrationStatus;
      assert.equal(weakerStatus(order[i] as DCalibrationStatus, order[j] as DCalibrationStatus), expected);
    }
  }
  assert.equal(weakerStatus("NONE_WITH_EVIDENCE", "CALIBRATED"), "NONE_WITH_EVIDENCE", "equally evidenced statuses keep the second operand's tie-break deterministic");
});

void test("DV10: proveMonotonicity holds on an assembled table and DETECTS a hand-broken tier, relevance and UNSPECIFIED ordering", () => {
  const { cells } = assemble(rawCells(monotoneRetention), "HIGHER_IS_MORE_CONSERVATIVE");
  const proofs = proveMonotonicity("retention", cells, "HIGHER_IS_MORE_CONSERVATIVE");
  assert.ok(proofs.length > 0 && proofs.every((proof) => proof.holds), "every check on an assembled table holds");
  assert.deepEqual([...new Set(proofs.map((proof) => proof.axis))].sort(), ["RELEVANCE", "RELEVANCE_UNSPECIFIED", "ROLE_UNSPECIFIED", "TIER"]);

  const broken = (mutate: (key: string, cell: ReturnType<typeof cells.get> & object) => number | null): Map<string, NonNullable<ReturnType<typeof cells.get>>> => {
    const copy = new Map<string, NonNullable<ReturnType<typeof cells.get>>>();
    for (const [key, cell] of cells) copy.set(key, { ...cell, value: mutate(key, cell) });
    return copy;
  };
  const tierBroken = broken((key, cell) => (key === dCellKey("STATIC_PROP", "Conservative", "CLOSE_VIEW") ? 0.01 : cell.value));
  assert.ok(proveMonotonicity("retention", tierBroken, "HIGHER_IS_MORE_CONSERVATIVE").some((proof) => proof.axis === "TIER" && !proof.holds && proof.violation !== null), "tier inversion is detected");
  const relevanceBroken = broken((key, cell) => (key === dCellKey("STATIC_PROP", "Balanced", "CLOSE_VIEW") ? 0.01 : cell.value));
  assert.ok(proveMonotonicity("retention", relevanceBroken, "HIGHER_IS_MORE_CONSERVATIVE").some((proof) => proof.axis === "RELEVANCE" && !proof.holds), "relevance inversion is detected");
  const unspecifiedLoosened = broken((key, cell) => (key === dCellKey("UNSPECIFIED", "Balanced", "MID_VIEW") ? 0.01 : cell.value));
  assert.ok(proveMonotonicity("retention", unspecifiedLoosened, "HIGHER_IS_MORE_CONSERVATIVE").some((proof) => proof.axis === "ROLE_UNSPECIFIED" && !proof.holds), "an UNSPECIFIED role that loosens is detected");
  const relevanceUnspecifiedLoosened = broken((key, cell) => (key === dCellKey("STATIC_PROP", "Balanced", "UNSPECIFIED") ? 0.01 : cell.value));
  assert.ok(proveMonotonicity("retention", relevanceUnspecifiedLoosened, "HIGHER_IS_MORE_CONSERVATIVE").some((proof) => proof.axis === "RELEVANCE_UNSPECIFIED" && !proof.holds), "an UNSPECIFIED relevance that loosens is detected");
});

void test("DV11: the assembly is deterministic and independent of the order of the raw cells", () => {
  const raw = rawCells(monotoneRetention);
  const first = assemble(raw, "HIGHER_IS_MORE_CONSERVATIVE");
  const second = assemble([...raw].reverse(), "HIGHER_IS_MORE_CONSERVATIVE");
  const dump = (cells: ReadonlyMap<string, unknown>): string => JSON.stringify([...cells.entries()].sort(([a], [b]) => a.localeCompare(b)));
  assert.equal(dump(first.cells), dump(second.cells));
  assert.equal(dump(assemble(raw, "HIGHER_IS_MORE_CONSERVATIVE").cells), dump(first.cells));
});
void test("DV12: a derived cell's status is the weakest contributing status, told apart by what the derived value is, never by contributor order", () => {
  const calibrated = { status: "CALIBRATED" as const };
  const none = { status: "NONE_WITH_EVIDENCE" as const };
  const unchanged = { status: "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" as const };
  assert.equal(derivedStatus([none, none], null), "NONE_WITH_EVIDENCE");
  assert.equal(derivedStatus([calibrated, none], 0.5), "CALIBRATED");
  assert.equal(derivedStatus([none, calibrated], 0.5), "CALIBRATED", "order does not matter");
  assert.equal(derivedStatus([none, calibrated], null), "NONE_WITH_EVIDENCE");
  assert.equal(derivedStatus([unchanged, unchanged], 0.5), "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE");
  assert.equal(derivedStatus([unchanged, calibrated], 0.5), "CALIBRATED");
  assert.equal(derivedStatus([calibrated, { status: "INSUFFICIENT_EVIDENCE" }], 0.5), "INSUFFICIENT_EVIDENCE");
  assert.equal(derivedStatus([{ status: "REVIEW_REQUIRED" }, { status: "INSUFFICIENT_EVIDENCE" }, calibrated], 0.5), "REVIEW_REQUIRED");
  assert.equal(derivedStatus([], null), "CALIBRATED", "nothing to derive from is not evidence of anything; callers never derive from an empty set");
});

void test("DV13: a cell no fixture could measure borrows the most conservative CALIBRATED value of the other role (BINDABLE_THEN_WEAK_DONORS) and is labelled INSUFFICIENT_EVIDENCE", () => {
  // STATIC_PROP is CALIBRATED on two fixtures (fewer than the three that bind a role); ENVIRONMENT_MODULE has no applicable fixture at all.
  const spec: Spec = (role, tier) => (role === "STATIC_PROP" ? { value: tier === "Conservative" ? 0.0005 : 0.001, applicable: 2 } : { value: null, status: "NOT_APPLICABLE", applicable: 0 });
  const raw = rawCells(spec);
  const strict = assembleTierRelevanceTable({ family: "gate", raw, direction: "LOWER_IS_MORE_CONSERVATIVE", minimumFixturesForRoleVariation: 3, closeOverRelevance: true, closeOverTier: true, closure: "COVER_BENIGN" });
  assert.equal(strict.cells.get(dCellKey("ENVIRONMENT_MODULE", "Conservative", "CLOSE_VIEW"))?.value, null, "the default behaviour borrows only from bindable donors, so nothing is invented");

  const weak = assembleTierRelevanceTable({ family: "gate", raw, direction: "LOWER_IS_MORE_CONSERVATIVE", minimumFixturesForRoleVariation: 3, closeOverRelevance: true, closeOverTier: true, closure: "COVER_BENIGN", borrowing: "BINDABLE_THEN_WEAK_DONORS" });
  for (const tier of D_TIERS) {
    for (const relevance of D_MEASURED_RELEVANCES) {
      const env = weak.cells.get(dCellKey("ENVIRONMENT_MODULE", tier, relevance));
      const prop = weak.cells.get(dCellKey("STATIC_PROP", tier, relevance));
      assert.ok(env !== undefined && prop !== undefined);
      assert.equal(env.value, prop.value, `${tier}/${relevance}: the donor's value`);
      assert.equal(env.status, "INSUFFICIENT_EVIDENCE", "the borrowed cell says it has no evidence of its own");
      assert.equal(env.derivation, "BORROWED_FROM_MEASURED_ROLE");
      assert.equal(env.rawStatus, "NOT_APPLICABLE", "the raw selection stays visible");
      assert.equal(env.rawValue, null);
      assert.ok(env.note?.includes("INSUFFICIENT_EVIDENCE") === true, "the note records why");
      assert.equal(prop.status, "CALIBRATED", "the donor is untouched");
      assert.equal(prop.derivation, "MEASURED");
    }
  }
  assert.equal(weak.cells.get(dCellKey("UNSPECIFIED", "Conservative", "CLOSE_VIEW"))?.status, "INSUFFICIENT_EVIDENCE", "an UNSPECIFIED entry is as weak as the weakest cell it derives from");
  assert.ok(proveMonotonicity("gate", weak.cells, "LOWER_IS_MORE_CONSERVATIVE").every((proof) => proof.holds));
});

void test("DV14: weak donors never override a cell that HAS evidence of its own (a NONE with evidence, or any applicable fixture) and never chain from another borrowed cell", () => {
  const withNone: Spec = (role) => (role === "STATIC_PROP" ? { value: 0.001, applicable: 2 } : { value: null, status: "NONE_WITH_EVIDENCE", applicable: 0 });
  const kept = assembleTierRelevanceTable({ family: "gate", raw: rawCells(withNone), direction: "LOWER_IS_MORE_CONSERVATIVE", minimumFixturesForRoleVariation: 3, closeOverRelevance: false, closeOverTier: false, closure: "COVER_BENIGN", borrowing: "BINDABLE_THEN_WEAK_DONORS" });
  // NONE_WITH_EVIDENCE with zero applicable fixtures and a null value is indistinguishable from "nothing measured" by value alone, so the rule keys on the cell
  // having NO applicable fixture: that cell IS weak-borrowed (a gate limit must be a number). The cell below has an applicable fixture and stays empty.
  assert.equal(kept.cells.get(dCellKey("ENVIRONMENT_MODULE", "Balanced", "MID_VIEW"))?.derivation, "BORROWED_FROM_MEASURED_ROLE");
  const measuredNone: Spec = (role) => (role === "STATIC_PROP" ? { value: 0.001, applicable: 2 } : { value: null, status: "NONE_WITH_EVIDENCE", applicable: 3 });
  const untouched = assembleTierRelevanceTable({ family: "gate", raw: rawCells(measuredNone), direction: "LOWER_IS_MORE_CONSERVATIVE", minimumFixturesForRoleVariation: 3, closeOverRelevance: false, closeOverTier: false, closure: "COVER_BENIGN", borrowing: "BINDABLE_THEN_WEAK_DONORS" });
  assert.equal(untouched.cells.get(dCellKey("ENVIRONMENT_MODULE", "Balanced", "MID_VIEW"))?.value, null, "a cell with applicable fixtures keeps its own evidence-based NONE");
  assert.equal(untouched.cells.get(dCellKey("ENVIRONMENT_MODULE", "Balanced", "MID_VIEW"))?.derivation, "MEASURED");
  // Both roles empty: nothing to borrow from, nothing invented.
  const bothEmpty = assembleTierRelevanceTable({ family: "gate", raw: rawCells(() => ({ value: null, status: "NOT_APPLICABLE", applicable: 0 })), direction: "LOWER_IS_MORE_CONSERVATIVE", minimumFixturesForRoleVariation: 3, closeOverRelevance: true, closeOverTier: true, closure: "COVER_BENIGN", borrowing: "BINDABLE_THEN_WEAK_DONORS" });
  for (const cell of bothEmpty.cells.values()) assert.equal(cell.value, null, `${cell.role}/${cell.tier}/${cell.relevance}`);
});

void test("DV15: borrowing NONE leaves unquantized cells empty but still derives the UNSPECIFIED role and relevance entries from the cells that have a value", () => {
  // An attribute limit: ENVIRONMENT_MODULE is not quantized (empty, NONE_WITH_EVIDENCE), STATIC_PROP has a limit.
  const spec: Spec = (role, tier, relevance) => (role === "STATIC_PROP" ? { value: 0.01 * (1 + tierIndex(tier)) + 0.001 * relevanceIndex(relevance), applicable: 2 } : { value: null, status: "NONE_WITH_EVIDENCE", applicable: 0 });
  const { cells } = assembleTierRelevanceTable({ family: "attr", raw: rawCells(spec), direction: "LOWER_IS_MORE_CONSERVATIVE", minimumFixturesForRoleVariation: 0, closeOverRelevance: false, closeOverTier: false, closure: "COVER_BENIGN", borrowing: "NONE" });
  assert.equal(cells.get(dCellKey("ENVIRONMENT_MODULE", "Conservative", "CLOSE_VIEW"))?.value, null, "no borrowing: the attribute is not quantized for this role");
  assert.equal(cells.get(dCellKey("ENVIRONMENT_MODULE", "Conservative", "UNSPECIFIED"))?.value, null);
  for (const tier of D_TIERS) {
    for (const relevance of D_RELEVANCES) {
      const unspecifiedRole = cells.get(dCellKey("UNSPECIFIED", tier, relevance));
      const prop = cells.get(dCellKey("STATIC_PROP", tier, relevance));
      assert.ok(unspecifiedRole !== undefined && prop !== undefined);
      assert.ok(unspecifiedRole.value !== null, `${tier}/${relevance}: an UNSPECIFIED role has a limit wherever any measured role has one`);
      assert.equal(unspecifiedRole.value, prop.value, "the lowest (most conservative) limit of the measured roles");
      assert.equal(unspecifiedRole.status, "CALIBRATED", "an empty NONE_WITH_EVIDENCE contributor does not weaken a number it did not contribute to");
    }
  }
  assert.ok(proveMonotonicity("attr", cells, "LOWER_IS_MORE_CONSERVATIVE").filter((proof) => proof.axis === "ROLE_UNSPECIFIED" || proof.axis === "RELEVANCE_UNSPECIFIED").every((proof) => proof.holds));
});

void test("DV16: a derived NUMBER is never labelled NOT_APPLICABLE: a valueless NOT_APPLICABLE contributor does not weaken it, a valueless one still labels a derived NONE", () => {
  const notApplicable = { status: "NOT_APPLICABLE" as const, value: null };
  const calibrated = { status: "CALIBRATED" as const, value: 0.5 };
  assert.equal(derivedStatus([calibrated, notApplicable], 0.5), "CALIBRATED");
  assert.equal(derivedStatus([notApplicable, calibrated], 0.5), "CALIBRATED");
  assert.equal(derivedStatus([notApplicable, notApplicable], null), "NOT_APPLICABLE", "nothing was derived: it stays not applicable");
  assert.equal(derivedStatus([calibrated, { status: "NOT_APPLICABLE" as const }], 0.5), "NOT_APPLICABLE", "a contributor that does not state its value is always counted");
  assert.equal(derivedStatus([{ status: "INSUFFICIENT_EVIDENCE" as const, value: 0.5 }, notApplicable], 0.5), "INSUFFICIENT_EVIDENCE", "real weakness still dominates");
});

void test("DV17: NONE (do not quantize) is the MOST conservative state in a precision family: never borrowed over, inherited by UNSPECIFIED, never coarsened by closure", () => {
  // STATIC_PROP: no tested step is safe (NONE with 15 applicable fixtures). ENVIRONMENT_MODULE: a calibrated step that gets coarser with the level. Lower step = finer.
  const spec: Spec = (role, tier) => (role === "STATIC_PROP" ? { value: null, status: "NONE_WITH_EVIDENCE", applicable: 15 } : { value: 0.001 * 2 ** tierIndex(tier), applicable: 6 });
  const raw = rawCells(spec);
  const options = { family: "precision.POSITION", raw, direction: "LOWER_IS_MORE_CONSERVATIVE" as const, minimumFixturesForRoleVariation: 3, closeOverRelevance: true, closeOverTier: true, closure: "TOWARD_CONSERVATIVE" as const };

  // The legacy reading (an empty value is "no value") lets the other role's step replace the NONE: a LOOSENING of what the evidence says.
  const legacy = assembleTierRelevanceTable(options);
  assert.notEqual(legacy.cells.get(dCellKey("STATIC_PROP", "Conservative", "CLOSE_VIEW"))?.value, null, "this is exactly the defect the NONE semantics fixes");

  const { cells, findings } = assembleTierRelevanceTable({ ...options, nullMeaning: "MOST_CONSERVATIVE" });
  for (const tier of D_TIERS) {
    for (const relevance of D_RELEVANCES) {
      const prop = cells.get(dCellKey("STATIC_PROP", tier, relevance));
      assert.equal(prop?.value, null, `STATIC_PROP/${tier}/${relevance} stays NONE`);
      assert.notEqual(prop?.derivation, "BORROWED_FROM_MEASURED_ROLE", "a NONE is never overridden by another role's step");
      assert.equal(cells.get(dCellKey("UNSPECIFIED", tier, relevance))?.value, null, `UNSPECIFIED/${tier}/${relevance} inherits the NONE (a step is never applied where a measured role needs none)`);
      assert.equal(cells.get(dCellKey("UNSPECIFIED", tier, relevance))?.status, "NONE_WITH_EVIDENCE");
      assert.notEqual(cells.get(dCellKey("ENVIRONMENT_MODULE", tier, relevance))?.value, null, "the role whose evidence found a step keeps its step");
    }
  }
  assert.deepEqual(findings, [], "nothing needed closure");
  assert.ok(proveMonotonicity("precision.POSITION", cells, "LOWER_IS_MORE_CONSERVATIVE", "MOST_CONSERVATIVE").every((proof) => proof.holds));
});

void test("DV18: with NONE as the most conservative state closure raises the more conservative neighbour to NONE, and the proofs detect a coarser neighbour of a NONE or an UNSPECIFIED that quantizes where a role needs none", () => {
  // Medium is NONE while High (the finer, more conservative level) has a step: High must be at least as conservative as Medium, i.e. NONE.
  const spec: Spec = (_role, tier) => (tier === "Balanced" ? { value: null, status: "NONE_WITH_EVIDENCE", applicable: 6 } : { value: 0.001 * 2 ** tierIndex(tier), applicable: 6 });
  const { cells, findings } = assembleTierRelevanceTable({ family: "precision.POSITION", raw: rawCells(spec), direction: "LOWER_IS_MORE_CONSERVATIVE", minimumFixturesForRoleVariation: 3, closeOverRelevance: false, closeOverTier: true, closure: "TOWARD_CONSERVATIVE", nullMeaning: "MOST_CONSERVATIVE" });
  const high = cells.get(dCellKey("STATIC_PROP", "Conservative", "CLOSE_VIEW"));
  assert.equal(high?.value, null, "the more conservative level is NONE too");
  assert.equal(high?.closureApplied, true);
  assert.equal(high?.derivation, "MONOTONICITY_CLOSURE");
  assert.equal(high?.rawValue, 0.001, "the measured value stays visible");
  assert.ok(findings.some((finding) => finding.startsWith("MONOTONICITY_CLOSURE_APPLIED") && finding.includes("STATIC_PROP/Conservative/CLOSE_VIEW")));
  assert.notEqual(cells.get(dCellKey("STATIC_PROP", "Aggressive", "CLOSE_VIEW"))?.value, null, "a coarser level that HAS a step is not touched: a NONE finer neighbour is allowed");
  assert.ok(proveMonotonicity("precision.POSITION", cells, "LOWER_IS_MORE_CONSERVATIVE", "MOST_CONSERVATIVE").every((proof) => proof.holds), "the closed table is monotone");

  const broken = new Map(cells);
  const coarse = cells.get(dCellKey("STATIC_PROP", "Conservative", "CLOSE_VIEW"));
  assert.ok(coarse !== undefined);
  broken.set(dCellKey("STATIC_PROP", "Conservative", "CLOSE_VIEW"), { ...coarse, value: 0.001 });
  const proofs = proveMonotonicity("precision.POSITION", broken, "LOWER_IS_MORE_CONSERVATIVE", "MOST_CONSERVATIVE");
  assert.ok(proofs.some((proof) => proof.axis === "TIER" && !proof.holds), "a numeric step finer-labelled than a NONE neighbour is a violation");
  const unspecified = cells.get(dCellKey("UNSPECIFIED", "Balanced", "CLOSE_VIEW"));
  assert.ok(unspecified !== undefined);
  const loosened = new Map(cells);
  loosened.set(dCellKey("UNSPECIFIED", "Balanced", "CLOSE_VIEW"), { ...unspecified, value: 0.5 });
  assert.ok(proveMonotonicity("precision.POSITION", loosened, "LOWER_IS_MORE_CONSERVATIVE", "MOST_CONSERVATIVE").some((proof) => proof.axis === "ROLE_UNSPECIFIED" && !proof.holds), "an UNSPECIFIED that quantizes where a measured role is NONE is detected");
  // The default reading is untouched: with an empty value meaning "no value" the same table (High numeric, Medium empty) makes no tier violation.
  assert.ok(proveMonotonicity("gate", broken, "LOWER_IS_MORE_CONSERVATIVE").filter((proof) => proof.axis === "TIER" && proof.fixed === "STATIC_PROP/CLOSE_VIEW").every((proof) => proof.holds));
});
