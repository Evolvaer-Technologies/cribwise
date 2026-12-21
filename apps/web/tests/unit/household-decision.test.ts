import { describe, expect, it } from "vitest";
import {
  allocationApprovalsComplete,
  calculateHouseholdAllocation,
  detectHouseholdConflicts,
  evaluateHouseholdCandidate,
  type HouseholdMemberPreferences,
} from "../../lib/household-decision";
import { listingCandidate } from "../../lib/comparison-decision";

const memberA = "00000000-0000-4000-8000-000000000001";
const memberB = "00000000-0000-4000-8000-000000000002";
const memberC = "00000000-0000-4000-8000-000000000003";

describe("household decision engine", () => {
  it("finds conflicting hard constraints without rewriting member requirements", () => {
    const members: HouseholdMemberPreferences[] = [
      { memberId: memberA, hardConstraints: [{ id: "a", field: "weekly_rent", operator: "at_most", value: 100 }], weightedPreferences: [] },
      { memberId: memberB, hardConstraints: [{ id: "b", field: "weekly_rent", operator: "at_least", value: 120 }], weightedPreferences: [] },
      { memberId: memberC, hardConstraints: [{ id: "c", field: "area", operator: "equals", value: "Leeds" }], weightedPreferences: [] },
      { memberId: "00000000-0000-4000-8000-000000000004", hardConstraints: [{ id: "d", field: "area", operator: "equals", value: "York" }], weightedPreferences: [] },
    ];
    expect(detectHouseholdConflicts(members)).toMatchObject([
      { field: "weekly_rent", memberIds: [memberA, memberB] },
      { field: "area", memberIds: [memberC, "00000000-0000-4000-8000-000000000004"] },
    ]);
    expect(members[0].hardConstraints[0].value).toBe(100);
  });

  it("uses maximin fairness and keeps missing member scores out of the known-score average", () => {
    const candidate = listingCandidate({ id: "home", label: "Home", weeklyRent: 100 });
    const members: HouseholdMemberPreferences[] = [
      { memberId: memberA, hardConstraints: [], weightedPreferences: [{
        id: "rent", field: "weekly_rent", desiredValue: 100, weight: 1, direction: "match", source: "explicit",
      }] },
      { memberId: memberB, hardConstraints: [], weightedPreferences: [{
        id: "rent", field: "weekly_rent", desiredValue: 200, weight: 1, direction: "match", source: "explicit",
      }] },
      { memberId: memberC, hardConstraints: [], weightedPreferences: [] },
    ];
    const balanced = evaluateHouseholdCandidate(candidate, members, [], 1);
    const average = evaluateHouseholdCandidate(candidate, members, [], 0);
    expect(balanced.collectiveSuitability).toBe(0);
    expect(balanced.scoredMembers).toBe(2);
    expect(balanced.memberCount).toBe(3);
    expect(average.collectiveSuitability).toBe(50);
    expect(() => evaluateHouseholdCandidate(candidate, members, [], 1.1)).toThrow(/Fairness/);
  });

  it("leaves shared constraints pending until every current member agrees and reports unknown facts", () => {
    const candidate = listingCandidate({ id: "home", label: "Home" });
    const member: HouseholdMemberPreferences = { memberId: memberA, hardConstraints: [], weightedPreferences: [] };
    const requirement = {
      id: "beds", createdBy: "a",
      constraint: { id: "beds", field: "bedrooms" as const, operator: "at_least" as const, value: 2 },
      approvals: [{ memberId: memberA, agreed: true }],
    };
    expect(evaluateHouseholdCandidate(candidate, [member, { ...member, memberId: memberB }], [requirement], 0)
      .sharedRequirementResults[0]).toMatchObject({ status: "pending", satisfied: null });
    const unanimous = { ...requirement, approvals: [...requirement.approvals, { memberId: memberB, agreed: true }] };
    const unknownResult = evaluateHouseholdCandidate(
      candidate, [member, { ...member, memberId: memberB }], [unanimous], 0,
    );
    expect(unknownResult.sharedRequirementResults[0]).toMatchObject({ status: "agreed", satisfied: null });
    expect(unknownResult.mandatoryStatus).toBe("unknown");
    expect(unknownResult.evidenceCoverage).toMatchObject({ covered: 0, percent: 0 });
    expect(unknownResult.evidenceCoverage.relevant).toBeGreaterThan(0);
    expect(unknownResult.limitations).toContain(
      "At least one mandatory requirement is unknown because the property evidence is missing or conflicting.",
    );
    expect(evaluateHouseholdCandidate(candidate, [member], [{
      ...requirement, approvals: [{ memberId: memberA, agreed: false }],
    }], 0).sharedRequirementResults[0].status).toBe("declined");
    const violated = evaluateHouseholdCandidate(
      listingCandidate({ id: "priced-home", label: "Priced home", weeklyRent: 100 }),
      [member],
      [{
        ...requirement,
        constraint: { id: "rent-cap", field: "weekly_rent", operator: "at_most", value: 90 },
      }],
      0,
    );
    expect(violated.mandatoryStatus).toBe("violated");
    expect(violated.sharedRequirementResults[0]).toMatchObject({ status: "agreed", satisfied: 0 });
  });

  it("reconciles all allocation modes in minor units and handles remainders deterministically", () => {
    expect(calculateHouseholdAllocation([memberB, memberA, memberC], 10, "equal").shares).toEqual([
      { memberId: memberB, amountMinor: 3 },
      { memberId: memberA, amountMinor: 4 },
      { memberId: memberC, amountMinor: 3 },
    ]);
    expect(calculateHouseholdAllocation([memberA, memberB], 101, "custom", {
      [memberA]: 70, [memberB]: 31,
    }).totalMinor).toBe(101);
    expect(calculateHouseholdAllocation([memberA, memberB], 101, "room", {
      [memberA]: 70, [memberB]: 31,
    }).shares).toEqual([{ memberId: memberA, amountMinor: 70 }, { memberId: memberB, amountMinor: 31 }]);
    expect(calculateHouseholdAllocation([memberA, memberB, memberC], 10, "proportional", {
      [memberA]: 1, [memberB]: 1, [memberC]: 1,
    }).shares).toEqual([
      { memberId: memberA, amountMinor: 4 },
      { memberId: memberB, amountMinor: 3 },
      { memberId: memberC, amountMinor: 3 },
    ]);
    expect(calculateHouseholdAllocation([memberA, memberB, memberC], 101, "hybrid", {
      [memberA]: 20, [memberB]: 30, [memberC]: 40,
    }).shares).toEqual([
      { memberId: memberA, amountMinor: 24 },
      { memberId: memberB, amountMinor: 34 },
      { memberId: memberC, amountMinor: 43 },
    ]);
    expect(() => calculateHouseholdAllocation([memberA, memberB], 101, "custom", {
      [memberA]: 70, [memberB]: 30,
    })).toThrow(/add up/);
    expect(() => calculateHouseholdAllocation([memberA, memberB], 101, "custom", {
      [memberA]: -1, [memberB]: 102,
    })).toThrow(/whole-penny/);
    expect(() => calculateHouseholdAllocation([memberA, memberB], 101, "proportional", {
      [memberA]: 0, [memberB]: 0,
    })).toThrow(/greater than zero/);
    expect(() => calculateHouseholdAllocation([memberA, memberB], 101, "hybrid", {
      [memberA]: 70, [memberB]: 32,
    })).toThrow(/exceed/);
  });

  it("requires unanimous allocation approval from exactly the current members", () => {
    expect(allocationApprovalsComplete([memberA, memberB], [
      { memberId: memberA, agreed: true }, { memberId: memberB, agreed: true },
    ])).toBe(true);
    expect(allocationApprovalsComplete([memberA, memberB], [
      { memberId: memberA, agreed: true }, { memberId: memberB, agreed: false },
    ])).toBe(false);
    expect(allocationApprovalsComplete([memberA, memberB], [
      { memberId: memberA, agreed: true }, { memberId: memberC, agreed: true },
    ])).toBe(false);
  });
});
