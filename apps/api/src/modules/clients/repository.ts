import pg from "pg";
import type { ClientBody, Profile } from "./schemas.js";

export interface Client extends Profile {
  id: number;
  label: string;
  /** Notes waiting for review. */
  inReview: number;
  createdAt: string;
  updatedAt: string;
}
interface Row {
  id: number;
  label: string;
  age: number;
  annualIncome: string;
  netWorth: string;
  liquidNetWorth: string;
  experience: Profile["experience"];
  riskTolerance: Profile["riskTolerance"];
  timeHorizonYears: number;
  liquidityNeeds: Profile["liquidityNeeds"];
  objective: Profile["objective"];
  inReview: number;
  createdAt: Date;
  updatedAt: Date;
}
const SELECT = `SELECT c.id::int, c.label, c.age, c.annual_income AS "annualIncome", c.net_worth AS "netWorth",
  c.liquid_net_worth AS "liquidNetWorth", c.experience, c.risk_tolerance AS "riskTolerance", c.time_horizon_years AS "timeHorizonYears",
  c.liquidity_needs AS "liquidityNeeds", c.objective, c.created_at AS "createdAt", c.updated_at AS "updatedAt",
  (SELECT count(*)::int FROM notes n WHERE n.client_id = c.id AND n.status = 'review') AS "inReview"
  FROM clients c`;
// pg returns numeric as a string so no precision is lost; these amounts fit a double.
const toClient = (r: Row): Client => ({
  ...r,
  annualIncome: Number(r.annualIncome),
  netWorth: Number(r.netWorth),
  liquidNetWorth: Number(r.liquidNetWorth),
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});
const values = (b: ClientBody) => [
  b.label,
  b.age,
  b.annualIncome,
  b.netWorth,
  b.liquidNetWorth,
  b.experience,
  b.riskTolerance,
  b.timeHorizonYears,
  b.liquidityNeeds,
  b.objective,
];
const taken = (err: unknown) => err instanceof pg.DatabaseError && err.code === "23505";

export class ClientRepository {
  constructor(private readonly pool: pg.Pool) {}

  async list(
    apiKeyId: number,
    o: { q?: string | undefined; limit: number; offset: number },
  ): Promise<{ clients: Client[]; total: number }> {
    const like = o.q ? `%${o.q.replace(/[\\%_]/g, "\\$&")}%` : null;
    const where = "WHERE c.api_key_id = $1 AND ($2::text IS NULL OR c.label ILIKE $2)";
    const [rows, total] = await Promise.all([
      this.pool.query<Row>(`${SELECT} ${where} ORDER BY lower(c.label) LIMIT $3 OFFSET $4`, [apiKeyId, like, o.limit, o.offset]),
      this.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM clients c ${where}`, [apiKeyId, like]),
    ]);
    return { clients: rows.rows.map(toClient), total: total.rows[0]!.n };
  }

  async get(apiKeyId: number, id: number): Promise<Client | undefined> {
    const { rows } = await this.pool.query<Row>(`${SELECT} WHERE c.id = $1 AND c.api_key_id = $2`, [id, apiKeyId]);
    return rows[0] && toClient(rows[0]);
  }

  async create(apiKeyId: number, b: ClientBody): Promise<Client | "taken"> {
    try {
      const { rows } = await this.pool.query<{ id: number }>(
        `INSERT INTO clients (api_key_id, label, age, annual_income, net_worth, liquid_net_worth, experience, risk_tolerance,
           time_horizon_years, liquidity_needs, objective) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id::int`,
        [apiKeyId, ...values(b)],
      );
      return (await this.get(apiKeyId, rows[0]!.id))!;
    } catch (err) {
      if (taken(err)) return "taken";
      throw err;
    }
  }

  /** A changed profile applies to new notes only: each note keeps the profile it was opened with. */
  async update(apiKeyId: number, id: number, b: ClientBody): Promise<Client | "taken" | undefined> {
    try {
      const { rowCount } = await this.pool.query(
        `UPDATE clients SET label = $3, age = $4, annual_income = $5, net_worth = $6, liquid_net_worth = $7, experience = $8,
           risk_tolerance = $9, time_horizon_years = $10, liquidity_needs = $11, objective = $12, updated_at = now()
         WHERE id = $1 AND api_key_id = $2`,
        [id, apiKeyId, ...values(b)],
      );
      return rowCount === 1 ? this.get(apiKeyId, id) : undefined;
    } catch (err) {
      if (taken(err)) return "taken";
      throw err;
    }
  }
}
