import { Suspense } from "react";
import { notFound } from "next/navigation";
import {
  BadgeCheck,
  MapPin,
  Languages,
  Briefcase,
  GraduationCap,
  CircleCheck,
  CircleDashed,
} from "lucide-react";
import { ProfessionalAvatar } from "@/components/ui/ProfessionalAvatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ConsultationRequest } from "@/components/marketplace/ConsultationRequest";
import { JsonLd } from "@/components/ui/JsonLd";
import { cachedProfessional, cachedSlugs } from "@/server/modules/public";
import { excerpt, formatFee, formatLocation, professionLabel } from "@/lib/format";
import { site, siteUrl } from "@/config/site";

// Real slugs always contain a letter-suffix hash, so "_" can never be a profile: it only satisfies the
// 'at least one static param' rule without touching the database.
const PLACEHOLDER = "_";

// Prerender the listed professionals; any other slug renders on demand (and 404s if not listed).
export async function generateStaticParams() {
  const slugs = await cachedSlugs().catch(() => []); // build must not depend on the database being reachable
  return slugs.length ? slugs.map((s) => ({ slug: s.slug })) : [{ slug: PLACEHOLDER }];
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const p = slug === PLACEHOLDER ? null : await cachedProfessional(slug);
  if (!p) return { title: "Profile not found", robots: { index: false } };
  const title = `${p.name}, ${professionLabel(p.profession)}${p.city ? ` in ${p.city}` : ""}`;
  const description = excerpt(
    p.headline || p.bio || `${p.name} is a verified ${professionLabel(p.profession)} on ${site.name}.`,
  );
  const url = `/professionals/${p.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "profile", url, title, description },
    twitter: { card: "summary", title, description },
  };
}

function Fact({ icon: Icon, children }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="size-4" aria-hidden />
      {children}
    </span>
  );
}

async function Profile({ params }) {
  const { slug } = await params;
  const p = slug === PLACEHOLDER ? null : await cachedProfessional(slug);
  if (!p) notFound();
  const fee = formatFee(p.feeFrom);
  const informational = p.listingMode === "INFORMATIONAL";
  const base = siteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": `${base}/professionals/${p.slug}#person`,
    name: p.name,
    url: `${base}/professionals/${p.slug}`,
    jobTitle: professionLabel(p.profession),
    description: p.headline ?? undefined,
    image: p.hasPhoto ? `${base}/api/professionals/${p.slug}/photo` : undefined,
    knowsLanguage: p.languages.length ? p.languages : undefined,
    knowsAbout: p.expertise.length ? p.expertise : undefined,
    hasCredential: p.qualifications.map((q) => ({ "@type": "EducationalOccupationalCredential", name: q })),
    address: p.city
      ? {
          "@type": "PostalAddress",
          addressLocality: p.city,
          addressRegion: p.state ?? undefined,
          addressCountry: "IN",
        }
      : undefined,
  };
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: base },
      { "@type": "ListItem", position: 2, name: "Find a professional", item: `${base}/professionals` },
      { "@type": "ListItem", position: 3, name: p.name, item: `${base}/professionals/${p.slug}` },
    ],
  };
  return (
    <>
      <JsonLd data={jsonLd} />
      <JsonLd data={crumbs} />
      <div className="space-y-6">
        <Card className="p-6">
          <div className="flex flex-wrap items-center gap-4">
            <ProfessionalAvatar p={p} size="size-20" />
            <div className="min-w-0">
              <h1 className="text-3xl">{p.name}</h1>
              <p className="text-ink-700">{professionLabel(p.profession)}</p>
              {p.headline && <p className="mt-1 text-sm text-ink-500">{p.headline}</p>}
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-500">
                {formatLocation(p) && <Fact icon={MapPin}>{formatLocation(p)}</Fact>}
                {p.experienceYears != null && (
                  <Fact icon={Briefcase}>{p.experienceYears} years experience</Fact>
                )}
                {p.languages.length > 0 && <Fact icon={Languages}>{p.languages.join(", ")}</Fact>}
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-sm font-medium text-ok sm:ml-auto">
              <BadgeCheck className="size-5" aria-hidden />
              Credentials verified
            </span>
          </div>
        </Card>

        {p.bio && (
          <Card>
            <CardHeader title="About" />
            <CardBody>
              <p className="whitespace-pre-line text-sm text-ink-700">{p.bio}</p>
            </CardBody>
          </Card>
        )}

        {(p.qualifications.length > 0 || p.expertise.length > 0) && (
          <Card>
            <CardBody className="grid gap-6 sm:grid-cols-2">
              {p.qualifications.length > 0 && (
                <div>
                  <h2 className="flex items-center gap-2 text-base">
                    <GraduationCap className="size-4 text-royal-600" aria-hidden />
                    Qualifications
                  </h2>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {p.qualifications.map((q) => (
                      <li key={q}>
                        <Badge>{q}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {p.expertise.length > 0 && (
                <div>
                  <h2 className="text-base">Areas of expertise</h2>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {p.expertise.map((q) => (
                      <li key={q}>
                        <Badge tone="info">{q}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader
            title="Services"
            description={
              informational
                ? "Listed for information. Contact them directly to discuss your matter."
                : "Indicative fees; the final quote is agreed with the professional"
            }
          />
          {p.services.length ? (
            <ul className="divide-y divide-ink-100">
              {p.services.map((s) => (
                <li key={s.slug} className="flex items-start justify-between gap-4 px-5 py-3 text-sm">
                  <span>
                    <span className="font-medium text-navy-900">{s.name}</span>
                    <span className="block text-xs text-ink-500">{s.description ?? s.category}</span>
                  </span>
                  {formatFee(s.priceFrom) && <Badge tone="info">{formatFee(s.priceFrom)}</Badge>}
                </li>
              ))}
            </ul>
          ) : (
            <CardBody>
              <p className="text-sm text-ink-500">No services listed yet.</p>
            </CardBody>
          )}
        </Card>
      </div>

      <aside className="lg:self-start">
        <Card className="space-y-4 p-5">
          <h2 className="text-xl">Request a consultation</h2>
          {fee ? (
            <p className="text-sm">
              Consultation <strong className="text-navy-900">{fee}</strong>
              <span className="text-ink-500"> (indicative, {p.consultationMinutes} minutes)</span>
            </p>
          ) : (
            <p className="text-sm text-ink-500">Fees are discussed directly with the professional.</p>
          )}
          <p
            className={`flex items-center gap-1.5 text-sm ${p.acceptingClients ? "text-ok" : "text-ink-500"}`}
          >
            {p.acceptingClients ? (
              <CircleCheck className="size-4" aria-hidden />
            ) : (
              <CircleDashed className="size-4" aria-hidden />
            )}
            {p.acceptingClients ? "Accepting new clients" : "Not taking new clients right now"}
          </p>
          {p.availabilityNote && <p className="text-xs text-ink-500">{p.availabilityNote}</p>}
          <ConsultationRequest
            slug={p.slug}
            services={p.services}
            informational={informational}
            accepting={p.acceptingClients}
          />
          <p className="text-xs text-ink-500">
            Verification confirms submitted credentials only. Fees and scope are agreed directly with the
            professional.
          </p>
        </Card>
      </aside>
    </>
  );
}

export default function ProfilePage({ params }) {
  return (
    <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Suspense fallback={<p className="min-h-screen text-sm text-ink-500">Loading profile…</p>}>
        <Profile params={params} />
      </Suspense>
    </main>
  );
}
