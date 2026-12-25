import type { Metadata } from "next";
import Link from "next/link";
import { apiGet, ClientListSchema, configured } from "@/lib/api";
import { usd } from "@/lib/format";
import { ClientForm } from "../forms";
import { Empty, NeedsKey, pageOf, Pages, Table, Td } from "../ui";

export const metadata: Metadata = { title: "Clients" };
const PAGE = 50;

export default async function Clients({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  if (!configured()) return <NeedsKey />;
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 120);
  const page = pageOf(sp.page);
  const list = await apiGet(
    `/v1/clients?limit=${PAGE}&offset=${(page - 1) * PAGE}${q ? `&q=${encodeURIComponent(q)}` : ""}`,
    ClientListSchema,
  );
  const clients = list?.clients ?? [];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Clients</h1>
      <form className="flex gap-2" role="search">
        <input
          name="q"
          defaultValue={q}
          placeholder="Find a client"
          aria-label="Find a client"
          className="w-64 rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
        />
      </form>
      <Table
        head={["Client", "Age", "Risk tolerance", "Horizon", "Liquid net worth", "In review"]}
        {...(clients.length ? {} : { empty: <Empty cols={6}>No clients yet.</Empty> })}
      >
        {clients.map((c) => (
          <tr key={c.id}>
            <Td>
              <Link href={`/clients/${c.id}`} className="font-medium underline-offset-2 hover:underline">
                {c.label}
              </Link>
            </Td>
            <Td>{c.age}</Td>
            <Td>{c.riskTolerance}</Td>
            <Td>{c.timeHorizonYears} years</Td>
            <Td>{usd(c.liquidNetWorth)}</Td>
            <Td>{c.inReview}</Td>
          </tr>
        ))}
      </Table>
      <Pages page={page} size={PAGE} total={list?.total ?? 0} href={(p) => `/clients?page=${p}${q ? `&q=${encodeURIComponent(q)}` : ""}`} />
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Add a client</h2>
        <ClientForm />
      </section>
    </div>
  );
}
