import { Suspense } from "react";
import { connection } from "next/server";
import { SearchX } from "lucide-react";
import { PageIntro } from "@/components/layout/PageIntro";
import { ProfessionalCard } from "@/components/ui/ProfessionalCard";
import { EmptyState } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { SearchFilters } from "@/components/marketplace/SearchFilters";
import { Pagination } from "@/components/marketplace/Pagination";
import { parseFilters } from "@/server/modules/professionals";
import { cachedFacets, cachedSearch } from "@/server/modules/public";

// Every filtered/paged URL canonicalises to the base page so search engines index one directory URL.
export const metadata = {
  title: "Find verified CAs, accountants, advocates and tax consultants",
  description:
    "Search verified chartered accountants, accountants, advocates, tax consultants and company secretaries by name, category, expertise, location, language, fee and availability.",
  alternates: { canonical: "/professionals" },
  openGraph: { url: "/professionals", title: "Find a verified professional" },
};

async function Directory({ searchParams }) {
  await connection(); // request-time data; keeps builds independent of the database
  const { filters, values } = parseFilters(await searchParams);
  const [facets, result] = await Promise.all([cachedFacets(), cachedSearch(filters)]);
  const filtered = Object.keys(values).some((k) => k !== "page" && k !== "sort");
  return (
    <>
      <PageIntro
        title="Find a professional"
        text="Browse verified CAs, accountants, advocates, tax consultants and company secretaries."
      >
        <SearchFilters facets={facets} values={values} />
      </PageIntro>
      <section className="mx-auto max-w-6xl px-4 py-10" aria-live="polite">
        {/* Searching on a phone goes straight to the results, which are below a tall form there */}
        <span id="results" className="block scroll-mt-20 md:hidden" />
        <p className="mb-4 text-sm text-ink-500">
          {result.total === 0
            ? filtered
              ? "No professionals match"
              : ""
            : `${result.total} verified professional${result.total === 1 ? "" : "s"}`}
          {filtered && result.total > 0 ? " match your search" : ""}
        </p>
        {result.items.length ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {result.items.map((p) => (
              <ProfessionalCard key={p.slug} p={p} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={SearchX}
            title={filtered ? "No professionals found" : "Our first professionals are joining"}
            text={
              filtered
                ? "Try removing a filter or searching a broader term."
                : "Every professional is checked before they appear here. Please come back soon."
            }
            action={
              filtered ? (
                <Button variant="secondary" href="/professionals">
                  Clear all filters
                </Button>
              ) : (
                <Button variant="secondary" href="/for-professionals">
                  Join as a professional
                </Button>
              )
            }
          />
        )}
        <Pagination page={result.page} pageCount={result.pageCount} values={values} />
      </section>
    </>
  );
}

export default function FindPage({ searchParams }) {
  return (
    <main>
      <Suspense
        fallback={
          // As tall as the screen, so that the footer does not jump when the list arrives
          <div className="min-h-screen">
            <PageIntro
              title="Find a professional"
              text="Browse verified CAs, accountants, advocates, tax consultants and company secretaries."
            />
          </div>
        }
      >
        <Directory searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
