"use client";
import Link from "next/link";
import { useLive } from "@/lib/client";
import { Brand } from "@/components/ui";
import { formatTime } from "@/lib/format";
import { RichText, parseRichText, slugOf } from "@/components/RichText";

interface RulebookData {
  version?: number;
  eventName: string;
  title: string;
  body: string;
  updatedAt: string | null;
}

export default function RulesPage() {
  const { data, error } = useLive<RulebookData>("/api/rulebook");
  const sections = data ? parseRichText(data.body).filter((b) => b.kind === "h1") : [];
  return (
    <div className="min-h-screen pb-20">
      <Brand
        eventName={data?.eventName}
        sub="Rulebook"
        right={
          <>
            <button onClick={() => window.print()} className="rounded-md border border-rule px-3 py-1.5 text-sm text-muted hover:border-gold hover:text-ink print:hidden">
              Print or save as PDF
            </button>
            <Link href="/team" className="text-sm text-muted hover:text-ink print:hidden">
              Team dashboard
            </Link>
          </>
        }
      />
      <main className="mx-auto max-w-[78ch] px-4 py-8">
        {!data ? (
          <p className="text-muted">{error ?? "Loading the rulebook"}</p>
        ) : (
          <>
            <h1 className="font-display text-4xl leading-tight text-gold-soft">{data.title}</h1>
            {data.updatedAt && <p className="mt-2 text-sm text-muted">Last updated {new Date(data.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })} at {formatTime(data.updatedAt)}</p>}
            {sections.length > 2 && (
              <nav aria-label="Contents" className="mt-6 rounded-lg border border-rule bg-navy/60 p-4 print:hidden">
                <div className="text-sm font-semibold text-muted">Contents</div>
                <ol className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  {sections.map((s) => (
                    <li key={s.kind === "h1" ? s.text : ""}>
                      <a href={`#${slugOf(s.kind === "h1" ? s.text : "")}`} className="hover:text-gold-soft">
                        {s.kind === "h1" ? s.text : ""}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
            <div className="mt-6">
              <RichText text={data.body} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
