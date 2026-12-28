import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { outbox } from "@/server/mail";

export const metadata = { title: "Dev outbox", robots: { index: false } };

// Development only: no email provider is connected, so this is where verification and reset links appear.
async function Messages() {
  await connection();
  if (process.env.NODE_ENV === "production") notFound();
  const items = [...outbox].reverse();
  return items.length ? (
    <ul className="space-y-3">
      {items.map((m, i) => (
        <li key={i} className="rounded-card border border-ink-200 bg-white p-4 text-sm">
          <p className="font-medium">{m.subject}</p>
          <p className="text-xs text-ink-500">
            to {m.to} at {new Date(m.at).toLocaleString()}
          </p>
          <pre className="mt-2 whitespace-pre-wrap break-all text-xs">{m.text}</pre>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-ink-500">No messages yet.</p>
  );
}
export default function Page() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-2xl">Dev outbox</h1>
      <p className="text-sm text-ink-500">Not available in production.</p>
      <Suspense fallback={<p>Loading…</p>}>
        <Messages />
      </Suspense>
    </main>
  );
}
