import { describe, it, expect } from "vitest";
import { performance, totalPerformance, fiscalQuarter, quarterlySeries, projectRag, milestoneProgress, indicatorStatus, financialProgress, expectedProgress } from "@/lib/budget-math";

describe("budget math", () => {
  it("performance uses the revised budget when present", () => {
    const p = performance({ appropriation: 1000, revised: 800, released: 600, spent: 400 });
    expect(p.budget).toBe(800);
    expect(p.performance).toBe(50);
    expect(p.releaseRate).toBe(75);
    expect(p.utilisation).toBeCloseTo(66.667, 2);
    expect(p.variance).toBe(400);
    expect(p.variancePct).toBe(-50);
  });
  it("falls back to appropriation and handles zero budgets", () => {
    expect(performance({ appropriation: 500, revised: null, released: 0, spent: 250 }).performance).toBe(50);
    const z = performance({ appropriation: 0, released: 0, spent: 10 });
    expect(z.performance).toBeNull();
    expect(z.releaseRate).toBeNull();
  });
  it("totals are summed before computing ratios (never averaged)", () => {
    const t = totalPerformance([{ appropriation: 100, released: 100, spent: 100 }, { appropriation: 900, released: 0, spent: 0 }]);
    expect(t.budget).toBe(1000);
    expect(t.performance).toBe(10); // not (100% + 0%) / 2
  });
  it("fiscal quarters follow the configured start month", () => {
    expect(fiscalQuarter("2026-01-15", 1)).toBe(1);
    expect(fiscalQuarter("2026-12-31", 1)).toBe(4);
    expect(fiscalQuarter("2026-04-01", 4)).toBe(1);
    expect(fiscalQuarter("2026-03-31", 4)).toBe(4);
    expect(fiscalQuarter("2026-10-01", 7)).toBe(2);
  });
  it("quarterly series is cumulative", () => {
    const s = quarterlySeries([{ quarter: 1, amount: 10 }, { quarter: 3, amount: 5 }, { quarter: 1, amount: 2 }]);
    expect(s.quarterly).toEqual([12, 0, 5, 0]);
    expect(s.cumulative).toEqual([12, 12, 17, 17]);
  });
  it("RAG compares physical progress with elapsed time", () => {
    const rules = { ragGreenGap: 10, ragAmberGap: 25 };
    const today = new Date("2026-07-01T00:00:00Z");
    const base = { status: "ongoing", startDate: "2026-01-01", endDate: "2026-12-31" };
    expect(expectedProgress(base.startDate, base.endDate, today)).toBeCloseTo(49.6, 0);
    expect(projectRag({ ...base, physicalProgress: 45 }, rules, today)).toBe("green");
    expect(projectRag({ ...base, physicalProgress: 30 }, rules, today)).toBe("amber");
    expect(projectRag({ ...base, physicalProgress: 10 }, rules, today)).toBe("red");
    expect(projectRag({ ...base, status: "completed", physicalProgress: 10 }, rules, today)).toBe("green");
    expect(projectRag({ ...base, status: "abandoned", physicalProgress: 90 }, rules, today)).toBe("red");
    expect(projectRag({ ...base, startDate: null, physicalProgress: 0 }, rules, today)).toBe("grey");
  });
  it("milestone progress is weighted; financial progress is capped", () => {
    expect(milestoneProgress([{ weight: 1, progress: 100 }, { weight: 3, progress: 0 }])).toBe(25);
    expect(milestoneProgress([])).toBe(0);
    expect(financialProgress(150, 100)).toBe(100);
    expect(financialProgress(10, 0)).toBe(0);
  });
  it("indicator status handles increasing and decreasing indicators", () => {
    expect(indicatorStatus({ direction: "increase", baselineValue: 50 }, 100, 95)).toEqual({ status: "on_track", achievement: 90 });
    expect(indicatorStatus({ direction: "increase", baselineValue: 50 }, 100, 75).status).toBe("off_track");
    expect(indicatorStatus({ direction: "decrease", baselineValue: 100, }, 50, 65)).toEqual({ status: "at_risk", achievement: 70 });
    expect(indicatorStatus({ direction: "increase", baselineValue: 0 }, null, 5).status).toBe("no_data");
  });
});
