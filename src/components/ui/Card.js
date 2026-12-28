export function Card({ className = "", children, ...props }) {
  return (
    <div className={`rounded-card border border-ink-200 bg-white shadow-card ${className}`} {...props}>
      {children}
    </div>
  );
}
export function CardHeader({ title, action, description }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-ink-100 px-5 py-4">
      <div>
        <h3 className="text-base font-semibold font-sans">{title}</h3>
        {description && <p className="mt-0.5 text-sm text-ink-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function CardBody({ className = "", children }) {
  return <div className={`p-5 ${className}`}>{children}</div>;
}
