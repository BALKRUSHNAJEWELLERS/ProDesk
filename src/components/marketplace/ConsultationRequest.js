"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Field, Select, Textarea } from "@/components/ui/Field";
import { api } from "@/lib/api-client";
import { MODES } from "@/lib/format";
import { SlotPicker } from "./SlotPicker";

/**
 * Request box on a public profile. The page is cached and shared, so who is signed in is learned in the
 * browser from /api/auth/me. Only client accounts can send requests (the API enforces this too).
 */
export function ConsultationRequest({ slug, services, informational, accepting }) {
  const [me, setMe] = useState(undefined); // undefined = loading, null = signed out
  const [startsAt, setStartsAt] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState({ busy: false, error: null, fields: {}, sent: false });

  useEffect(() => {
    api("/api/auth/me")
      .then((r) => setMe(r.user))
      .catch(() => setMe(null));
  }, []);

  if (!accepting)
    return (
      <Button href="/professionals?available=1" variant="secondary" className="w-full">
        See who is accepting clients
      </Button>
    );
  const label = informational ? "Contact" : "Request consultation";
  if (me === undefined)
    return (
      <Button className="w-full" size="lg" disabled>
        {label}
      </Button>
    );
  if (me === null)
    return (
      <Button
        size="lg"
        className="w-full"
        href={`/login?next=${encodeURIComponent(`/professionals/${slug}`)}`}
      >
        Log in to {label.toLowerCase()}
      </Button>
    );
  if (me.role !== "CLIENT")
    return <p className="text-sm text-ink-500">Consultation requests are sent from client accounts.</p>;
  if (state.sent)
    return (
      <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-ok">
        Request sent. The time is booked once it is accepted. Track it in your{" "}
        <Link href="/client/consultations" className="underline">
          client portal
        </Link>
        .
      </p>
    );

  async function onSubmit(e) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    setState({ busy: true, error: null, fields: {}, sent: false });
    try {
      await api("/api/consultations", {
        method: "POST",
        body: {
          professionalSlugs: [slug],
          serviceSlug: d.serviceSlug || undefined,
          message: d.message || undefined,
          startsAt: startsAt ?? undefined,
          mode: d.mode,
        },
      });
      setState({ busy: false, error: null, fields: {}, sent: true });
    } catch (err) {
      setState({ busy: false, error: err.message, fields: err.fields ?? {}, sent: false });
      if (err.code === "slot_taken") {
        setStartsAt(null);
        setRefresh((n) => n + 1);
      }
    }
  }
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-3" noValidate>
      {services.length > 0 && (
        <Field id="serviceSlug" label="Service (optional)" error={state.fields.serviceSlug}>
          <Select id="serviceSlug" name="serviceSlug" defaultValue="">
            <option value="">General enquiry</option>
            {services.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-ink-900">Preferred time (optional)</p>
        <SlotPicker slug={slug} value={startsAt} onChange={setStartsAt} refresh={refresh} />
      </div>
      <Field id="mode" label="Meet by">
        <Select id="mode" name="mode" defaultValue="VIDEO">
          {Object.entries(MODES).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="message" label="Message (optional)" error={state.fields.message}>
        <Textarea id="message" name="message" maxLength={2000} placeholder="What do you need help with?" />
      </Field>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={state.busy}>
        {state.busy ? "Sending…" : label}
      </Button>
    </form>
  );
}
