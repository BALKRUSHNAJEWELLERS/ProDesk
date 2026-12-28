// 16px on phones: with smaller text an iPhone zooms the page in when a field gets the focus
const base =
  "w-full rounded-lg border border-ink-300 bg-white px-3 text-base text-ink-900 md:text-sm placeholder:text-ink-500 focus:border-royal-600 focus:ring-2 focus:ring-sky-200 outline-none disabled:bg-ink-100";

export function Field({ label, hint, error, id, children }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink-900">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-ink-500">{hint}</p>
      )}
    </div>
  );
}
export function Input({ className = "", ...props }) {
  return <input className={`${base} h-11 md:h-10 ${className}`} {...props} />;
}
export function Select({ className = "", children, ...props }) {
  return (
    <select className={`${base} h-11 md:h-10 ${className}`} {...props}>
      {children}
    </select>
  );
}
export function Textarea({ className = "", ...props }) {
  return <textarea className={`${base} py-2 min-h-24 ${className}`} {...props} />;
}
