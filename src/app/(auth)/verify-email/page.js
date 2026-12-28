import { Suspense } from "react";
import { VerifyEmail } from "@/components/auth/VerifyEmail";

export const metadata = { title: "Verify email", robots: { index: false } };

async function Body({ searchParams }) {
  const { token } = await searchParams;
  return <VerifyEmail token={typeof token === "string" ? token : undefined} />;
}
export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-500">Loading…</p>}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
