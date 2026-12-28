import { BadgeCheck, Users, FileLock2, CalendarClock, ListChecks, MonitorSmartphone } from "lucide-react";
import { PageIntro } from "@/components/layout/PageIntro";
import { IconTile, TileGrid } from "@/components/ui/IconTile";
import { Button } from "@/components/ui/Button";
import { professions } from "@/config/site";

export const metadata = {
  title: "For professionals",
  description:
    "CAs, accountants, advocates, tax consultants and company secretaries: get a verified public profile and manage your practice in one place.",
  alternates: { canonical: "/for-professionals" },
};

const benefits = [
  {
    icon: BadgeCheck,
    title: "A verified profile",
  },
  {
    icon: Users,
    title: "Clients in one place",
  },
  {
    icon: FileLock2,
    title: "Private document sharing",
  },
  {
    icon: ListChecks,
    title: "Tasks and templates",
  },
  {
    icon: CalendarClock,
    title: "Appointments",
  },
  {
    icon: MonitorSmartphone,
    title: "Web and installable app",
  },
];

export default function ForProfessionals() {
  return (
    <main>
      <PageIntro
        title="Grow and run your practice in one place"
        text="A verified public profile and office-management tools for independent professionals and small firms."
      >
        <div className="mt-6 flex flex-wrap gap-3">
          <Button size="lg" href="/register">
            Create a professional account
          </Button>
          <Button size="lg" variant="secondary" href="/login">
            Log in
          </Button>
        </div>
      </PageIntro>
      <TileGrid columns={3} className="mx-auto max-w-6xl px-4 py-12">
        {benefits.map(({ icon, title }) => (
          <li key={title}>
            <IconTile icon={icon} name={title} heading="h2" />
          </li>
        ))}
      </TileGrid>
      <section className="mx-auto max-w-6xl px-4 pb-16">
        <h2 className="text-2xl">Who can join</h2>
        <ul className="mt-4 flex flex-wrap gap-2">
          {professions.map((p) => (
            <li
              key={p.id}
              className="rounded-full border border-sky-300 bg-white px-4 py-1.5 text-sm text-navy-800"
            >
              {p.label}
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-2xl text-sm text-ink-500">
          Listing requires verification of your professional registration. Advocates are listed for
          information only, without fees or promotion. Verification confirms submitted credentials; it is not
          an endorsement of your work.
        </p>
      </section>
    </main>
  );
}
