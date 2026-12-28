import Link from "next/link";

const variants = {
  primary: "bg-royal-600 text-white hover:bg-royal-700 shadow-sm",
  secondary: "bg-white text-navy-900 border border-ink-300 hover:bg-sky-100",
  ghost: "text-royal-700 hover:bg-sky-100",
  danger: "bg-danger text-white hover:opacity-90",
};
// Bigger where fingers are used
const sizes = {
  sm: "h-8 px-3 text-sm pointer-coarse:h-10",
  md: "h-10 px-4 text-sm pointer-coarse:h-11",
  lg: "h-12 px-6 text-base",
};

export function Button({ variant = "primary", size = "md", href, className = "", ...props }) {
  const cls = `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none ${variants[variant]} ${sizes[size]} ${className}`;
  return href ? <Link href={href} className={cls} {...props} /> : <button className={cls} {...props} />;
}
