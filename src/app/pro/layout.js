import { Suspense } from "react";
import { GuardedShell } from "../_components/GuardedShell";
import { DashboardSkeleton } from "@/components/dashboard/states";
import { proNav } from "@/config/nav";

export const metadata = {
  title: { default: "Professional workspace", template: "%s | Workspace" },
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
      <GuardedShell kind="pro" nav={proNav} title="Professional workspace">
        {children}
      </GuardedShell>
    </Suspense>
  );
}
