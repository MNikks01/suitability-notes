import type { Logger } from "pino";
import type { Metrics } from "../../lib/metrics.js";
import { backoffMs } from "../../lib/retry.js";
import { blocking, warnings } from "./checks.js";
import { LlmError, type Llm } from "./claude.js";
import { byTemplate, compose, GAPS } from "./draft.js";
import type { DraftJob, Guard, NoteRepository } from "./repository.js";

/** What must be true of a note, as it is at approval, before anyone can sign it off. */
export const approvalGuard =
  (acknowledged: string[]): Guard =>
  (note) => {
    if (note.status !== "review") return note.status === "approved" ? "The note is already approved" : "The note is still being drafted";
    const blocks = blocking(note.flags);
    if (blocks.length) return `Change the recommendation first: ${blocks.map((f) => f.code).join(", ")} blocks approval`;
    const text = note.versions.at(-1)?.text ?? "";
    const gaps = Object.values(GAPS).filter((g) => text.includes(g));
    if (gaps.length) return `Fill in what the draft left open first: ${gaps.map((g) => `"${g}"`).join(", ")}`;
    if (note.findings.length) return `Remove wording that promises a result first: ${note.findings.map((f) => `"${f.phrase}"`).join(", ")}`;
    const missing = warnings(note.flags).filter((f) => !acknowledged.includes(f.code));
    if (missing.length) return `Accept every warning first: ${missing.map((f) => f.code).join(", ")}`;
    return null;
  };

export interface DraftDeps {
  repo: NoteRepository;
  llm: Llm;
  metrics: Metrics;
  log: Logger;
  maxAttempts: number;
  signal?: AbortSignal;
}

/** Drafts one note: Claude when a key is set, the template otherwise or when the model keeps failing, so a note is never stuck. */
export async function runDraft(job: DraftJob, d: DraftDeps): Promise<void> {
  if (d.llm.enabled) {
    try {
      const content = await d.llm.draft(job.subject, d.signal);
      d.metrics.llmCalls.inc({ status: "ok" });
      if (await d.repo.drafted(job, compose(job.subject, content), "claude")) d.metrics.drafted.inc({ by: "claude" });
      return;
    } catch (err) {
      if (!(err instanceof LlmError)) throw err;
      d.metrics.llmCalls.inc({ status: "failed" });
      if (d.signal?.aborted) return; // shutting down: the lease runs out and another worker picks it up
      if (err.retryable && job.attempts < d.maxAttempts) {
        d.log.warn({ noteId: job.id, err: err.message }, "model call failed; will retry");
        return d.repo.retryDrafting(job, backoffMs(job.attempts));
      }
      d.log.warn({ noteId: job.id, err: err.message }, "model call failed; drafting from the template");
    }
  }
  if (await d.repo.drafted(job, compose(job.subject, byTemplate(job.subject)), "template")) d.metrics.drafted.inc({ by: "template" });
}
