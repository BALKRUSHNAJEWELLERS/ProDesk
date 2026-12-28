"use client";
import { useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { api } from "@/lib/api-client";
import { ITR_SOURCES } from "@/lib/itr";
import { site } from "@/config/site";

// The page gets shorter when the form goes, so bring the thank-you message to the reader.
function showDone(el) {
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: "center" });
}

/** Register interest in ITR filing. Contact details only: it never asks for a PAN, income or documents. */
export function InterestForm({ years }) {
  const [state, setState] = useState({ busy: false, error: null, fields: {}, done: null });

  async function onSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const email = d.get("email").trim();
    setState({ busy: true, error: null, fields: {}, done: null });
    try {
      await api("/api/itr-enquiries", {
        method: "POST",
        body: {
          name: d.get("name"),
          email,
          phone: d.get("phone").trim() || undefined,
          financialYear: d.get("financialYear"),
          incomeSources: d.getAll("incomeSources"),
          message: d.get("message").trim() || undefined,
          consent: d.get("consent") === "on",
        },
      });
      setState({ busy: false, error: null, fields: {}, done: email });
    } catch (err) {
      setState({ busy: false, error: err.message, fields: err.fields ?? {}, done: null });
      form.elements.namedItem(Object.keys(err.fields ?? {})[0])?.focus?.();
    }
  }

  if (state.done)
    return (
      <div ref={showDone} tabIndex={-1} role="status" className="space-y-2 py-6 text-center outline-none">
        <CheckCircle2 className="mx-auto size-10 text-ok" aria-hidden />
        <h3 className="text-xl">Thank you, we have your details</h3>
        <p className="text-sm text-ink-700">
          We will write to {state.done} when ITR filing opens, or sooner if a professional can help you.
          Nothing has been filed for you, so keep to your own deadlines until then.
        </p>
      </div>
    );
  const f = state.fields;
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="itr-name" label="Your name" error={f.name}>
          <Input id="itr-name" name="name" autoComplete="name" required maxLength={100} />
        </Field>
        <Field id="itr-year" label="Financial year" hint="1 April to 31 March" error={f.financialYear}>
          <Select id="itr-year" name="financialYear" defaultValue={years[1]} required>
            {years.map((y, i) => (
              <option key={y} value={y}>
                {y}
                {i === 0 ? " (in progress)" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="itr-email" label="Email" error={f.email}>
          <Input id="itr-email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field id="itr-phone" label="Mobile number (optional)" error={f.phone}>
          <Input id="itr-phone" name="phone" type="tel" autoComplete="tel" />
        </Field>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Where does your income come from? (optional)</legend>
        <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          {ITR_SOURCES.map(([id, label]) => (
            <label key={id} className="flex items-center gap-2">
              <input
                type="checkbox"
                name="incomeSources"
                value={id}
                className="size-4 shrink-0 accent-royal-600"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        id="itr-message"
        label="Anything we should know? (optional)"
        hint="Please do not write your PAN, Aadhaar, passwords or bank details here."
        error={f.message}
      >
        <Textarea id="itr-message" name="message" maxLength={2000} />
      </Field>
      <div>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="consent"
            required
            className="mt-0.5 size-4 shrink-0 accent-royal-600"
          />
          <span>
            {site.name} may keep these details, contact me about ITR filing, and pass them to a verified
            professional on the platform who can help. See the{" "}
            <Link href="/privacy" className="text-royal-700 underline">
              privacy policy
            </Link>
            .
          </span>
        </label>
        {f.consent && (
          <p role="alert" className="mt-1 text-xs text-danger">
            {f.consent}
          </p>
        )}
      </div>
      {state.error && !Object.keys(f).length && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={state.busy}>
        {state.busy ? "Sending…" : "Register my interest"}
      </Button>
    </form>
  );
}
