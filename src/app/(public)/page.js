import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import {
  ShieldCheck,
  FileLock2,
  CalendarClock,
  Search,
  UserCheck,
  MessagesSquare,
  Rocket,
  Building2,
  ArrowRight,
  Briefcase,
  Users,
} from "lucide-react";
import { site, siteUrl, professions } from "@/config/site";
import { faqs } from "@/data/faqs";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Field";
import { ProfessionalCard } from "@/components/ui/ProfessionalCard";
import { Faq } from "@/components/ui/Faq";
import { IconTile, TileGrid } from "@/components/ui/IconTile";
import { categoryIcon, serviceIcon } from "@/components/ui/catalogue-icons";
import { JsonLd } from "@/components/ui/JsonLd";
import { cachedCategories, cachedFeatured, cachedServices } from "@/server/modules/public";

export const metadata = {
  title: { absolute: `${site.name}: find verified CAs, accountants, advocates and tax consultants` },
  description: site.description,
  alternates: { canonical: "/" },
  openGraph: { url: "/", title: site.name, description: site.description },
};

const points = [
  {
    icon: ShieldCheck,
    title: "Verified professionals",
  },
  {
    icon: FileLock2,
    title: "Private document sharing",
  },
  {
    icon: CalendarClock,
    title: "Never miss a deadline",
  },
];

const steps = [
  {
    icon: Search,
    title: "Search",
  },
  {
    icon: UserCheck,
    title: "Compare",
  },
  { icon: MessagesSquare, title: "Connect" },
  { icon: Rocket, title: "Get it done" },
];

function Section({ id, title, intro, action, children, tone = "white" }) {
  return (
    <section id={id} className={tone === "tint" ? "bg-sky-50" : "bg-white"} aria-labelledby={`${id}-h`}>
      <div className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id={`${id}-h`} className="text-2xl md:text-3xl">
              {title}
            </h2>
            {intro && <p className="mt-2 max-w-2xl text-ink-700">{intro}</p>}
          </div>
          {action}
        </div>
        {children}
      </div>
    </section>
  );
}

function Audience({ icon: Icon, title, children }) {
  return (
    <Card>
      <CardBody className="flex h-full flex-col items-center gap-4 py-8 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-sky-100 text-royal-600">
          <Icon className="size-7" strokeWidth={1.75} aria-hidden />
        </span>
        <h3 className="font-sans text-lg font-semibold">{title}</h3>
        <div className="flex flex-wrap justify-center gap-2">{children}</div>
      </CardBody>
    </Card>
  );
}

const seeAll = (href, label) => (
  <Link
    href={href}
    className="inline-flex items-center gap-1 text-sm font-medium text-royal-700 hover:underline"
  >
    {label}
    <ArrowRight className="size-4" aria-hidden />
  </Link>
);

async function CategoriesSection() {
  await connection();
  const cats = await cachedCategories();
  if (!cats.length) return null;
  return (
    <Section id="categories" title="Browse by category" action={seeAll("/categories", "All categories")}>
      <TileGrid>
        {cats.map((c) => (
          <li key={c.slug}>
            <IconTile icon={categoryIcon(c.slug)} name={c.name} href={`/professionals?category=${c.slug}`} />
          </li>
        ))}
      </TileGrid>
    </Section>
  );
}

async function ServicesSection() {
  await connection();
  const services = await cachedServices({ limit: 8 });
  if (!services.length) return null;
  return (
    <Section id="services" tone="tint" title="Popular services" action={seeAll("/services", "All services")}>
      <TileGrid>
        {services.map((s) => (
          <li key={s.slug}>
            <IconTile
              icon={serviceIcon(s.slug, s.categorySlug)}
              name={s.name}
              href={`/professionals?service=${s.slug}`}
            />
          </li>
        ))}
      </TileGrid>
    </Section>
  );
}

async function FeaturedSection() {
  await connection();
  const featured = await cachedFeatured(6);
  if (!featured.length) return null;
  return (
    <Section
      id="featured"
      title="Featured professionals"
      intro="Verified and currently accepting new clients."
      action={seeAll("/professionals", "Browse everyone")}
    >
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {featured.map((p) => (
          <ProfessionalCard key={p.slug} p={p} />
        ))}
      </div>
    </Section>
  );
}

const skeleton = (id) => <div id={id} className="mx-auto h-40 max-w-6xl px-4" aria-hidden />;

export default function Home() {
  const base = siteUrl();
  const org = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${base}/#org`,
        name: site.name,
        url: base,
        logo: `${base}/brand/logo-mark.svg`,
      },
      {
        "@type": "WebSite",
        "@id": `${base}/#site`,
        url: base,
        name: site.name,
        description: site.description,
        publisher: { "@id": `${base}/#org` },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${base}/professionals?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.slice(0, 5).map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
  return (
    <main>
      <JsonLd data={org} />
      <JsonLd data={faqLd} />

      <section className="relative overflow-hidden bg-navy-900 text-white">
        <div
          className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-royal-600/30 blur-3xl"
          aria-hidden
        />
        <div className="relative mx-auto max-w-6xl px-4 py-16 md:py-24">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 px-3 py-1 text-xs text-sky-200">
            <ShieldCheck className="size-4" aria-hidden /> Credentials checked before anyone is listed
          </p>
          <h1 className="max-w-3xl text-4xl text-white md:text-6xl">{site.tagline}</h1>
          <p className="mt-6 max-w-2xl text-lg text-sky-200">{site.description}</p>

          <form
            action="/professionals"
            method="get"
            role="search"
            className="mt-8 grid max-w-4xl gap-3 rounded-card bg-white p-3 text-ink-900 shadow-lg md:grid-cols-[minmax(0,1fr)_14rem_auto] md:items-end"
          >
            <Field id="hero-q" label="What do you need help with?">
              <Input id="hero-q" name="q" placeholder="GST registration, company setup, ITR…" />
            </Field>
            <Field id="hero-profession" label="Profession">
              <Select id="hero-profession" name="profession" defaultValue="">
                <option value="">Any</option>
                {professions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" size="lg" className="md:h-10">
              <Search className="size-4" aria-hidden /> Search
            </Button>
          </form>
          <p className="mt-4 text-sm text-sky-200">
            Popular:{" "}
            {[
              ["GST", "GST"],
              ["Income tax", "Income tax"],
              ["Company registration", "company"],
              ["Bookkeeping", "Bookkeeping"],
            ].map(([label, q], i) => (
              <span key={label}>
                {i > 0 && " · "}
                <Link
                  href={`/professionals?q=${encodeURIComponent(q)}`}
                  className="underline-offset-2 hover:underline"
                >
                  {label}
                </Link>
              </span>
            ))}
          </p>
          <div className="mt-6">
            <Button variant="secondary" href="/for-professionals">
              I am a professional
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14" aria-label="Why use this platform">
        <TileGrid columns={3}>
          {points.map(({ icon, title }) => (
            <li key={title}>
              <IconTile icon={icon} name={title} heading="h2" />
            </li>
          ))}
        </TileGrid>
      </section>

      <Suspense fallback={skeleton("categories")}>
        <CategoriesSection />
      </Suspense>
      <Suspense fallback={skeleton("services")}>
        <ServicesSection />
      </Suspense>
      <Suspense fallback={skeleton("featured")}>
        <FeaturedSection />
      </Suspense>

      <section id="business-setup" className="bg-navy-900 text-white" aria-labelledby="setup-h">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 md:grid-cols-[1.3fr_1fr]">
          <div>
            <p className="flex items-center gap-2 text-sm text-sky-200">
              <Building2 className="size-4" aria-hidden /> Business setup assistance
            </p>
            <h2 id="setup-h" className="mt-2 text-3xl text-white">
              Starting a business? Get the structure and paperwork right.
            </h2>
            <p className="mt-3 max-w-xl text-sky-200">
              Company, LLP or proprietorship, GST and other registrations, and the first year of compliance.
              Find a professional who has done this before and compare their indicative fees.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button size="lg" href="/professionals?category=business-setup">
                Find setup professionals
              </Button>
              <Button size="lg" variant="secondary" href="/services">
                See setup services
              </Button>
            </div>
          </div>
          <ul className="space-y-3 text-sm text-sky-100">
            {[
              "Choose between company, LLP and proprietorship",
              "GST, PAN, TAN and other registrations",
              "Opening-year accounting and ROC compliance",
              "Ongoing filings so you never miss a due date",
            ].map((t) => (
              <li key={t} className="flex gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-sky-300" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-b border-ink-200 bg-sky-50" aria-labelledby="itr-h">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-10">
          <div>
            <h2 id="itr-h" className="flex flex-wrap items-center gap-3 text-2xl">
              ITR filing <Badge tone="info">Coming soon</Badge>
            </h2>
            <p className="mt-1 max-w-xl text-ink-700">
              Have your income tax return prepared by a verified professional. Tell us which financial year
              you need, and we will let you know when it opens.
            </p>
          </div>
          <Button size="lg" href="/itr-filing">
            Register your interest
          </Button>
        </div>
      </section>

      <Section id="how-it-works" title="How it works">
        <TileGrid as="ol">
          {steps.map(({ icon, title }, i) => (
            <li key={title}>
              <IconTile icon={icon} name={`${i + 1}. ${title}`} />
            </li>
          ))}
        </TileGrid>
      </Section>

      <Section id="benefits" tone="tint" title="Built for both sides of the desk">
        <div className="grid gap-4 md:grid-cols-2">
          <Audience icon={Rocket} title="For entrepreneurs and individuals">
            <Button href="/professionals">Find a professional</Button>
            <Button href="/client/service-requests" variant="secondary">
              Post a requirement
            </Button>
          </Audience>
          <Audience icon={Briefcase} title="For professionals">
            <Button variant="secondary" href="/for-professionals">
              <Users className="size-4" aria-hidden /> Join as a professional
            </Button>
          </Audience>
        </div>
      </Section>

      <Section id="faqs" title="Frequently asked questions" action={seeAll("/faqs", "All FAQs")}>
        <div className="max-w-3xl">
          <Faq items={faqs.slice(0, 5)} />
        </div>
      </Section>
    </main>
  );
}
