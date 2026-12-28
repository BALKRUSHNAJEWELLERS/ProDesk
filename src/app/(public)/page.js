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
import { JsonLd } from "@/components/ui/JsonLd";
import { cachedCategories, cachedFeatured, cachedServices } from "@/server/modules/public";
import { formatFee } from "@/lib/format";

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
    text: "Every listed CA, advocate and consultant is checked by our team before they appear.",
  },
  {
    icon: FileLock2,
    title: "Private document sharing",
    text: "Share files securely. Links expire in minutes and every access is logged.",
  },
  {
    icon: CalendarClock,
    title: "Never miss a deadline",
    text: "Tasks, document requests and appointments with automatic reminders.",
  },
];

const steps = [
  {
    icon: Search,
    title: "Search",
    text: "Filter by category, expertise, city, language, fee and availability.",
  },
  {
    icon: UserCheck,
    title: "Compare",
    text: "Read verified profiles with qualifications, experience and indicative fees.",
  },
  { icon: MessagesSquare, title: "Connect", text: "Request a consultation and share documents privately." },
  { icon: Rocket, title: "Get it done", text: "Track tasks, deadlines and appointments in one place." },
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
    <Section
      id="categories"
      title="Browse by category"
      intro="Start with the kind of help you need."
      action={seeAll("/categories", "All categories")}
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cats.map((c) => (
          <li key={c.slug}>
            <Link href={`/professionals?category=${c.slug}`} className="group block h-full">
              <Card className="h-full transition-shadow group-hover:shadow-lg">
                <CardBody>
                  <h3 className="text-lg">{c.name}</h3>
                  {c.description && <p className="mt-1 text-sm text-ink-700">{c.description}</p>}
                  <p className="mt-3 text-xs text-ink-500">
                    {c.professionals} verified professional{c.professionals === 1 ? "" : "s"}
                  </p>
                </CardBody>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

async function ServicesSection() {
  await connection();
  const services = await cachedServices({ limit: 6 });
  if (!services.length) return null;
  return (
    <Section
      id="services"
      tone="tint"
      title="Popular services"
      intro="Most-requested work, from the professionals listed today."
      action={seeAll("/services", "All services")}
    >
      <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {services.map((s) => (
          <li key={s.slug}>
            <Link href={`/professionals?service=${s.slug}`} className="group block h-full">
              <Card className="h-full transition-shadow group-hover:shadow-lg">
                <CardBody className="flex h-full flex-col">
                  <p className="text-xs font-medium uppercase tracking-wide text-royal-700">{s.category}</p>
                  <h3 className="mt-1 text-lg">{s.name}</h3>
                  {s.summary && <p className="mt-1 text-sm text-ink-700">{s.summary}</p>}
                  <p className="mt-auto pt-3 text-xs text-ink-500">
                    {s.professionals} professional{s.professionals === 1 ? "" : "s"}
                    {formatFee(s.priceFrom) ? ` · ${formatFee(s.priceFrom)}` : ""}
                  </p>
                </CardBody>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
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

      <section
        className="mx-auto grid max-w-6xl gap-4 px-4 py-14 md:grid-cols-3"
        aria-label="Why use this platform"
      >
        {points.map(({ icon: Icon, title, text }) => (
          <Card key={title}>
            <CardBody>
              <Icon className="size-6 text-royal-600" aria-hidden />
              <h2 className="mt-3 text-lg">{title}</h2>
              <p className="mt-1 text-sm text-ink-700">{text}</p>
            </CardBody>
          </Card>
        ))}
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
        <ol className="grid gap-4 md:grid-cols-4">
          {steps.map(({ icon: Icon, title, text }, i) => (
            <li key={title}>
              <Card className="h-full">
                <CardBody>
                  <span className="grid size-10 place-items-center rounded-full bg-sky-100 text-royal-700">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <h3 className="mt-3 text-lg">
                    {i + 1}. {title}
                  </h3>
                  <p className="mt-1 text-sm text-ink-700">{text}</p>
                </CardBody>
              </Card>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="benefits" tone="tint" title="Built for both sides of the desk">
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardBody>
              <Rocket className="size-6 text-royal-600" aria-hidden />
              <h3 className="mt-3 text-xl">For entrepreneurs and individuals</h3>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-700">
                <li>Find professionals whose credentials have been checked</li>
                <li>Compare experience, languages, location and indicative fees up front</li>
                <li>Share documents privately instead of over email or chat</li>
                <li>See requests, deadlines and appointments in one place</li>
              </ul>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button href="/professionals">Find a professional</Button>
                <Button href="/client/service-requests" variant="secondary">
                  Post a requirement
                </Button>
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <Briefcase className="size-6 text-royal-600" aria-hidden />
              <h3 className="mt-3 text-xl">For professionals</h3>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-700">
                <li>A verified public profile that clients can find and compare</li>
                <li>Office management: clients, tasks, deadlines, documents and appointments</li>
                <li>Team roles, with staff limited to the clients assigned to them</li>
                <li>Works in the browser and as an installable app</li>
              </ul>
              <Button className="mt-5" variant="secondary" href="/for-professionals">
                <Users className="size-4" aria-hidden /> Join as a professional
              </Button>
            </CardBody>
          </Card>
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
