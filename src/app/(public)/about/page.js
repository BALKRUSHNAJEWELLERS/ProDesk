import { PageIntro } from "@/components/layout/PageIntro";
import { Card, CardBody } from "@/components/ui/Card";

export const metadata = { title: "About" };
const values = [
  [
    "Trust first",
    "Professionals are reviewed before they are listed, and we say exactly what that review covers.",
  ],
  ["Privacy by default", "Documents are private, links expire quickly and access is logged."],
  ["Less admin, more advice", "Reminders, checklists and tracking take the chasing off professionals."],
];
export default function About() {
  return (
    <>
      <PageIntro
        title="About us"
        text="We are building a place where businesses find the right professional, and professionals get software that runs their office."
      />
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-12 md:grid-cols-3">
        {values.map(([t, x]) => (
          <Card key={t}>
            <CardBody>
              <h2 className="text-lg">{t}</h2>
              <p className="mt-1 text-sm text-ink-700">{x}</p>
            </CardBody>
          </Card>
        ))}
      </div>
      <section className="mx-auto max-w-3xl px-4 pb-16 text-ink-700">
        <h2 className="text-2xl">Our story</h2>
        <p className="mt-3">
          Placeholder copy: replace with the founders&apos; real story, team and registered entity details
          before launch.
        </p>
      </section>
    </>
  );
}
