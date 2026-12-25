import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Suitability Notes", template: "%s · Suitability Notes" },
  description: "Checks a recommendation against the client's profile and drafts the suitability note an advisor reviews and approves.",
};

// The API key exists only at run time: a page rendered during the build would say forever that it is missing.
export const dynamic = "force-dynamic";

const nav = "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <header className="border-b border-zinc-200 dark:border-zinc-800">
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-4 text-sm">
            <Link href="/" className="font-semibold">
              Suitability Notes
            </Link>
            <Link href="/clients" className={nav}>
              Clients
            </Link>
          </nav>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
        <footer className="mx-auto max-w-5xl px-4 pb-8 text-xs text-zinc-600 dark:text-zinc-400">
          A draft is for an advisor to check and sign. The checks are prompts for the note, not a compliance decision.
        </footer>
      </body>
    </html>
  );
}
