"use client";
import { useState } from "react";
import Link from "next/link";
import { Field, Input, Select } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api-client";
import { homeForRole, safeNext } from "@/lib/redirect";
import { needsRegistration, professions } from "@/config/site";

function useSubmit(run) {
  const [state, setState] = useState({ busy: false, error: null, fields: {} });
  async function onSubmit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setState({ busy: true, error: null, fields: {} });
    try {
      await run(data);
      setState((s) => ({ ...s, busy: false }));
    } catch (err) {
      setState({ busy: false, error: err.message, fields: err.fields ?? {} });
    }
  }
  return [state, onSubmit];
}

const FormError = ({ state }) =>
  state.error && !Object.keys(state.fields).length ? (
    <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-danger">
      {state.error}
    </p>
  ) : null;

export function LoginForm({ next, notice }) {
  const [state, onSubmit] = useSubmit(async (d) => {
    const { user } = await api("/api/auth/login", {
      method: "POST",
      body: { email: d.email, password: d.password },
    });
    const dest =
      user.status === "PENDING_VERIFICATION" ? "/verify-email" : (safeNext(next) ?? homeForRole(user.role));
    window.location.assign(dest);
  });
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate>
      <div>
        <h1 className="text-3xl">Welcome back</h1>
        <p className="mt-1 text-sm text-ink-500">Log in to your account.</p>
      </div>
      {notice && (
        <p role="status" className="rounded-lg bg-sky-50 p-3 text-sm text-navy-900">
          {notice}
        </p>
      )}
      <FormError state={state} />
      <Field id="email" label="Email" error={state.fields.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field id="password" label="Password" error={state.fields.password}>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <div className="text-right text-sm">
        <Link href="/forgot-password" className="text-royal-700 hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" className="w-full" disabled={state.busy}>
        {state.busy ? "Signing in…" : "Log in"}
      </Button>
      <p className="text-center text-sm text-ink-500">
        New here?{" "}
        <Link href="/register" className="text-royal-700 hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function RegisterForm({ initialType = "CLIENT" }) {
  const [mode, setMode] = useState(initialType === "PRO" ? "PRO" : "CLIENT");
  const [profession, setProfession] = useState("CHARTERED_ACCOUNTANT");
  const [done, setDone] = useState(null);
  const [state, onSubmit] = useSubmit(async (d) => {
    const body = {
      email: d.email,
      password: d.password,
      name: d.name,
      phone: d.phone,
      city: d.city,
      state: d.state || undefined,
      acceptTerms: d.acceptTerms === "on",
      accountType: mode === "PRO" ? profession : "CLIENT",
    };
    if (mode === "PRO") {
      body.qualifications = String(d.qualifications ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      body.experienceYears = d.experienceYears === "" ? undefined : Number(d.experienceYears);
      body.registrationBody = d.registrationBody || undefined;
      body.registrationNumber = d.registrationNumber || undefined;
    }
    await api("/api/auth/register", { method: "POST", body });
    setDone(d.email);
  });

  if (done)
    return (
      <div className="space-y-4" role="status">
        <h1 className="text-3xl">Check your email</h1>
        <p className="text-sm text-ink-700">
          If <strong>{done}</strong> can be registered, we have sent a verification link. Open it to activate
          your account, then log in.
        </p>
        <Button href="/login" className="w-full">
          Go to log in
        </Button>
        {process.env.NODE_ENV !== "production" && (
          <p className="text-xs text-ink-500">
            Development only: no email provider is connected, so read the message in the{" "}
            <Link href="/dev/outbox" className="text-royal-700 underline">
              dev outbox
            </Link>
            .
          </p>
        )}
      </div>
    );

  const err = (k) => state.fields[k];
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate>
      <div>
        <h1 className="text-3xl">Create your account</h1>
        <p className="mt-1 text-sm text-ink-500">Takes about a minute.</p>
      </div>
      <fieldset className="grid grid-cols-2 gap-2" aria-label="Account type">
        {[
          ["CLIENT", "I need a professional"],
          ["PRO", "I am a professional"],
        ].map(([v, l]) => (
          <label
            key={v}
            className={`cursor-pointer rounded-lg border p-3 text-center text-sm font-medium ${mode === v ? "border-2 border-royal-600 bg-sky-50" : "border-ink-300"}`}
          >
            <input
              type="radio"
              name="t"
              checked={mode === v}
              onChange={() => setMode(v)}
              className="sr-only"
            />
            {l}
          </label>
        ))}
      </fieldset>
      <FormError state={state} />
      <Field id="name" label="Full name" error={err("name")}>
        <Input id="name" name="name" autoComplete="name" required />
      </Field>
      <Field id="email" label="Email" error={err("email")}>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field id="phone" label="Mobile number" hint="10-digit Indian mobile" error={err("phone")}>
        <Input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="98765 43210"
          required
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="city" label="City" error={err("city")}>
          <Input id="city" name="city" autoComplete="address-level2" required />
        </Field>
        <Field id="state" label="State" error={err("state")}>
          <Input id="state" name="state" autoComplete="address-level1" />
        </Field>
      </div>
      {mode === "PRO" && (
        <>
          <Field id="profession" label="Professional category" error={err("accountType")}>
            <Select id="profession" value={profession} onChange={(e) => setProfession(e.target.value)}>
              {professions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="qualifications"
            label="Qualifications"
            hint="Comma separated, e.g. B.Com, ACA"
            error={err("qualifications")}
          >
            <Input id="qualifications" name="qualifications" required />
          </Field>
          <Field id="experienceYears" label="Years of experience" error={err("experienceYears")}>
            <Input
              id="experienceYears"
              name="experienceYears"
              type="number"
              min="0"
              max="80"
              inputMode="numeric"
              required
            />
          </Field>
          <Field
            id="registrationBody"
            label={`Registration body${needsRegistration(profession) ? "" : " (if applicable)"}`}
            hint="e.g. ICAI, ICSI, Bar Council of Gujarat"
            error={err("registrationBody")}
          >
            <Input id="registrationBody" name="registrationBody" required={needsRegistration(profession)} />
          </Field>
          <Field
            id="registrationNumber"
            label={`Registration number${needsRegistration(profession) ? "" : " (if applicable)"}`}
            hint="You will upload supporting documents after signing in"
            error={err("registrationNumber")}
          >
            <Input
              id="registrationNumber"
              name="registrationNumber"
              required={needsRegistration(profession)}
            />
          </Field>
        </>
      )}
      <Field id="password" label="Password" hint="At least 12 characters" error={err("password")}>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="acceptTerms" className="mt-0.5 size-4 accent-royal-600" required />
        <span>
          I accept the{" "}
          <Link href="/terms" className="text-royal-700 underline">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="text-royal-700 underline">
            Privacy Policy
          </Link>
          .{err("acceptTerms") && <span className="block text-xs text-danger">{err("acceptTerms")}</span>}
        </span>
      </label>
      <Button type="submit" className="w-full" disabled={state.busy}>
        {state.busy ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-ink-500">
        Already registered?{" "}
        <Link href="/login" className="text-royal-700 hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}

export function ForgotForm() {
  const [sent, setSent] = useState(false);
  const [state, onSubmit] = useSubmit(async (d) => {
    await api("/api/auth/forgot-password", { method: "POST", body: { email: d.email } });
    setSent(true);
  });
  if (sent)
    return (
      <div className="space-y-4" role="status">
        <h1 className="text-3xl">Check your email</h1>
        <p className="text-sm text-ink-700">
          If an account exists for that address, we have sent a reset link. It works once and expires in an
          hour.
        </p>
        {process.env.NODE_ENV !== "production" && (
          <p className="text-xs text-ink-500">
            Development only: read it in the{" "}
            <Link href="/dev/outbox" className="text-royal-700 underline">
              dev outbox
            </Link>
            .
          </p>
        )}
      </div>
    );
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate>
      <div>
        <h1 className="text-3xl">Reset your password</h1>
        <p className="mt-1 text-sm text-ink-500">We will email you a link.</p>
      </div>
      <FormError state={state} />
      <Field id="email" label="Email" error={state.fields.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Button type="submit" className="w-full" disabled={state.busy}>
        {state.busy ? "Sending…" : "Send reset link"}
      </Button>
      <p className="text-center text-sm">
        <Link href="/login" className="text-royal-700 hover:underline">
          Back to log in
        </Link>
      </p>
    </form>
  );
}

export function ResetForm({ token }) {
  const [done, setDone] = useState(false);
  const [state, onSubmit] = useSubmit(async (d) => {
    await api("/api/auth/reset-password", { method: "POST", body: { token, password: d.password } });
    setDone(true);
  });
  if (!token)
    return (
      <div className="space-y-3">
        <h1 className="text-3xl">Link missing</h1>
        <p className="text-sm text-ink-700">Open the reset link from your email, or request a new one.</p>
        <Button href="/forgot-password" className="w-full">
          Request a new link
        </Button>
      </div>
    );
  if (done)
    return (
      <div className="space-y-4" role="status">
        <h1 className="text-3xl">Password updated</h1>
        <p className="text-sm text-ink-700">
          You have been signed out everywhere. Log in with your new password.
        </p>
        <Button href="/login" className="w-full">
          Log in
        </Button>
      </div>
    );
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate>
      <h1 className="text-3xl">Choose a new password</h1>
      <FormError state={state} />
      <Field
        id="password"
        label="New password"
        hint="At least 12 characters"
        error={state.fields.password ?? state.fields.token}
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </Field>
      <Button type="submit" className="w-full" disabled={state.busy}>
        {state.busy ? "Saving…" : "Update password"}
      </Button>
    </form>
  );
}
