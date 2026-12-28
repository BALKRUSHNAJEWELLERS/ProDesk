"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { SlotPicker } from "@/components/marketplace/SlotPicker";
import { api } from "@/lib/api-client";
import { fromIstInput } from "@/lib/dates";

/**
 * Buttons for one booking. `actions` is worked out on the server (see BookingCard) so the browser never
 * decides what is allowed; the API re-checks every action anyway. Clients pick from the open slots of `slug`
 * or `slotsUrl`; with `anyTime` they may type a time when no slots are published.
 */
export function BookingActions({ endpoint, actions, side, slug, slotsUrl, anyTime, workspaceId }) {
  const router = useRouter();
  const uid = useId();
  const [open, setOpen] = useState(null); // action whose form is showing
  const [startsAt, setStartsAt] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState({ busy: false, error: null });

  async function send(body) {
    setState({ busy: true, error: null });
    try {
      await api(endpoint, { method: "PATCH", body, workspaceId });
      setState({ busy: false, error: null });
      setOpen(null);
      setStartsAt(null);
      router.refresh();
    } catch (e) {
      setState({ busy: false, error: Object.values(e.fields ?? {})[0] ?? e.message });
      if (e.code === "slot_taken") {
        setStartsAt(null);
        setRefresh((n) => n + 1);
      }
    }
  }
  function submit(e) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    const body = { action: open.action, note: d.note?.trim() || undefined };
    if (open.action === "PROPOSE_TIME") {
      const iso = startsAt ?? fromIstInput(d.startsAt)?.toISOString();
      if (!iso) return setState({ busy: false, error: "Choose a time" });
      body.startsAt = iso;
    }
    send(body);
  }

  if (!actions.length) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Button
            key={a.action}
            type="button"
            size="sm"
            variant={a.primary ? "primary" : "secondary"}
            disabled={state.busy}
            aria-expanded={a.form ? open?.action === a.action : undefined}
            onClick={() => {
              setState({ busy: false, error: null });
              if (a.form) setOpen(open?.action === a.action ? null : a);
              else send({ action: a.action });
            }}
          >
            {a.label}
          </Button>
        ))}
      </div>
      {open && (
        <form
          method="post"
          onSubmit={submit}
          className="space-y-3 rounded-lg border border-ink-200 bg-sky-50 p-4"
          noValidate
        >
          {open.action === "PROPOSE_TIME" &&
            (side === "CLIENT" ? (
              <SlotPicker
                slug={slug}
                url={slotsUrl}
                value={startsAt}
                onChange={setStartsAt}
                refresh={refresh}
                emptyText="No open times right now. Message the professional to agree a new time."
                unpublished={
                  anyTime && (
                    <Field id={`${uid}-t`} label="Time you would like" hint="India Standard Time">
                      <Input id={`${uid}-t`} name="startsAt" type="datetime-local" className="max-w-xs" />
                    </Field>
                  )
                }
              />
            ) : (
              <Field id={`${uid}-t`} label="New time" hint="The client has to accept it before it changes.">
                <Input id={`${uid}-t`} name="startsAt" type="datetime-local" className="max-w-xs" />
              </Field>
            ))}
          <Field id={`${uid}-n`} label="Note (optional)">
            <Textarea id={`${uid}-n`} name="note" maxLength={500} />
          </Field>
          <Button type="submit" size="sm" disabled={state.busy}>
            {state.busy ? "Sending…" : open.confirmLabel}
          </Button>
        </form>
      )}
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </div>
  );
}
