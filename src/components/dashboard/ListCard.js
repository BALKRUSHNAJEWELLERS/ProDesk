import { Card, CardHeader } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/Extras";

/** Card with a header and either a table of rows or a friendly empty state. */
export function ListCard({ title, description, action, rows, columns, rowKey = "id", empty }) {
  return (
    <Card>
      <CardHeader title={title} description={description} action={action} />
      {rows.length ? (
        <DataTable columns={columns} rows={rows} rowKey={rowKey} />
      ) : (
        <EmptyState icon={empty.icon} title={empty.title} text={empty.text} action={empty.action} />
      )}
    </Card>
  );
}
