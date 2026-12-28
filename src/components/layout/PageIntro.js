export function PageIntro({ title, text, children }) {
  return (
    <section className="border-b border-ink-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-3xl md:text-4xl">{title}</h1>
        {text && <p className="mt-3 max-w-2xl text-ink-700">{text}</p>}
        {children}
      </div>
    </section>
  );
}
