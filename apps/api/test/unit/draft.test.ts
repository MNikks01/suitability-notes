import { describe, expect, it } from "vitest";
import type { Trade } from "../../src/modules/notes/schemas.js";
import { byTemplate, compose, describe as describeRec, type Subject } from "../../src/modules/notes/draft.js";

const trade: Trade = {
  kind: "trade",
  product: "Fund",
  productRisk: "high",
  amount: 40_000,
  liquidity: "locked",
  lockupYears: 5,
  complex: false,
  rationale: "Adds\nreal assets.",
};
const subject: Subject = {
  label: "Hale household",
  profile: {
    age: 58,
    annualIncome: 185_000,
    netWorth: 1_400_000,
    liquidNetWorth: 320_000,
    experience: "good",
    riskTolerance: "moderate",
    timeHorizonYears: 12,
    liquidityNeeds: "low",
    objective: "growth",
  },
  recommendation: trade,
  flags: [{ code: "risk_above_tolerance", level: "warn", message: "Too risky." }],
};

describe("note layout", () => {
  it("describes recommendations", () => {
    expect(describeRec(subject.recommendation)).toBe("buy $40,000 of Fund (high risk, locked for 5 years)");
    expect(describeRec({ ...trade, liquidity: "daily", complex: true })).toBe(
      "buy $40,000 of Fund (high risk, can be sold on any business day, complex)",
    );
  });
  it("lays out the template draft and says what is missing", () => {
    const text = compose(subject, byTemplate(subject));
    expect(text.split("\n").slice(0, 3)).toEqual([
      "Suitability note: Hale household",
      "Recommendation: buy $40,000 of Fund (high risk, locked for 5 years).",
      "",
    ]);
    expect(text).toContain("- Net worth $1,400,000, of which $320,000 liquid");
    expect(text).toContain("Why it fits\n- Adds real assets.");
    expect(text).toContain("- The money is locked for 5 years.");
    expect(text).toContain("- Not recorded yet: add the alternatives considered");
    expect(text).toContain("- Warning (risk_above_tolerance): Too risky. Response: Not addressed yet.");
  });
  it("puts each answer next to its check", () => {
    const text = compose(subject, {
      fit: ["f"],
      risks: ["r"],
      alternatives: ["a"],
      addressed: [{ code: "risk_above_tolerance", how: "Kept small." }],
    });
    expect(text).toContain("Response: Kept small.");
    expect(compose({ ...subject, flags: [] }, byTemplate(subject))).toContain("- No suitability checks were raised.");
  });
});
