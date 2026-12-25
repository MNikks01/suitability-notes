import type { Profile } from "../clients/schemas.js";
import type { Flag } from "./checks.js";
import type { Recommendation } from "./schemas.js";

/** What a drafter writes; the layout around it is fixed, so every note reads the same way. */
export interface Content {
  fit: string[];
  risks: string[];
  alternatives: string[];
  /** How the note answers each check, by its code. */
  addressed: { code: string; how: string }[];
}
export interface Subject {
  label: string;
  profile: Profile;
  recommendation: Recommendation;
  flags: Flag[];
}

/** What the template writes where only the advisor can fill in; a note that still holds one cannot be approved. */
export const GAPS = { unanswered: "Not addressed yet.", reasons: "Not written yet:", alternatives: "Not recorded yet:" } as const;

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const LIQUIDITY = { daily: "can be sold on any business day", monthly: "can be redeemed monthly", locked: "is locked" } as const;

export function describe(r: Recommendation): string {
  if (r.kind === "rollover") return `roll over ${usd(r.amount)} from ${r.fromPlan} to an IRA`;
  const terms = r.liquidity === "locked" ? `locked for ${r.lockupYears} years` : LIQUIDITY[r.liquidity];
  return `buy ${usd(r.amount)} of ${r.product} (${r.productRisk} risk, ${terms}${r.complex ? ", complex" : ""})`;
}

const list = (items: string[]) => items.map((i) => `- ${i}`).join("\n");

export function compose(s: Subject, c: Content): string {
  const p = s.profile;
  const how = new Map(c.addressed.map((a) => [a.code, a.how]));
  const checks = s.flags.length
    ? list(
        s.flags.map(
          (f) =>
            `${f.level === "block" ? "Blocks approval" : "Warning"} (${f.code}): ${f.message} Response: ${how.get(f.code) ?? GAPS.unanswered}`,
        ),
      )
    : "- No suitability checks were raised.";
  return [
    `Suitability note: ${s.label}`,
    `Recommendation: ${describe(s.recommendation)}.`,
    "",
    "Client profile",
    list([
      `Age ${p.age}, annual income ${usd(p.annualIncome)}`,
      `Net worth ${usd(p.netWorth)}, of which ${usd(p.liquidNetWorth)} liquid`,
      `Risk tolerance ${p.riskTolerance}; time horizon ${p.timeHorizonYears} years; liquidity needs ${p.liquidityNeeds}`,
      `Objective ${p.objective}; investment experience ${p.experience}`,
    ]),
    "",
    "Why it fits",
    list(c.fit),
    "",
    "Risks and costs",
    list(c.risks),
    "",
    "Alternatives considered",
    list(c.alternatives),
    "",
    "Checks",
    checks,
  ].join("\n");
}

/** Without a model: the facts on file, the advisor's own reasons, and every gap said plainly. */
export function byTemplate(s: Subject): Content {
  const r = s.recommendation;
  const fit = r.rationale
    ? [r.rationale.replace(/\s+/g, " ")]
    : [`${GAPS.reasons} say why this fits the client's objective, risk tolerance and time horizon.`];
  if (r.kind === "rollover")
    return {
      fit,
      risks: [
        `Costs: ${r.planCostPct}% a year in the plan, ${r.iraCostPct}% a year in the IRA.`,
        "The plan's own protections, investment menu and services are given up.",
      ],
      alternatives: [
        "Leave the money in the plan.",
        "Move it to a new employer's plan, if there is one.",
        "Take it as cash, with tax and any early-withdrawal penalty.",
      ],
      addressed: [],
    };
  return {
    fit,
    risks: [
      `${r.productRisk[0]!.toUpperCase()}${r.productRisk.slice(1)} risk: the value can fall, and the client could get back less than ${usd(r.amount)}.`,
      r.liquidity === "locked" ? `The money is locked for ${r.lockupYears} years.` : `The product ${LIQUIDITY[r.liquidity]}.`,
      ...(r.complex ? ["A complex product: its terms need explaining to the client."] : []),
    ],
    alternatives: [`${GAPS.alternatives} add the alternatives considered and why they were set aside.`],
    addressed: [],
  };
}
