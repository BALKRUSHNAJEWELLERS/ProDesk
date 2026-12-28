import { Suspense } from "react";
import { ResetForm } from "@/components/auth/AuthForm";

export const metadata = { title: "New password", robots: { index: false } };

async function Body({ searchParams }) {
  const { token } = await searchParams;
  return <ResetForm token={typeof token === "string" ? token : undefined} />;
}
export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-500">Loading…</p>}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
