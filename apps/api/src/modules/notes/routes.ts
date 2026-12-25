import express, { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { Metrics } from "../../lib/metrics.js";
import { IdParams } from "../../lib/params.js";
import type { ClientRepository } from "../clients/repository.js";
import { checkSuitability } from "./checks.js";
import type { NoteRepository } from "./repository.js";
import { ApproveBody, NoteBody, STATUSES, TextBody } from "./schemas.js";
import { approvalGuard } from "./service.js";

const ListQuery = z.object({
  status: z.enum(STATUSES).optional(),
  clientId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  before: z.coerce.number().int().positive().optional(),
});
const NOT_FOUND = { error: "Note not found" };
const LOCKED = { error: "Only a note in review can change" };

export function noteRoutes(deps: {
  repo: NoteRepository;
  clients: ClientRepository;
  metrics: Metrics;
  authenticate: RequestHandler;
  limit: RequestHandler;
  idempotent: RequestHandler;
}): Router {
  const { repo, clients, metrics, authenticate, limit, idempotent } = deps;
  const router = Router();
  const json = express.json({ limit: "64kb" });

  router.get("/v1/summary", authenticate, async (_req, res) => void res.json({ notes: await repo.counts(res.locals.apiKeyId!) }));
  router.get("/v1/notes", authenticate, async (req, res) => {
    const q = ListQuery.parse(req.query);
    const notes = await repo.list(res.locals.apiKeyId!, q);
    res.json({ notes, next: notes.length === q.limit ? notes.at(-1)!.id : null });
  });
  // Opening a note queues a model call, so it is limited per key.
  router.post("/v1/notes", authenticate, limit, json, idempotent, async (req, res) => {
    const { clientId, recommendation } = NoteBody.parse(req.body);
    const client = await clients.get(res.locals.apiKeyId!, clientId);
    if (!client) return void res.status(404).json({ error: "Client not found" });
    const note = await repo.create(res.locals.apiKeyId!, client, recommendation, checkSuitability(client, recommendation));
    metrics.notesOpened.inc({ kind: recommendation.kind });
    res.status(201).json(note);
  });
  router.get("/v1/notes/:id", authenticate, async (req, res) => {
    const note = await repo.get(res.locals.apiKeyId!, IdParams.parse(req.params).id);
    if (!note) return void res.status(404).json(NOT_FOUND);
    res.json(note);
  });
  router.put("/v1/notes/:id/text", authenticate, json, async (req, res) => {
    const { text, baseVersion } = TextBody.parse(req.body);
    const result = await repo.saveText(res.locals.apiKeyId!, IdParams.parse(req.params).id, text, baseVersion);
    if (result === "missing") return void res.status(404).json(NOT_FOUND);
    if (result === "locked") return void res.status(409).json(LOCKED);
    if (result === "stale") return void res.status(409).json({ error: "Someone saved a newer version: reload and edit that one" });
    res.json(result);
  });
  router.post("/v1/notes/:id/redraft", authenticate, limit, async (req, res) => {
    const result = await repo.redraft(res.locals.apiKeyId!, IdParams.parse(req.params).id);
    if (result === "missing") return void res.status(404).json(NOT_FOUND);
    if (result === "locked") return void res.status(409).json(LOCKED);
    res.json(result);
  });
  router.post("/v1/notes/:id/approve", authenticate, json, async (req, res) => {
    const { approver, acknowledged } = ApproveBody.parse(req.body);
    const result = await repo.approve(
      res.locals.apiKeyId!,
      IdParams.parse(req.params).id,
      approver,
      acknowledged,
      approvalGuard(acknowledged),
    );
    if (result === "missing") return void res.status(404).json(NOT_FOUND);
    if ("refused" in result) return void res.status(409).json({ error: result.refused });
    metrics.notesApproved.inc();
    res.json(result);
  });
  return router;
}
