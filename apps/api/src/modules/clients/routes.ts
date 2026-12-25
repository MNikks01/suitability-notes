import express, { Router, type RequestHandler } from "express";
import { z } from "zod";
import { IdParams, PageQuery } from "../../lib/params.js";
import type { ClientRepository } from "./repository.js";
import { ClientBody } from "./schemas.js";

const ListQuery = PageQuery.extend({ q: z.string().trim().max(120).optional() });
const TAKEN = { error: "A client with that label already exists" };

export function clientRoutes(deps: { repo: ClientRepository; authenticate: RequestHandler; idempotent: RequestHandler }): Router {
  const { repo, authenticate, idempotent } = deps;
  const router = Router();
  const json = express.json({ limit: "10kb" });

  router.get(
    "/v1/clients",
    authenticate,
    async (req, res) => void res.json(await repo.list(res.locals.apiKeyId!, ListQuery.parse(req.query))),
  );
  router.post("/v1/clients", authenticate, json, idempotent, async (req, res) => {
    const client = await repo.create(res.locals.apiKeyId!, ClientBody.parse(req.body));
    if (client === "taken") return void res.status(409).json(TAKEN);
    res.status(201).json(client);
  });
  router.get("/v1/clients/:id", authenticate, async (req, res) => {
    const client = await repo.get(res.locals.apiKeyId!, IdParams.parse(req.params).id);
    if (!client) return void res.status(404).json({ error: "Client not found" });
    res.json(client);
  });
  router.put("/v1/clients/:id", authenticate, json, async (req, res) => {
    const client = await repo.update(res.locals.apiKeyId!, IdParams.parse(req.params).id, ClientBody.parse(req.body));
    if (client === "taken") return void res.status(409).json(TAKEN);
    if (!client) return void res.status(404).json({ error: "Client not found" });
    res.json(client);
  });
  return router;
}
