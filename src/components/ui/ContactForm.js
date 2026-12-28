"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { api } from "@/lib/api-client";

const START = { busy: false, error: null, fields: {}, done: false };

export function ContactForm() {
  const [state, setState] = useState(START);
  async function onSubmit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    setState({ ...START, busy: true });
    try {
      await api("/api/contact", { method: "POST", body });
      setState({ ...START, done: true });
    } catch (err) {
      setState({ ...START, error: err.message, fields: err.fields ?? {} });
    }
  }
  if (state.done)
    return (
      <p role="status" className="py-6 text-center">
        Thank you. Your message was sent; we will answer by email.
      </p>
    );
  const f = state.fields;
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field id="name" label="Your name" error={f.name}>
        <Input id="name" name="name" autoComplete="name" maxLength={100} />
      </Field>
      <Field id="email" label="Email" error={f.email}>
        <Input id="email" name="email" type="email" autoComplete="email" />
      </Field>
      <Field id="message" label="Message" error={f.message}>
        <Textarea id="message" name="message" maxLength={4000} />
      </Field>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={state.busy}>
        {state.busy ? "Sending…" : "Send message"}
      </Button>
    </form>
  );
}
