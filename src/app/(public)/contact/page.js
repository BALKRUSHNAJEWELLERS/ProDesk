import { Suspense } from "react";
import { connection } from "next/server";
import { contactOpen } from "@/server/modules/contact";
import { getSettings } from "@/server/modules/settings";
import { PageIntro } from "@/components/layout/PageIntro";
import { Card, CardBody } from "@/components/ui/Card";
import { ContactForm } from "@/components/ui/ContactForm";

/** The details are set by an administrator under Settings. The form is there only when it can deliver. */
async function ContactOptions() {
  await connection();
  const s = await getSettings();
  const lines = [
    ["Email", s.contactEmail],
    ["Phone", s.contactPhone],
    ["Address", s.contactAddress],
  ].filter(([, v]) => v);
  const form = contactOpen(s);
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 md:grid-cols-[minmax(0,1fr)_20rem]">
      {form && (
        <Card>
          <CardBody>
            <ContactForm />
          </CardBody>
        </Card>
      )}
      <Card>
        <CardBody className="space-y-2 text-sm text-ink-700">
          <h2 className="text-lg">Details</h2>
          {lines.map(([label, v]) => (
            <p key={label} className="break-words">
              {label}: {v}
            </p>
          ))}
          {!lines.length && <p>Contact details will be added soon.</p>}
        </CardBody>
      </Card>
    </div>
  );
}

export const metadata = { title: "Contact" };
export default function Contact() {
  return (
    <>
      <PageIntro title="Contact us" text="Questions about the platform or listing as a professional?" />
      <Suspense
        fallback={<p className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-sm text-ink-500">Loading…</p>}
      >
        <ContactOptions />
      </Suspense>
    </>
  );
}
