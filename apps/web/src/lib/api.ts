import { z } from "zod";

const Env = z.object({
  API_URL: z.string().url().default("http://localhost:3000"),
  /** The team's API key. Read only on the server: pages and server actions call the API, the browser never does. */
  WEB_API_KEY: z.string().min(1).optional(),
});
const env = () => Env.parse({ API_URL: process.env.API_URL || undefined, WEB_API_KEY: process.env.WEB_API_KEY || undefined });

export const Id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const STATUSES = ["drafting", "review", "approved"] as const;
const Status = z.enum(STATUSES);
export type Status = z.infer<typeof Status>;
export const EXPERIENCE = ["none", "limited", "good", "extensive"] as const;
export const RISK_TOLERANCE = ["conservative", "moderate", "growth", "aggressive"] as const;
export const LIQUIDITY_NEEDS = ["low", "medium", "high"] as const;
export const OBJECTIVES = ["preservation", "income", "growth", "speculation"] as const;
export const PRODUCT_RISK = ["low", "medium", "high", "speculative"] as const;
export const LIQUIDITY = ["daily", "monthly", "locked"] as const;

const ProfileSchema = z.object({
  age: z.number(),
  annualIncome: z.number(),
  netWorth: z.number(),
  liquidNetWorth: z.number(),
  experience: z.enum(EXPERIENCE),
  riskTolerance: z.enum(RISK_TOLERANCE),
  timeHorizonYears: z.number(),
  liquidityNeeds: z.enum(LIQUIDITY_NEEDS),
  objective: z.enum(OBJECTIVES),
});
export type Profile = z.infer<typeof ProfileSchema>;
export const ClientSchema = ProfileSchema.extend({
  id: z.number(),
  label: z.string(),
  inReview: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Client = z.infer<typeof ClientSchema>;
export const ClientListSchema = z.object({ clients: z.array(ClientSchema), total: z.number() });

const FlagSchema = z.object({ code: z.string(), level: z.enum(["block", "warn"]), message: z.string() });
export type Flag = z.infer<typeof FlagSchema>;
const SummaryFields = {
  id: z.number(),
  status: Status,
  clientId: z.number(),
  clientLabel: z.string(),
  summary: z.string(),
  blocks: z.number(),
  warnings: z.number(),
  draftedBy: z.enum(["claude", "template"]).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
};
const NoteSummarySchema = z.object(SummaryFields);
export type NoteSummary = z.infer<typeof NoteSummarySchema>;
export const NoteListSchema = z.object({ notes: z.array(NoteSummarySchema), next: z.number().nullable() });
export const NoteSchema = z.object({
  ...SummaryFields,
  profile: ProfileSchema,
  flags: z.array(FlagSchema),
  findings: z.array(z.object({ phrase: z.string(), why: z.string() })),
  versions: z.array(z.object({ version: z.number(), author: z.string(), text: z.string(), createdAt: z.string() })),
  approvedVersion: z.number().nullable(),
  approvedBy: z.string().nullable(),
  approvedAt: z.string().nullable(),
  acknowledged: z.array(z.string()),
});
export type Note = z.infer<typeof NoteSchema>;
export const SummarySchema = z.object({ notes: z.record(Status, z.number()) });

const ErrorBody = z.object({
  error: z.string(),
  issues: z.object({ formErrors: z.array(z.string()), fieldErrors: z.record(z.string(), z.array(z.string())) }).optional(),
});

export class NotConfigured extends Error {}
export const configured = () => Boolean(env().WEB_API_KEY);

async function call(path: string, init: RequestInit, fetchImpl: typeof fetch): Promise<Response> {
  const { API_URL, WEB_API_KEY } = env();
  if (!WEB_API_KEY) throw new NotConfigured("WEB_API_KEY is not set");
  return fetchImpl(new URL(path, API_URL), {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: { authorization: `Bearer ${WEB_API_KEY}`, "content-type": "application/json", ...init.headers },
  });
}

/** Server-side GET validated against the contract above, so API drift fails here, not as a broken page. Null on 404. */
export async function apiGet<T>(path: string, schema: z.ZodType<T>, fetchImpl: typeof fetch = fetch): Promise<T | null> {
  const res = await call(path, {}, fetchImpl);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status} for ${path}`);
  return schema.parse(await res.json());
}

type Written = { ok: true; data: unknown } | { ok: false; error: string };
export const apiPost = (path: string, body: unknown, fetchImpl: typeof fetch = fetch) => send("POST", path, body, fetchImpl);
export const apiPut = (path: string, body: unknown, fetchImpl: typeof fetch = fetch) => send("PUT", path, body, fetchImpl);
export const apiDelete = (path: string, fetchImpl: typeof fetch = fetch) => send("DELETE", path, undefined, fetchImpl);

/** A write for server actions. A 4xx comes back as its message so the form can show it; 5xx throws. */
async function send(method: "POST" | "PUT" | "DELETE", path: string, body: unknown, fetchImpl: typeof fetch): Promise<Written> {
  const res = await call(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, fetchImpl);
  if (res.ok) return { ok: true, data: res.status === 204 ? null : await res.json() };
  if (res.status >= 500) throw new Error(`API ${res.status} for ${path}`);
  const parsed = ErrorBody.safeParse(await res.json().catch(() => null));
  if (!parsed.success) return { ok: false, error: `Request failed (${res.status})` };
  // A validation 400 names the fields at fault, e.g. "domains: is not a domain".
  const { error, issues } = parsed.data;
  const details = [...(issues?.formErrors ?? []), ...Object.entries(issues?.fieldErrors ?? {}).map(([f, ms]) => `${f}: ${ms.join(", ")}`)];
  return { ok: false, error: details.length ? details.join("; ") : error };
}
