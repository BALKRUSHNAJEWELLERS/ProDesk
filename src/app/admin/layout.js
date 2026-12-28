import { Suspense } from "react";
import { GuardedShell } from "../_components/GuardedShell";
import { DashboardSkeleton } from "@/components/dashboard/states";
import { adminNav } from "@/config/nav";

export const metadata = {
  title: { default: "Admin", template: "%s | Admin" },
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
      <GuardedShell kind="admin" nav={adminNav} title="Administration">
        {children}
      </GuardedShell>
    </Suspense>
  );
}
