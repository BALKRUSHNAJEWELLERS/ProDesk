import { BadgeCheck, Users, FileLock2, CalendarClock, ListChecks, MonitorSmartphone } from "lucide-react";
import { PageIntro } from "@/components/layout/PageIntro";
import { Card, CardBody } from "@/components/ui/Card";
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
    text: "Submit your registration once. After review, publish a profile that clients can find and trust.",
  },
  {
    icon: Users,
    title: "Clients in one place",
    text: "Keep client records, assignments and history together, shared across your team where you choose.",
  },
  {
    icon: FileLock2,
    title: "Private document sharing",
    text: "Request and receive documents through private storage with expiring links and an access log.",
  },
  {
    icon: ListChecks,
    title: "Tasks and templates",
    text: "Recurring compliance tasks from templates, with priorities and due dates.",
  },
  {
    icon: CalendarClock,
    title: "Appointments",
    text: "Schedule consultations and keep your calendar free of clashes.",
  },
  {
    icon: MonitorSmartphone,
    title: "Web and installable app",
    text: "Use it in the browser or install it on your device.",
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
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-12 md:grid-cols-2 lg:grid-cols-3">
        {benefits.map(({ icon: Icon, title, text }) => (
          <Card key={title}>
            <CardBody>
              <Icon className="size-6 text-royal-600" aria-hidden />
              <h2 className="mt-3 text-lg">{title}</h2>
              <p className="mt-1 text-sm text-ink-700">{text}</p>
            </CardBody>
          </Card>
        ))}
      </div>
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
