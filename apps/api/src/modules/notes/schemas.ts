import { z } from "zod";
import { line } from "../../lib/params.js";

const amount = z.number().finite().positive().max(1e10);
/** Free text the advisor wrote. Several lines are fine; control characters are not. */
const prose = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f]*$/, "has control characters");

export const PRODUCT_RISK = ["low", "medium", "high", "speculative"] as const;
export const LIQUIDITY = ["daily", "monthly", "locked"] as const;

const Trade = z.object({
  kind: z.literal("trade"),
  product: line(120),
  productRisk: z.enum(PRODUCT_RISK),
  amount,
  liquidity: z.enum(LIQUIDITY),
  /** Years the money cannot be taken out. Only for locked products. */
  lockupYears: z.number().int().min(0).max(30).default(0),
  /** Options, structured notes, leverage, private funds and the like. */
  complex: z.boolean().default(false),
  rationale: prose(2000).default(""),
});
const Rollover = z.object({
  kind: z.literal("rollover"),
  fromPlan: line(120),
  amount,
  /** All-in yearly cost as a percentage of assets, in the plan and in the IRA. */
  planCostPct: z.number().min(0).max(5),
  iraCostPct: z.number().min(0).max(5),
  rationale: prose(2000).default(""),
});
export const Recommendation = z.discriminatedUnion("kind", [Trade, Rollover]);
export type Recommendation = z.infer<typeof Recommendation>;
export type Trade = z.infer<typeof Trade>;

export const NoteBody = z.object({ clientId: z.number().int().positive(), recommendation: Recommendation });
export const TextBody = z.object({ text: prose(20_000).min(1), baseVersion: z.number().int().positive() });
export const ApproveBody = z.object({
  approver: line(80),
  /** The codes of every warning the approver read and accepts. */
  acknowledged: z.array(z.string().max(40)).max(20).default([]),
});
export const STATUSES = ["drafting", "review", "approved"] as const;
export type Status = (typeof STATUSES)[number];
