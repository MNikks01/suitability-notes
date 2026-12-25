import { describe, expect, it } from "vitest";
import type { Profile } from "../../src/modules/clients/schemas.js";
import { checkSuitability } from "../../src/modules/notes/checks.js";
import { Recommendation } from "../../src/modules/notes/schemas.js";

const profile: Profile = {
  age: 45,
  annualIncome: 120_000,
  netWorth: 800_000,
  liquidNetWorth: 200_000,
  experience: "good",
  riskTolerance: "growth",
  timeHorizonYears: 15,
  liquidityNeeds: "low",
  objective: "growth",
};
const trade = (o: object = {}) =>
  Recommendation.parse({ kind: "trade", product: "Fund", productRisk: "medium", amount: 20_000, liquidity: "daily", ...o });
const codes = (p: Partial<Profile>, r: Recommendation) => checkSuitability({ ...profile, ...p }, r).map((f) => `${f.code}:${f.level}`);

describe("checkSuitability", () => {
  it("raises nothing for a recommendation that fits", () => expect(codes({}, trade())).toEqual([]));
  it("compares product risk with risk tolerance", () => {
    expect(codes({ riskTolerance: "moderate" }, trade({ productRisk: "high" }))).toEqual(["risk_above_tolerance:warn"]);
    expect(codes({ riskTolerance: "conservative" }, trade({ productRisk: "high" }))).toEqual(["risk_above_tolerance:block"]);
    expect(codes({ riskTolerance: "aggressive" }, trade({ productRisk: "speculative" }))).toEqual([]);
  });
  it("checks lock-ups and short horizons", () => {
    expect(codes({ timeHorizonYears: 4 }, trade({ liquidity: "locked", lockupYears: 5 }))).toEqual(["lockup_beyond_horizon:block"]);
    expect(codes({ timeHorizonYears: 5 }, trade({ liquidity: "locked", lockupYears: 5 }))).toEqual([]);
    expect(codes({ timeHorizonYears: 2 }, trade({ productRisk: "high" }))).toEqual(["short_horizon:warn"]);
  });
  it("measures concentration against liquid net worth, at 25% and 50%", () => {
    expect(codes({}, trade({ amount: 50_000 }))).toEqual([]);
    expect(codes({}, trade({ amount: 50_001 }))).toEqual(["concentration:warn"]);
    expect(codes({}, trade({ amount: 100_001 }))).toEqual(["concentration:block"]);
    expect(checkSuitability({ ...profile, liquidNetWorth: 0 }, trade())[0]).toMatchObject({ code: "concentration", level: "block" });
  });
  it("checks liquidity, objective, experience and age", () => {
    expect(codes({ liquidityNeeds: "high" }, trade({ liquidity: "monthly" }))).toEqual(["liquidity_needs:warn"]);
    expect(codes({ objective: "preservation", riskTolerance: "aggressive" }, trade())).toEqual(["objective_mismatch:warn"]);
    expect(codes({ objective: "income", riskTolerance: "aggressive" }, trade({ productRisk: "speculative" }))).toEqual([
      "objective_mismatch:warn",
    ]);
    expect(codes({ experience: "limited" }, trade({ complex: true }))).toEqual(["complex_product:warn"]);
    expect(codes({ age: 75 }, trade({ productRisk: "high" }))).toEqual(["older_client:warn"]);
  });
  it("asks a rollover that costs more for its reasons", () => {
    const rollover = (o: object) =>
      Recommendation.parse({ kind: "rollover", fromPlan: "Plan", amount: 100_000, planCostPct: 0.5, iraCostPct: 0.5, rationale: "", ...o });
    expect(codes({}, rollover({ rationale: "A long enough reason for the rollover, in writing." }))).toEqual([]);
    expect(codes({}, rollover({}))).toEqual(["rollover_no_reasons:block"]);
    const costly = checkSuitability(profile, rollover({ iraCostPct: 1, rationale: "A long enough reason for the rollover, in writing." }));
    expect(costly).toEqual([
      { code: "rollover_costs_more", level: "warn", message: expect.stringContaining("about $500 more a year on $100,000") },
    ]);
  });
});
