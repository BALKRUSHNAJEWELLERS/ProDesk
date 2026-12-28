import { PageIntro } from "@/components/layout/PageIntro";

export const metadata = { title: "Privacy policy" };
export default function Page() {
  return (
    <>
      <PageIntro title="Privacy policy" />
      <article className="mx-auto max-w-3xl space-y-4 px-4 py-10 text-ink-700">
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-warn">
          <strong>Draft structure only.</strong> This page outlines how we collect, use and protect personal
          data. It is not legal text and must be written or reviewed by a qualified lawyer (including DPDP Act
          2023 requirements) before launch.
        </p>
        {["Who we are", "What this covers", "Your rights and choices", "Contact"].map((h, i) => (
          <section key={h}>
            <h2 className="text-xl">
              {i + 1}. {h}
            </h2>
            <p className="mt-1 text-sm">Placeholder section. Content to be supplied.</p>
          </section>
        ))}
      </article>
    </>
  );
}
