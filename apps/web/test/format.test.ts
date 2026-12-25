import { describe, expect, it } from "vitest";
import { clientBody, recommendationBody, usd, when } from "@/lib/format";

const reader = (values: Record<string, string>) => (name: string) => values[name] ?? "";

describe("format", () => {
  it("writes dates in UTC and dollars without cents", () => {
    expect(when("2026-12-22T09:05:00Z")).toBe("22 Dec 2026, 09:05");
    expect(usd(1234567.6)).toBe("$1,234,568");
  });
  it("reads the client form, keeping a bad number visible to the API", () => {
    const body = clientBody(
      reader({ label: "Hale", age: "58", annualIncome: "$185,000", netWorth: "1 400 000", liquidNetWorth: "", experience: "good" }),
    );
    expect(body).toMatchObject({ label: "Hale", age: 58, annualIncome: 185_000, netWorth: 1_400_000, experience: "good" });
    expect(body.liquidNetWorth).toBeNaN();
  });
  it("reads a trade or a rollover", () => {
    expect(
      recommendationBody(
        reader({
          kind: "trade",
          product: "Fund",
          productRisk: "high",
          amount: "40,000",
          liquidity: "locked",
          lockupYears: "5",
          complex: "on",
        }),
      ),
    ).toEqual({
      kind: "trade",
      product: "Fund",
      productRisk: "high",
      liquidity: "locked",
      lockupYears: 5,
      complex: true,
      amount: 40_000,
      rationale: "",
    });
    expect(recommendationBody(reader({ kind: "trade", liquidity: "daily", lockupYears: "9" }))).toMatchObject({
      lockupYears: 0,
      complex: false,
    });
    expect(
      recommendationBody(
        reader({ kind: "rollover", fromPlan: "401(k)", amount: "250000", planCostPct: "0.35", iraCostPct: "1.1", rationale: "r" }),
      ),
    ).toEqual({
      kind: "rollover",
      fromPlan: "401(k)",
      planCostPct: 0.35,
      iraCostPct: 1.1,
      amount: 250_000,
      rationale: "r",
    });
  });
});
