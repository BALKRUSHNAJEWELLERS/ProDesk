import { Suspense } from "react";
import { connection } from "next/server";
import { PageIntro } from "@/components/layout/PageIntro";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { cachedServices } from "@/server/modules/public";
import { formatFee } from "@/lib/format";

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
    <div className="mx-auto grid max-w-6xl gap-4 px-4 py-10 md:grid-cols-2">
      {services.map((s) => (
        <Card key={s.slug}>
          <CardBody className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-royal-700">{s.category}</p>
              <h2 className="mt-1 text-lg">{s.name}</h2>
              {s.summary && <p className="mt-1 text-sm text-ink-700">{s.summary}</p>}
              <p className="mt-2 text-xs text-ink-500">
                {s.professionals} professional{s.professionals === 1 ? "" : "s"}
                {formatFee(s.priceFrom) ? ` · indicative ${formatFee(s.priceFrom).toLowerCase()}` : ""}
              </p>
            </div>
            <Button variant="secondary" size="sm" href={`/professionals?service=${s.slug}`}>
              Find
            </Button>
          </CardBody>
        </Card>
      ))}
    </div>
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
