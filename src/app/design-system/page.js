import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { DataTable } from "@/components/ui/DataTable";

export const metadata = { title: "Design system", robots: { index: false } };

const nav = [
  { href: "/design-system", label: "Today", icon: "LayoutDashboard" },
  { href: "/clients", label: "Clients", icon: "Users" },
  { href: "/documents", label: "Documents", icon: "FileText" },
  { href: "/tasks", label: "Tasks", icon: "ListChecks" },
  { href: "/calendar", label: "Calendar", icon: "CalendarDays" },
];
const rows = [
  {
    id: 1,
    client: "Sharma Traders",
    task: "GSTR-3B filing",
    due: "20 Jan",
    status: <Badge tone="warning">Awaiting documents</Badge>,
  },
  {
    id: 2,
    client: "Patel & Sons LLP",
    task: "Annual ROC filing",
    due: "30 Jan",
    status: <Badge tone="info">In progress</Badge>,
  },
  {
    id: 3,
    client: "Mehta Foods",
    task: "ITR review",
    due: "02 Feb",
    status: <Badge tone="success">Completed</Badge>,
  },
];
const columns = [
  { key: "client", header: "Client" },
  { key: "task", header: "Task" },
  { key: "due", header: "Due" },
  { key: "status", header: "Status" },
];

export default function DesignSystem() {
  return (
    <AppShell nav={nav} title="Design system" actions={<Button size="sm">New client</Button>}>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader title="Due this week" description="Deadline-centric table, stacks on mobile" />
          <DataTable columns={columns} rows={rows} />
        </Card>
        <Card>
          <CardHeader title="Buttons and badges" />
          <CardBody className="flex flex-wrap items-center gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Badge>Neutral</Badge>
            <Badge tone="success">Verified</Badge>
            <Badge tone="danger">Overdue</Badge>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Form" />
          <CardBody className="space-y-4">
            <Field id="n" label="Client name">
              <Input id="n" placeholder="e.g. Sharma Traders" />
            </Field>
            <Field id="t" label="Type" hint="Used to pick compliance templates">
              <Select id="t">
                <option>Company</option>
                <option>Individual</option>
              </Select>
            </Field>
            <Field id="m" label="Notes" error="Notes are required">
              <Textarea id="m" />
            </Field>
          </CardBody>
        </Card>
      </div>
    </AppShell>
  );
}
