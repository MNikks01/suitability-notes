import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGet, configured, Id, NoteSchema } from "@/lib/api";
import { usd, when } from "@/lib/format";
import { quiet } from "@/lib/styles";
import { redraft } from "../../actions";
import { ApproveForm, AutoRefresh, TextForm } from "../../forms";
import { Badge, NeedsKey, StatusBadge } from "../../ui";

export const metadata: Metadata = { title: "Note" };

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  if (!configured()) return <NeedsKey />;
  const id = Id.safeParse((await params).id);
  if (!id.success) notFound();
  const note = await apiGet(`/v1/notes/${id.data}`, NoteSchema);
  if (!note) notFound();
  const latest = note.versions.at(-1);
  const approved = note.versions.find((v) => v.version === note.approvedVersion);
  const p = note.profile;
  const warnings = note.flags.filter((f) => f.level === "warn");
  return (
    <div className="space-y-6">
      {note.status === "drafting" ? <AutoRefresh seconds={2} /> : null}
      <div className="space-y-2">
        <Link href={`/clients/${note.clientId}`} className="text-sm underline">
          {note.clientLabel}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={note.status} />
          {note.draftedBy ? (
            <span className="text-xs text-zinc-600 dark:text-zinc-400">
              Drafted by {note.draftedBy === "claude" ? "Claude" : "the template"}
            </span>
          ) : null}
        </div>
        <h1 className="text-2xl font-semibold break-words">{note.summary[0]!.toUpperCase() + note.summary.slice(1)}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Profile when opened: age {p.age}, {p.riskTolerance} risk tolerance, {p.timeHorizonYears}-year horizon, {p.objective},{" "}
          {usd(p.liquidNetWorth)} liquid.
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Checks</h2>
        {note.flags.length ? (
          <ul className="space-y-2">
            {note.flags.map((f) => (
              <li key={f.code} className="flex items-start gap-2 text-sm">
                <Badge tone={f.level === "block" ? "bad" : "warn"}>{f.level === "block" ? "Blocks approval" : "Warning"}</Badge>
                <span>{f.message}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">No suitability checks were raised.</p>
        )}
      </section>

      {note.findings.length ? (
        <section className="space-y-2 rounded-lg border border-red-300 p-4 dark:border-red-900" aria-label="Promising wording">
          <h2 className="font-semibold text-red-800 dark:text-red-300">Wording that promises a result</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {note.findings.map((f) => (
              <li key={f.phrase}>
                &ldquo;{f.phrase}&rdquo; {f.why}.
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {note.status === "drafting" ? <p className="text-sm">Drafting the note…</p> : null}
      {note.status === "review" && latest ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Note, version {latest.version}</h2>
            <TextForm key={latest.version} id={note.id} text={latest.text} baseVersion={latest.version} />
            <form action={redraft}>
              <input type="hidden" name="id" value={note.id} />
              <button className={quiet}>Draft again from the start</button>
            </form>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Approve</h2>
            <ApproveForm id={note.id} warnings={warnings} />
          </section>
        </div>
      ) : null}
      {note.status === "approved" && approved ? (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Approved note, version {approved.version}</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Approved by {note.approvedBy} on {note.approvedAt ? when(note.approvedAt) : ""}
            {note.acknowledged.length ? `, accepting ${note.acknowledged.join(", ")}` : ""}. It can no longer change.
          </p>
          <pre className="overflow-x-auto rounded-lg border border-zinc-200 p-4 text-xs leading-5 whitespace-pre-wrap dark:border-zinc-800">
            {approved.text}
          </pre>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">History</h2>
        <ol className="space-y-1 text-sm">
          {note.versions.map((v) => (
            <li key={v.version}>
              Version {v.version},{" "}
              {v.author === "advisor" ? "edited by an advisor" : `drafted by ${v.author === "claude" ? "Claude" : "the template"}`},{" "}
              {when(v.createdAt)}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
