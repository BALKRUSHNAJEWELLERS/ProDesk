import { Suspense } from "react";
import { connection } from "next/server";
import { PageIntro } from "@/components/layout/PageIntro";
import { IconTile, TileGrid } from "@/components/ui/IconTile";
import { serviceIcon } from "@/components/ui/catalogue-icons";
import { cachedServices } from "@/server/modules/public";

export const metadata = {
  title: "Services",
  description:
    "Start from what you need done, from GST registration to company setup, and find professionals who offer it.",
  alternates: { canonical: "/services" },
};

async function List() {
  await connection();
  const services = await cachedServices();
  return (
    <TileGrid className="mx-auto max-w-6xl px-4 py-10">
      {services.map((s) => (
        <li key={s.slug}>
          <IconTile
            icon={serviceIcon(s.slug, s.categorySlug)}
            name={s.name}
            href={`/professionals?service=${s.slug}`}
            heading="h2"
          />
        </li>
      ))}
    </TileGrid>
  );
}

export default function Services() {
  return (
    <main>
      <PageIntro
        title="Services"
        text="Start from what you need done. We will show professionals who offer it."
      />
      <Suspense
        fallback={<p className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-sm text-ink-500">Loading…</p>}
      >
        <List />
      </Suspense>
    </main>
  );
}
