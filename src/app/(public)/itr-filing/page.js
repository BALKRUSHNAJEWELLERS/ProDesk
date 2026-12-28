import { Suspense } from "react";
import { connection } from "next/server";
import { BellRing, FileLock2, FileText, Search, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { InterestForm } from "@/components/itr/InterestForm";
import { PageIntro } from "@/components/layout/PageIntro";
import { getSettings } from "@/server/modules/settings";
import { financialYears } from "@/lib/financial-year";

export const metadata = {
  title: "ITR filing: coming soon",
  description:
    "Income tax return filing with a verified professional is coming soon. Register your interest for your financial year.",
  alternates: { canonical: "/itr-filing" },
};

const plan = [
  {
    icon: UserCheck,
    title: "A verified professional",
    text: "Your return is to be prepared by a professional whose credentials we have checked, not by a form alone.",
  },
  {
    icon: FileLock2,
    title: "Private documents",
    text: "Share Form 16, statements and proofs through private storage instead of email or chat.",
  },
  {
    icon: FileText,
    title: "You approve it first",
    text: "See the draft and ask questions before anything is submitted in your name.",
  },
  {
    icon: BellRing,
    title: "Follow every step",
    text: "Know what is still needed, what is being worked on and when it is done.",
  },
];

async function Interest() {
  await connection(); // the switch and the list of years must be current
  const { itrInterest } = await getSettings();
  if (!itrInterest)
    return (
      <p className="py-4 text-sm text-ink-700">
        We are not taking new enquiries at the moment. You can still find a professional below.
      </p>
    );
  return <InterestForm years={financialYears()} />;
}

export default function ItrFiling() {
  return (
    <main>
      <PageIntro
        title="ITR filing"
        text="Soon you will be able to have your income tax return prepared and filed here, with a verified professional. Leave your details and we will tell you when it opens."
      >
        <p className="mt-4">
          <Badge tone="info">Coming soon</Badge>
        </p>
      </PageIntro>
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 lg:grid-cols-[minmax(0,1fr)_1.1fr]">
        <section aria-labelledby="itr-plan">
          <h2 id="itr-plan" className="text-2xl">
            What we are building
          </h2>
          <ul className="mt-6 space-y-5">
            {plan.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sky-100 text-royal-700">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div>
                  <h3 className="text-lg">{title}</h3>
                  <p className="mt-0.5 text-sm text-ink-700">{text}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-ink-500">
            No returns are prepared or filed through this page today, and registering does not extend any
            deadline.
          </p>
        </section>
        <Card id="register" className="self-start">
          <CardHeader
            title="Register your interest"
            description="Free, and you are not committing to anything."
          />
          <CardBody>
            <Suspense fallback={<p className="min-h-96 py-10 text-sm text-ink-500">Loading…</p>}>
              <Interest />
            </Suspense>
          </CardBody>
        </Card>
      </div>
      <section className="bg-navy-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-10">
          <div>
            <h2 className="text-2xl text-white">Need your return filed now?</h2>
            <p className="mt-1 text-sky-200">
              Professionals on the platform already offer this. Agree the work and the fee with them directly.
            </p>
          </div>
          <Button size="lg" href="/professionals?category=income-tax">
            <Search className="size-4" aria-hidden /> Find a tax professional
          </Button>
        </div>
      </section>
    </main>
  );
}
