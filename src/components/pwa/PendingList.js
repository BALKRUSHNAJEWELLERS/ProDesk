"use client";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import { offlineChanged, sync, useOfflineState } from "@/pwa/offline";
import { canForce, discardOp, retryOp } from "@/pwa/queue";

const STATE = {
  waiting: ["Waiting", "info"],
  failed: ["Not accepted", "danger"],
  conflict: ["Changed by someone else", "warning"],
};

/** Everything made without a connection that the server does not have yet, with a way to settle problems. */
export function PendingList() {
  const { ops, sending, online } = useOfflineState();
  if (!ops.length)
    return (
      <Card className="p-8 text-center text-sm text-ink-500">
        Nothing is waiting. Everything has been sent.
      </Card>
    );
  const again = async (op, options) => {
    await retryOp(op, options);
    await offlineChanged();
    sync().catch(() => {});
  };
  const discard = async (op) => {
    if (!window.confirm(`Delete “${op.content.label}” from this device? It will not be sent.`)) return;
    await discardOp(op.id);
    await offlineChanged();
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-700" role="status">
          {sending
            ? "Sending…"
            : online
              ? "Changes are sent in this order."
              : "Sent automatically when the connection returns and the app is open."}
        </p>
        <Button size="sm" variant="secondary" type="button" disabled={sending} onClick={() => sync()}>
          Send now
        </Button>
      </div>
      <Card>
        <ul className="divide-y divide-ink-100">
          {ops.map((op) => {
            const [label, tone] = STATE[op.state];
            return (
              <li key={op.id} className="space-y-2 px-4 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-medium text-navy-900 [overflow-wrap:anywhere]">
                    {op.content.label}
                  </p>
                  <Badge tone={tone}>{label}</Badge>
                </div>
                <p className="text-ink-500">
                  {[fmtDateTime(op.at), op.content.upload && fmtBytes(op.content.upload.size)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {op.error && <p className="text-danger">{op.error}</p>}
                <div className="flex flex-wrap gap-2">
                  {op.state === "failed" && (
                    <Button size="sm" variant="secondary" type="button" onClick={() => again(op)}>
                      Try again
                    </Button>
                  )}
                  {canForce(op) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      type="button"
                      onClick={() => again(op, { force: true })}
                    >
                      Use my change
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    type="button"
                    disabled={sending}
                    onClick={() => discard(op)}
                  >
                    {op.state === "conflict" ? "Keep theirs" : "Delete"}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
