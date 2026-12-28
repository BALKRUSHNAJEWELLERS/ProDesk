import { Suspense } from "react";
import { LoginForm } from "@/components/auth/AuthForm";

export const metadata = { title: "Log in", robots: { index: false } };

async function Form({ searchParams }) {
  const sp = await searchParams;
  const notice = sp.error === "suspended" ? "This account is suspended. Contact support." : undefined;
  return <LoginForm next={typeof sp.next === "string" ? sp.next : undefined} notice={notice} />;
}
export default function Login({ searchParams }) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-500">Loading…</p>}>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}
