import Link from "next/link";
import { Logo } from "./Logo";
import { site } from "@/config/site";

const cols = [
  {
    title: "Find help",
    links: [
      ["/professionals", "Find professionals"],
      ["/categories", "Categories"],
      ["/services", "Services"],
      ["/itr-filing", "ITR filing (coming soon)"],
      ["/for-professionals", "For professionals"],
    ],
  },
  {
    title: "Company",
    links: [
      ["/about", "About"],
      ["/contact", "Contact"],
      ["/faqs", "FAQs"],
    ],
  },
  {
    title: "Legal",
    links: [
      ["/privacy", "Privacy policy"],
      ["/terms", "Terms and conditions"],
    ],
  },
];

export function PublicFooter() {
  return (
    <footer className="bg-navy-900 text-sky-200">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-4">
        <div className="space-y-3">
          <Logo light />
          <p className="text-sm">{site.description}</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <h2 className="font-sans text-sm font-semibold text-white">{c.title}</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {c.links.map(([h, l]) => (
                <li key={h}>
                  <Link href={h} className="hover:text-white">
                    {l}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="border-t border-navy-700 px-4 py-4 text-center text-xs">
        {site.name} is a placeholder name. The platform connects users with independent professionals and does
        not itself provide legal, tax or accounting advice.
      </p>
    </footer>
  );
}
