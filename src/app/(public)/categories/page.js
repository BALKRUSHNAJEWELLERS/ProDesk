import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { PageIntro } from "@/components/layout/PageIntro";
import { Card, CardBody } from "@/components/ui/Card";
import { cachedCategories } from "@/server/modules/public";
import { professions } from "@/config/site";

export const metadata = {
  title: "Professional categories",
  description:
    "Browse verified professionals by category: GST, income tax, accounting, business setup, audit and legal advisory.",
  alternates: { canonical: "/categories" },
};

async function List() {
  await connection();
  const cats = await cachedCategories();
  return (
    <>
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-10 md:grid-cols-2 lg:grid-cols-3">
        {cats.map((c) => (
          <Link key={c.slug} href={`/professionals?category=${c.slug}`} className="group">
            <Card className="h-full transition-shadow group-hover:shadow-lg">
              <CardBody>
                <h2 className="text-lg">{c.name}</h2>
                {c.description && <p className="mt-1 text-sm text-ink-700">{c.description}</p>}
                <p className="mt-3 text-xs text-ink-500">
                  {c.professionals} verified professional{c.professionals === 1 ? "" : "s"}
                </p>
              </CardBody>
            </Card>
          </Link>
        ))}
      </div>
      <section className="mx-auto max-w-6xl px-4 pb-16">
        <h2 className="text-xl">Or browse by profession</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {professions.map((p) => (
            <li key={p.id}>
              <Link
                href={`/professionals?profession=${p.id}`}
                className="inline-block rounded-full border border-sky-300 bg-white px-4 py-1.5 text-sm text-navy-800 hover:bg-sky-100"
              >
                {p.plural}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export default function Categories() {
  return (
    <main>
      <PageIntro title="Professional categories" text="Choose the kind of help you need." />
      <Suspense
        fallback={<p className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-sm text-ink-500">Loading…</p>}
      >
        <List />
      </Suspense>
    </main>
  );
}
