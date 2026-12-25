import type pg from "pg";
import { z } from "zod";
import { transaction } from "../../lib/tx.js";
import type { Client } from "../clients/repository.js";
import { Profile } from "../clients/schemas.js";
import type { Flag } from "./checks.js";
import { describe, type Subject } from "./draft.js";
import { findPromises, type Finding } from "./language.js";
import { Recommendation, type Status } from "./schemas.js";

const Flags = z.array(z.object({ code: z.string(), level: z.enum(["block", "warn"]), message: z.string() }));

export interface Version {
  version: number;
  author: string;
  text: string;
  createdAt: string;
}
export interface NoteSummary {
  id: number;
  status: Status;
  clientId: number;
  clientLabel: string;
  summary: string;
  blocks: number;
  warnings: number;
  draftedBy: "claude" | "template" | null;
  createdAt: string;
  updatedAt: string;
}
export interface Note extends NoteSummary {
  recommendation: Recommendation;
  profile: Profile;
  flags: Flag[];
  /** Promising wording in the latest text. */
  findings: Finding[];
  versions: Version[];
  approvedVersion: number | null;
  approvedBy: string | null;
  approvedAt: string | null;
  acknowledged: string[];
}
interface Row {
  id: number;
  status: Status;
  clientId: number;
  clientLabel: string;
  recommendation: unknown;
  profile: unknown;
  flags: unknown;
  draftedBy: "claude" | "template" | null;
  approvedVersion: number | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  acknowledged: string[];
  createdAt: Date;
  updatedAt: Date;
}
const SELECT = `SELECT n.id::int, n.status, n.client_id::int AS "clientId", c.label AS "clientLabel", n.recommendation, n.profile, n.flags,
  n.drafted_by AS "draftedBy", n.approved_version AS "approvedVersion", n.approved_by AS "approvedBy", n.approved_at AS "approvedAt",
  n.acknowledged, n.created_at AS "createdAt", n.updated_at AS "updatedAt" FROM notes n JOIN clients c ON c.id = n.client_id`;

function toSummary(r: Row): NoteSummary & { recommendation: Recommendation; profile: Profile; flags: Flag[] } {
  // Validated when written; parsed again so the types come from the schema, not a cast.
  const recommendation = Recommendation.parse(r.recommendation);
  const flags = Flags.parse(r.flags);
  return {
    id: r.id,
    status: r.status,
    clientId: r.clientId,
    clientLabel: r.clientLabel,
    summary: describe(recommendation),
    blocks: flags.filter((f) => f.level === "block").length,
    warnings: flags.filter((f) => f.level === "warn").length,
    draftedBy: r.draftedBy,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    recommendation,
    profile: Profile.parse(r.profile),
    flags,
  };
}
const brief = (r: Row): NoteSummary => {
  const { recommendation: _r, profile: _p, flags: _f, ...s } = toSummary(r);
  return s;
};

export interface DraftJob {
  id: number;
  attempts: number;
  subject: Subject;
}
export type Guard = (note: Note) => string | null;

export class NoteRepository {
  constructor(private readonly pool: pg.Pool) {}

  async create(apiKeyId: number, client: Client, recommendation: Recommendation, flags: Flag[]): Promise<Note> {
    const { label: _l, id: _i, inReview: _n, createdAt: _c, updatedAt: _u, ...profile } = client;
    const { rows } = await this.pool.query<{ id: number }>(
      "INSERT INTO notes (api_key_id, client_id, recommendation, profile, flags) VALUES ($1, $2, $3, $4, $5) RETURNING id::int",
      [apiKeyId, client.id, JSON.stringify(recommendation), JSON.stringify(Profile.parse(profile)), JSON.stringify(flags)],
    );
    return (await this.get(apiKeyId, rows[0]!.id))!;
  }

  /** Newest first; before is the id of the last note on the previous page. */
  async list(
    apiKeyId: number,
    o: { status?: Status | undefined; clientId?: number | undefined; limit: number; before?: number | undefined },
  ): Promise<NoteSummary[]> {
    const { rows } = await this.pool.query<Row>(
      `${SELECT} WHERE n.api_key_id = $1 AND ($2::text IS NULL OR n.status = $2) AND ($3::bigint IS NULL OR n.client_id = $3)
       AND ($4::bigint IS NULL OR n.id < $4) ORDER BY n.id DESC LIMIT $5`,
      [apiKeyId, o.status ?? null, o.clientId ?? null, o.before ?? null, o.limit],
    );
    return rows.map(brief);
  }

  async get(apiKeyId: number, id: number, db: pg.Pool | pg.PoolClient = this.pool, lock = false): Promise<Note | undefined> {
    const { rows } = await db.query<Row>(`${SELECT} WHERE n.id = $1 AND n.api_key_id = $2${lock ? " FOR UPDATE OF n" : ""}`, [
      id,
      apiKeyId,
    ]);
    if (!rows[0]) return undefined;
    const versions = await db.query<{ version: number; author: string; text: string; createdAt: Date }>(
      'SELECT version, author, text, created_at AS "createdAt" FROM note_versions WHERE note_id = $1 ORDER BY version',
      [id],
    );
    const latest = versions.rows.at(-1);
    return {
      ...toSummary(rows[0]),
      findings: latest ? findPromises(latest.text) : [],
      versions: versions.rows.map((v) => ({ ...v, createdAt: v.createdAt.toISOString() })),
      approvedVersion: rows[0].approvedVersion,
      approvedBy: rows[0].approvedBy,
      approvedAt: rows[0].approvedAt?.toISOString() ?? null,
      acknowledged: rows[0].acknowledged,
    };
  }

  async counts(apiKeyId: number): Promise<Record<Status, number>> {
    const { rows } = await this.pool.query<{ status: Status; n: number }>(
      "SELECT status, count(*)::int AS n FROM notes WHERE api_key_id = $1 GROUP BY status",
      [apiKeyId],
    );
    const counts: Record<Status, number> = { drafting: 0, review: 0, approved: 0 };
    for (const r of rows) counts[r.status] = r.n;
    return counts;
  }

  /** An advisor's edit, as a new version. stale: someone saved another version since baseVersion was read. */
  async saveText(apiKeyId: number, id: number, text: string, baseVersion: number): Promise<Note | "missing" | "locked" | "stale"> {
    return transaction(this.pool, async (db) => {
      const note = await this.get(apiKeyId, id, db, true);
      if (!note) return "missing";
      if (note.status !== "review") return "locked";
      const latest = note.versions.at(-1)?.version ?? 0;
      if (latest !== baseVersion) return "stale";
      await db.query("INSERT INTO note_versions (note_id, version, text, author) VALUES ($1, $2, $3, 'advisor')", [id, latest + 1, text]);
      await db.query("UPDATE notes SET updated_at = now() WHERE id = $1", [id]);
      return (await this.get(apiKeyId, id, db))!;
    });
  }

  /** Back to the drafter, for a fresh draft. Earlier versions stay. */
  async redraft(apiKeyId: number, id: number): Promise<Note | "missing" | "locked"> {
    const { rowCount } = await this.pool.query(
      "UPDATE notes SET status = 'drafting', attempts = 0, run_after = now(), updated_at = now() WHERE id = $1 AND api_key_id = $2 AND status = 'review'",
      [id, apiKeyId],
    );
    const note = await this.get(apiKeyId, id);
    if (!note) return "missing";
    return rowCount === 1 ? note : "locked";
  }

  /** Approves the latest version if guard finds nothing wrong with the note as it is now, under a row lock. */
  async approve(
    apiKeyId: number,
    id: number,
    approver: string,
    acknowledged: string[],
    guard: Guard,
  ): Promise<Note | "missing" | { refused: string }> {
    return transaction(this.pool, async (db) => {
      const note = await this.get(apiKeyId, id, db, true);
      if (!note) return "missing";
      const refused = guard(note);
      if (refused) return { refused };
      await db.query(
        `UPDATE notes SET status = 'approved', approved_version = $2, approved_by = $3, approved_at = now(), acknowledged = $4, updated_at = now()
         WHERE id = $1`,
        [id, note.versions.at(-1)!.version, approver, acknowledged.filter((c) => note.flags.some((f) => f.code === c))],
      );
      return (await this.get(apiKeyId, id, db))!;
    });
  }

  async claimDrafting(limit: number, leaseMs: number): Promise<DraftJob[]> {
    const { rows } = await this.pool.query<{
      id: number;
      attempts: number;
      label: string;
      profile: unknown;
      recommendation: unknown;
      flags: unknown;
    }>(
      `WITH due AS (SELECT id FROM notes WHERE status = 'drafting' AND run_after <= now() ORDER BY run_after LIMIT $1 FOR UPDATE SKIP LOCKED)
       UPDATE notes n SET attempts = n.attempts + 1, run_after = now() + make_interval(secs => $2::float8 / 1000)
       FROM due, clients c WHERE n.id = due.id AND c.id = n.client_id
       RETURNING n.id::int, n.attempts, c.label, n.profile, n.recommendation, n.flags`,
      [limit, leaseMs],
    );
    return rows.map((r) => ({
      id: r.id,
      attempts: r.attempts,
      subject: {
        label: r.label,
        profile: Profile.parse(r.profile),
        recommendation: Recommendation.parse(r.recommendation),
        flags: Flags.parse(r.flags),
      },
    }));
  }

  /** Stores the draft as the next version. False if another worker took the job over. */
  async drafted(job: DraftJob, text: string, by: "claude" | "template"): Promise<boolean> {
    return transaction(this.pool, async (db) => {
      const { rowCount } = await db.query(
        "UPDATE notes SET status = 'review', drafted_by = $3, updated_at = now() WHERE id = $1 AND status = 'drafting' AND attempts = $2",
        [job.id, job.attempts, by],
      );
      if (rowCount !== 1) return false;
      await db.query(
        `INSERT INTO note_versions (note_id, version, text, author)
         SELECT $1, COALESCE(max(version), 0) + 1, $2, $3 FROM note_versions WHERE note_id = $1`,
        [job.id, text, by],
      );
      return true;
    });
  }

  async retryDrafting(job: DraftJob, delayMs: number): Promise<void> {
    await this.pool.query(
      "UPDATE notes SET run_after = now() + make_interval(secs => $3::float8 / 1000) WHERE id = $1 AND status = 'drafting' AND attempts = $2",
      [job.id, job.attempts, delayMs],
    );
  }

  async backlog(): Promise<number> {
    const { rows } = await this.pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM notes WHERE status = 'drafting' AND run_after <= now()",
    );
    return rows[0]!.n;
  }
}
