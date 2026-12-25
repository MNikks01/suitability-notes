import { z } from "zod";
import { line } from "../../lib/params.js";

const money = z.number().finite().min(-1e12).max(1e12);
export const EXPERIENCE = ["none", "limited", "good", "extensive"] as const;
export const RISK_TOLERANCE = ["conservative", "moderate", "growth", "aggressive"] as const;
export const LIQUIDITY_NEEDS = ["low", "medium", "high"] as const;
export const OBJECTIVES = ["preservation", "income", "growth", "speculation"] as const;

/** What the advisor learned about the client: the facts a recommendation has to fit. */
export const Profile = z.object({
  age: z.number().int().min(18).max(110),
  annualIncome: money.min(0),
  netWorth: money,
  liquidNetWorth: money.min(0),
  experience: z.enum(EXPERIENCE),
  riskTolerance: z.enum(RISK_TOLERANCE),
  timeHorizonYears: z.number().int().min(0).max(60),
  liquidityNeeds: z.enum(LIQUIDITY_NEEDS),
  objective: z.enum(OBJECTIVES),
});
export type Profile = z.infer<typeof Profile>;

export const ClientBody = Profile.extend({ label: line(120) });
export type ClientBody = z.infer<typeof ClientBody>;
