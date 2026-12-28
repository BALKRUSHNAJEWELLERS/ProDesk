import Link from "next/link";
import { site } from "@/config/site";

export function LogoMark({ className = "size-8" }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#1f4fd8" />
      <path
        d="M22 47V17h13a9.5 9.5 0 0 1 0 19H22"
        fill="none"
        stroke="#fff"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M34 46l5 5 10-12"
        fill="none"
        stroke="#b3cdfa"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ light = false, href = "/" }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-2 font-display text-xl font-semibold ${light ? "text-white" : "text-navy-900"}`}
    >
      <LogoMark />
      {site.name}
    </Link>
  );
}
