import Link from "next/link";
import { apiGet, configured, NoteListSchema, STATUSES, SummarySchema, type Status } from "@/lib/api";
import { when } from "@/lib/format";
import { AutoRefresh } from "./forms";
import { ChecksBadges, Empty, NeedsKey, StatusBadge, Table, Td } from "./ui";

const PAGE = 25;
const TABS = [
  ["review", "In review"],
  ["drafting", "Drafting"],
  ["approved", "Approved"],
] as const;

export default async function Notes({ searchParams }: { searchParams: Promise<{ status?: string; before?: string }> }) {
  if (!configured()) return <NeedsKey />;
  const q = await searchParams;
  const status = STATUSES.find((s) => s === q.status) ?? "review";
  const before = /^\d{1,15}$/.test(q.before ?? "") ? `&before=${q.before}` : "";
  const [list, summary] = await Promise.all([
    apiGet(`/v1/notes?status=${status}&limit=${PAGE}${before}`, NoteListSchema),
    apiGet("/v1/summary", SummarySchema),
  ]);
  const notes = list?.notes ?? [];
  const counts: Partial<Record<Status, number>> = summary?.notes ?? {};
  return (
    <div className="space-y-6">
      {counts.drafting ? <AutoRefresh seconds={3} /> : null}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Suitability notes</h1>
        <Link href="/clients" className="text-sm underline">
          New recommendation
        </Link>
      </div>
      <nav aria-label="Filter" className="flex flex-wrap gap-4 text-sm">
        {TABS.map(([value, text]) => (
          <Link
            key={value}
            href={`/?status=${value}`}
            aria-current={value === status ? "page" : undefined}
            className={value === status ? "font-semibold" : "text-zinc-600 hover:underline dark:text-zinc-400"}
          >
            {text} ({counts[value] ?? 0})
          </Link>
        ))}
      </nav>
      <Table
        head={["Client", "Recommendation", "Checks", "Updated", "Status"]}
        {...(notes.length
          ? {}
          : { empty: <Empty cols={5}>{status === "review" ? "Nothing waiting for review." : "Nothing here."}</Empty> })}
      >
        {notes.map((n) => (
          <tr key={n.id}>
            <Td className="whitespace-nowrap font-medium">{n.clientLabel}</Td>
            <Td className="min-w-64 break-words">
              <Link href={`/notes/${n.id}`} className="underline-offset-2 hover:underline">
                {n.summary[0]!.toUpperCase() + n.summary.slice(1)}
              </Link>
              {n.draftedBy ? (
                <span className="block text-xs text-zinc-600 dark:text-zinc-400">
                  Drafted by {n.draftedBy === "claude" ? "Claude" : "the template"}
                </span>
              ) : null}
            </Td>
            <Td>
              <ChecksBadges blocks={n.blocks} warnings={n.warnings} />
            </Td>
            <Td className="whitespace-nowrap text-xs">{when(n.updatedAt)}</Td>
            <Td>
              <StatusBadge status={n.status} />
            </Td>
          </tr>
        ))}
      </Table>
      {list?.next ? (
        <Link href={`/?status=${status}&before=${list.next}`} className="text-sm underline">
          Older notes
        </Link>
      ) : null}
    </div>
  );
}
