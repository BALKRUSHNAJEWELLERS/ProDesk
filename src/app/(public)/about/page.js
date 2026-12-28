import { BadgeCheck, LockKeyhole, Sparkles } from "lucide-react";
import { PageIntro } from "@/components/layout/PageIntro";
import { IconTile, TileGrid } from "@/components/ui/IconTile";

export const metadata = { title: "About" };
const values = [
  { icon: BadgeCheck, title: "Trust first" },
  { icon: LockKeyhole, title: "Privacy by default" },
  { icon: Sparkles, title: "Less admin, more advice" },
];
export default function About() {
  return (
    <>
      <PageIntro
        title="About us"
        text="We are building a place where businesses find the right professional, and professionals get software that runs their office."
      />
      <TileGrid columns={3} className="mx-auto max-w-6xl px-4 py-12">
        {values.map(({ icon, title }) => (
          <li key={title}>
            <IconTile icon={icon} name={title} heading="h2" />
          </li>
        ))}
      </TileGrid>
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
