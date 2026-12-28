import Link from "next/link";
import { Briefcase } from "lucide-react";
import { PageHeader } from "@/components/ui/Extras";
import { Button } from "@/components/ui/Button";
import { ListCard } from "@/components/dashboard/ListCard";
import { requireClient } from "@/server/page-session";
import { myProfessionals } from "@/server/modules/dashboard";
import { fmtDate, professionLabel } from "@/lib/format";

export const metadata = { title: "My professionals" };

export default async function Page() {
  const { user } = await requireClient();
  const rows = await myProfessionals(user.id);
  return (
    <>
      <PageHeader
        title="My professionals"
        description="Professionals who have accepted you as a client."
        actions={<Button href="/professionals">Find another</Button>}
      />
      <ListCard
        title="Working with"
        rows={rows}
        columns={[
          {
            key: "pro",
            header: "Professional",
            render: (r) =>
              r.pro ? (
                <Link className="text-royal-700 hover:underline" href={`/professionals/${r.pro.slug}`}>
                  {r.pro.user.name}
                </Link>
              ) : (
                r.workspace
              ),
          },
          {
            key: "type",
            header: "Profession",
            render: (r) => (r.pro ? professionLabel(r.pro.profession) : ""),
          },
          { key: "city", header: "City", render: (r) => r.pro?.city ?? "" },
          { key: "since", header: "Since", render: (r) => fmtDate(r.since) },
          {
            key: "act",
            header: "",
            render: (r) => (
              <Link className="text-royal-700 hover:underline" href={`/client/messages?new=${r.id}`}>
                Message
              </Link>
            ),
          },
        ]}
        empty={{
          icon: Briefcase,
          title: "No professionals yet",
          text: "Once a professional accepts your consultation request they will appear here.",
          action: <Button href="/professionals">Find a professional</Button>,
        }}
      />
    </>
  );
}
