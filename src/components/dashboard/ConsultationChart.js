import { BarChart } from "@/components/ui/BarChart";
import { fmtDate } from "@/lib/format";

const UNIT = { day: "Day", week: "Week from", month: "Month" };
const monthName = (d) =>
  new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(
    new Date(`${d}T12:00:00+05:30`),
  );

/** Consultation requests over time, from activityReport(). */
export function ConsultationChart({ report }) {
  const { series, total } = report.consultations;
  const label = (d) =>
    report.unit === "month" ? monthName(d) : `${report.unit === "week" ? "Week from " : ""}${fmtDate(d)}`;
  if (!total) return <p className="py-10 text-center text-sm text-ink-500">No requests in this period.</p>;
  return (
    <BarChart
      bars={series.map((b) => ({ key: b.start, label: label(b.start), value: b.value }))}
      unitLabel={UNIT[report.unit]}
      valueHeader="Requests"
      summary={`Consultation requests per ${report.unit}, ${total} in total`}
    />
  );
}
