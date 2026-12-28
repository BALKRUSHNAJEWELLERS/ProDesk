const tones = {
  neutral: "bg-ink-100 text-ink-700",
  info: "bg-sky-100 text-royal-700",
  success: "bg-emerald-50 text-ok",
  warning: "bg-amber-50 text-warn",
  danger: "bg-red-50 text-danger",
};
export function Badge({ tone = "neutral", children }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
