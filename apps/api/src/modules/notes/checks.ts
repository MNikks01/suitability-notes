import type { Profile } from "../clients/schemas.js";
import type { Recommendation } from "./schemas.js";

export interface Flag {
  code: string;
  /** block: cannot be approved as it stands. warn: can be, once someone accepts it and the note explains it. */
  level: "block" | "warn";
  message: string;
}

const TOLERANCE = { conservative: 1, moderate: 2, growth: 3, aggressive: 4 } as const;
const RISK = { low: 1, medium: 2, high: 3, speculative: 4 } as const;
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

/**
 * Suitability checks a compliance reviewer would ask about, from the profile and the recommendation alone.
 * They are prompts for the note, not a verdict: a warning is fine when the note says why.
 */
export function checkSuitability(p: Profile, r: Recommendation): Flag[] {
  const flags: Flag[] = [];
  const add = (code: string, level: Flag["level"], message: string) => flags.push({ code, level, message });

  if (r.kind === "rollover") {
    const extra = ((r.iraCostPct - r.planCostPct) / 100) * r.amount;
    if (extra > 0)
      add(
        "rollover_costs_more",
        "warn",
        `The IRA costs ${r.iraCostPct}% a year against ${r.planCostPct}% in the plan: about ${usd(extra)} more a year on ${usd(r.amount)}.`,
      );
    if (r.rationale.length < 40)
      add("rollover_no_reasons", "block", "A rollover needs the specific reasons it is in the client's best interest, in writing.");
    return flags;
  }

  const risk = RISK[r.productRisk];
  const tolerance = TOLERANCE[p.riskTolerance];
  if (risk > tolerance)
    add(
      "risk_above_tolerance",
      risk - tolerance >= 2 ? "block" : "warn",
      `A ${r.productRisk}-risk product for a client whose risk tolerance is ${p.riskTolerance}.`,
    );
  if (r.liquidity === "locked" && r.lockupYears > p.timeHorizonYears)
    add("lockup_beyond_horizon", "block", `Locked for ${r.lockupYears} years; the client's time horizon is ${p.timeHorizonYears}.`);
  if (risk >= 3 && p.timeHorizonYears < 3)
    add("short_horizon", "warn", `A ${r.productRisk}-risk product with a time horizon of ${p.timeHorizonYears} years.`);

  const share = p.liquidNetWorth > 0 ? r.amount / p.liquidNetWorth : Infinity;
  if (share > 0.25)
    add(
      "concentration",
      share > 0.5 ? "block" : "warn",
      p.liquidNetWorth > 0
        ? `${usd(r.amount)} is ${pct(share)} of the client's liquid net worth of ${usd(p.liquidNetWorth)}.`
        : "The client has no liquid net worth on file.",
    );
  if (p.liquidityNeeds === "high" && r.liquidity !== "daily")
    add(
      "liquidity_needs",
      "warn",
      `The client needs access to cash, and this product is ${r.liquidity === "locked" ? "locked" : "redeemable monthly"}.`,
    );
  if (p.objective === "preservation" && risk >= 2)
    add("objective_mismatch", "warn", `The client's objective is preserving capital; this product is ${r.productRisk} risk.`);
  if (p.objective === "income" && risk === 4)
    add("objective_mismatch", "warn", "The client's objective is income; this product is speculative.");
  if (r.complex && (p.experience === "none" || p.experience === "limited"))
    add("complex_product", "warn", `A complex product for a client with ${p.experience} investment experience.`);
  if (p.age >= 75 && risk >= 3) add("older_client", "warn", `A ${r.productRisk}-risk product for a client aged ${p.age}.`);
  return flags;
}

export const blocking = (flags: Flag[]) => flags.filter((f) => f.level === "block");
export const warnings = (flags: Flag[]) => flags.filter((f) => f.level === "warn");
