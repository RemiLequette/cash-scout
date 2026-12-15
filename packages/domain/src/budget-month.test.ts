import { describe, expect, it } from "vitest";
import {
  budgetMonth,
  monthKept,
  positionOf,
  shiftToKeep,
  yearBounds,
  yearMonth,
  yearMonthEnd,
  yearMonths,
  yearOf,
} from "./budget-month.js";

describe("budgetMonth", () => {
  it("is the month of the date", () => {
    expect(budgetMonth("2026-10-31", false)).toBe("2026-10");
  });

  it("shifted, is the month before up to the 15th and the month after from the 16th", () => {
    expect(budgetMonth("2026-11-15", true)).toBe("2026-10");
    expect(budgetMonth("2026-11-16", true)).toBe("2026-12");
  });

  it("crosses years", () => {
    expect(budgetMonth("2026-12-31", true)).toBe("2027-01");
    expect(budgetMonth("2027-01-01", true)).toBe("2026-12");
  });
});

describe("shiftToKeep", () => {
  it("shifts a date that left its month", () => {
    expect(shiftToKeep("2026-10-31", "2026-11")).toBe(true);
    expect(shiftToKeep("2026-12-02", "2026-11")).toBe(true);
  });

  it("does not shift a date inside the month", () => {
    expect(shiftToKeep("2026-11-01", "2026-11")).toBe(false);
  });

  it("does not shift when a shift cannot reach the month", () => {
    expect(shiftToKeep("2026-10-10", "2026-11")).toBe(false);
    expect(shiftToKeep("2026-09-30", "2026-11")).toBe(false);
  });
});

describe("monthKept", () => {
  it("stays in the month meant while a shift reaches it", () => {
    expect(monthKept("2026-10-31", "2026-11")).toBe("2026-11");
    expect(monthKept("2026-11-03", "2026-11")).toBe("2026-11");
    expect(monthKept("2026-10-10", "2026-11")).toBe("2026-10");
    expect(monthKept("2026-10-31", null)).toBe("2026-10");
  });
});

describe("the year of a book", () => {
  it("is the calendar year by default", () => {
    expect(yearOf("2026-03")).toBe(2026);
    expect(positionOf("2026-03")).toBe(3);
    expect(yearMonths(2026)[0]).toBe("2026-01");
  });

  it("begins in the starting month and is named after the year it begins in", () => {
    expect(yearOf("2026-07", 7)).toBe(2026);
    expect(yearOf("2027-06-30", 7)).toBe(2026);
    expect(yearOf("2026-06", 7)).toBe(2025);
    expect(positionOf("2026-07", 7)).toBe(1);
    expect(positionOf("2027-06", 7)).toBe(12);
    expect(positionOf("2026-12", 7)).toBe(6);
  });

  it("lists its 12 months across the calendar years", () => {
    const months = yearMonths(2026, 7);
    expect(months).toHaveLength(12);
    expect(months[0]).toBe("2026-07");
    expect(months[5]).toBe("2026-12");
    expect(months[6]).toBe("2027-01");
    expect(months[11]).toBe("2027-06");
    expect(yearMonth(2026, 12, 7)).toBe("2027-06");
  });

  it("has its first and last days", () => {
    expect(yearBounds(2026, 7)).toEqual({ first: "2026-07-01", last: "2027-06-30" });
    expect(yearBounds(2026)).toEqual({ first: "2026-01-01", last: "2026-12-31" });
    expect(yearMonthEnd(2027, 8, 7)).toBe("2028-02-29");
  });
});
