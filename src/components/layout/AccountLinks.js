"use client";
import { Button } from "@/components/ui/Button";
import { useAccount } from "@/lib/account";

/** Log in and register, or the way back to the dashboard for someone who is signed in. */
export function AccountLinks() {
  const kind = useAccount();
  if (kind)
    return (
      <Button size="sm" href={`/${kind}`} prefetch={false}>
        My dashboard
      </Button>
    );
  return (
    <>
      <Button variant="ghost" size="sm" href="/login" className="max-sm:hidden">
        Log in
      </Button>
      <Button size="sm" href="/register">
        Get started
      </Button>
    </>
  );
}
