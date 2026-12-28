import { PageIntro } from "@/components/layout/PageIntro";
import { Faq } from "@/components/ui/Faq";
import { JsonLd } from "@/components/ui/JsonLd";
import { faqs } from "@/data/faqs";

export const metadata = {
  title: "FAQs",
  description: "Answers about verification, fees, document privacy and listing as a professional.",
  alternates: { canonical: "/faqs" },
};

export default function Faqs() {
  const ld = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
  return (
    <main>
      <JsonLd data={ld} />
      <PageIntro title="Frequently asked questions" />
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Faq items={faqs} />
      </div>
    </main>
  );
}
