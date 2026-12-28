import Link from "next/link";
import { Card } from "./Card";

const inner = "flex h-full flex-col items-center justify-center gap-3 px-3 py-6 text-center sm:px-4 sm:py-7";

/** A box with only an icon and a name. With `href` the whole box is a link. */
export function IconTile({ icon: Icon, name, href, heading: Heading = "h3" }) {
  const body = (
    <>
      <span
        className={`grid size-14 shrink-0 place-items-center rounded-2xl bg-sky-100 text-royal-600 ${
          href ? "transition-colors group-hover:bg-royal-600 group-hover:text-white" : ""
        }`}
      >
        <Icon className="size-7" strokeWidth={1.75} aria-hidden />
      </span>
      <Heading className="font-sans text-sm font-semibold leading-snug sm:text-base">{name}</Heading>
    </>
  );
  if (!href) return <Card className={inner}>{body}</Card>;
  return (
    <Link href={href} className="group block h-full rounded-card">
      <Card
        className={`${inner} transition duration-200 group-hover:border-royal-500 group-hover:shadow-lg motion-safe:group-hover:-translate-y-0.5`}
      >
        {body}
      </Card>
    </Link>
  );
}

/** Tiles side by side: two on a phone, `columns` on a computer. */
export function TileGrid({ as: Tag = "ul", columns = 4, className = "", children }) {
  const wide = { 3: "md:grid-cols-3", 4: "md:grid-cols-4" }[columns];
  // On a phone, a last tile that would stand alone takes the full width
  return (
    <Tag
      className={`grid grid-cols-2 gap-3 sm:gap-4 max-md:[&>*:last-child:nth-child(odd)]:col-span-2 ${wide} ${className}`}
    >
      {children}
    </Tag>
  );
}
