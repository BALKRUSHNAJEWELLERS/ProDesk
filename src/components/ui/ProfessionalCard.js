import Link from "next/link";
import { MapPin, Briefcase, CircleCheck, CircleDashed, CalendarClock } from "lucide-react";
import { Card } from "./Card";
import { Badge } from "./Badge";
import { ProfessionalAvatar } from "./ProfessionalAvatar";
import { formatDays } from "@/lib/slots";
import { formatFee, formatLocation, professionLabel } from "@/lib/format";

export function ProfessionalCard({ p }) {
  const fee = formatFee(p.feeFrom);
  const tags = p.expertise.length ? p.expertise : p.services.map((s) => s.name);
  return (
    <Card className="flex h-full flex-col gap-3 p-5 transition-shadow hover:shadow-lg">
      <div className="flex items-start gap-3">
        <ProfessionalAvatar p={p} />
        <div className="min-w-0">
          <h3 className="font-sans text-base font-semibold">
            <Link href={`/professionals/${p.slug}`} className="hover:text-royal-700">
              {p.name}
            </Link>
          </h3>
          <p className="text-sm text-ink-500">{professionLabel(p.profession)}</p>
        </div>
        <span className="ml-auto shrink-0">
          <Badge tone="success">Verified</Badge>
        </span>
      </div>
      {p.headline && <p className="text-sm text-ink-700">{p.headline}</p>}
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {tags.slice(0, 3).map((t) => (
            <li key={t}>
              <Badge tone="info">{t}</Badge>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-500">
        {formatLocation(p) && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5" aria-hidden />
            {formatLocation(p)}
          </span>
        )}
        {p.experienceYears != null && (
          <span className="inline-flex items-center gap-1">
            <Briefcase className="size-3.5" aria-hidden />
            {p.experienceYears} yrs
          </span>
        )}
        <span className={`inline-flex items-center gap-1 ${p.acceptingClients ? "text-ok" : ""}`}>
          {p.acceptingClients ? (
            <CircleCheck className="size-3.5" aria-hidden />
          ) : (
            <CircleDashed className="size-3.5" aria-hidden />
          )}
          {p.acceptingClients ? "Accepting clients" : "Not taking new clients"}
        </span>
        {p.acceptingClients && p.availableDays?.length > 0 && (
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="size-3.5" aria-hidden />
            Book {formatDays(p.availableDays)}
          </span>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-ink-100 pt-3 text-sm">
        <span className="font-medium text-navy-900">{fee ?? "Contact for fees"}</span>
        <Link href={`/professionals/${p.slug}`} className="font-medium text-royal-700 hover:underline">
          View profile
        </Link>
      </div>
    </Card>
  );
}
