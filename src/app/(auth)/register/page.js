import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/AuthForm";

export const metadata = { title: "Create account", robots: { index: false } };

async function Form({ searchParams }) {
  const sp = await searchParams;
  return <RegisterForm initialType={sp.type === "professional" ? "PRO" : "CLIENT"} />;
}
export default function Register({ searchParams }) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-500">Loading…</p>}>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}
