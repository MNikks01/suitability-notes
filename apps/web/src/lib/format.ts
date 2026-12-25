/** "2026-12-22T09:00:00Z" as "22 Dec 2026, 09:00" in UTC, so the server and the browser agree. */
export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** "1,200" or "1200" as a number; anything else as NaN, so the API names the field that is wrong. */
const num = (s: string) => (s === "" ? Number.NaN : Number(s.replace(/[,$\s]/g, "")));

type Read = (name: string) => string;

/** The client form as the API's body. */
export const clientBody = (read: Read) => ({
  label: read("label"),
  age: num(read("age")),
  annualIncome: num(read("annualIncome")),
  netWorth: num(read("netWorth")),
  liquidNetWorth: num(read("liquidNetWorth")),
  experience: read("experience"),
  riskTolerance: read("riskTolerance"),
  timeHorizonYears: num(read("timeHorizonYears")),
  liquidityNeeds: read("liquidityNeeds"),
  objective: read("objective"),
});

/** The recommendation form as the API's body: a trade or a rollover. */
export function recommendationBody(read: Read) {
  const common = { amount: num(read("amount")), rationale: read("rationale") };
  if (read("kind") === "rollover")
    return {
      kind: "rollover",
      fromPlan: read("fromPlan"),
      planCostPct: num(read("planCostPct")),
      iraCostPct: num(read("iraCostPct")),
      ...common,
    };
  const liquidity = read("liquidity");
  return {
    kind: "trade",
    product: read("product"),
    productRisk: read("productRisk"),
    liquidity,
    lockupYears: liquidity === "locked" ? num(read("lockupYears")) : 0,
    complex: read("complex") === "on",
    ...common,
  };
}
