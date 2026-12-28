import { Suspense } from "react";
import { GuardedShell } from "../_components/GuardedShell";
import { DashboardSkeleton } from "@/components/dashboard/states";
import { clientNav } from "@/config/nav";

export const metadata = {
  title: { default: "Client portal", template: "%s | Client portal" },
  robots: { index: false },
};

export default function Layout({ children }) {
  return (
    <Suspense
      fallback={
        <div className="p-8">
          <DashboardSkeleton />
        </div>
      }
    >
      <GuardedShell kind="client" nav={clientNav} title="Client portal">
        {children}
      </GuardedShell>
    </Suspense>
  );
}
