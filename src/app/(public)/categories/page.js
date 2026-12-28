import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { PageIntro } from "@/components/layout/PageIntro";
import { IconTile, TileGrid } from "@/components/ui/IconTile";
import { categoryIcon } from "@/components/ui/catalogue-icons";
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
      <TileGrid className="mx-auto max-w-6xl px-4 py-10">
        {cats.map((c) => (
          <li key={c.slug}>
            <IconTile
              icon={categoryIcon(c.slug)}
              name={c.name}
              href={`/professionals?category=${c.slug}`}
              heading="h2"
            />
          </li>
        ))}
      </TileGrid>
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
