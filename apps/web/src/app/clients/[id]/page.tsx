import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiGet, ClientSchema, configured, Id, NoteListSchema } from "@/lib/api";
import { when } from "@/lib/format";
import { ClientForm, RecommendationForm } from "../../forms";
import { ChecksBadges, Empty, NeedsKey, StatusBadge, Table, Td } from "../../ui";

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  if (!configured()) return <NeedsKey />;
  const id = Id.safeParse((await params).id);
  if (!id.success) notFound();
  const [client, list] = await Promise.all([
    apiGet(`/v1/clients/${id.data}`, ClientSchema),
    apiGet(`/v1/notes?clientId=${id.data}&limit=50`, NoteListSchema),
  ]);
  if (!client) notFound();
  const notes = list?.notes ?? [];
  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link href="/clients" className="text-sm underline">
          All clients
        </Link>
        <h1 className="text-2xl font-semibold">{client.label}</h1>
      </div>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">New recommendation</h2>
        <RecommendationForm clientId={client.id} />
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Notes</h2>
        <Table
          head={["Recommendation", "Checks", "Opened", "Status"]}
          {...(notes.length ? {} : { empty: <Empty cols={4}>No notes yet.</Empty> })}
        >
          {notes.map((n) => (
            <tr key={n.id}>
              <Td className="break-words">
                <Link href={`/notes/${n.id}`} className="underline-offset-2 hover:underline">
                  {n.summary}
                </Link>
              </Td>
              <Td>
                <ChecksBadges blocks={n.blocks} warnings={n.warnings} />
              </Td>
              <Td className="whitespace-nowrap text-xs">{when(n.createdAt)}</Td>
              <Td>
                <StatusBadge status={n.status} />
              </Td>
            </tr>
          ))}
        </Table>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Profile</h2>
        <ClientForm client={client} />
      </section>
    </div>
  );
}
