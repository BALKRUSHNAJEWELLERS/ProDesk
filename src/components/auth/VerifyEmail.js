"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api-client";

/** With ?token: consumes it once. Without: tells a signed-in, unverified user to check their inbox. */
export function VerifyEmail({ token }) {
  const [state, setState] = useState(token ? "working" : "waiting");
  const [msg, setMsg] = useState(null);
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // verification links are single-use: never submit twice
    api("/api/auth/verify-email", { method: "POST", body: { token } })
      .then(() => setState("ok"))
      .catch((e) => {
        setMsg(e.message);
        setState("error");
      });
  }, [token]);

  async function resend() {
    setMsg(null);
    try {
      await api("/api/auth/resend-verification", { method: "POST" });
      setMsg("A new link has been sent.");
    } catch (e) {
      setMsg(e.status === 401 ? "Log in first, then request a new link." : e.message);
    }
  }

  if (state === "working") return <p role="status">Verifying your email…</p>;
  if (state === "ok")
    return (
      <div className="space-y-4" role="status">
        <h1 className="text-3xl">Email verified</h1>
        <p className="text-sm text-ink-700">Your account is active. Log in to continue.</p>
        <Button href="/login" className="w-full">
          Log in
        </Button>
      </div>
    );
  return (
    <div className="space-y-4">
      <h1 className="text-3xl">{state === "error" ? "That link did not work" : "Verify your email"}</h1>
      <p className="text-sm text-ink-700">
        {state === "error"
          ? "It may have expired or already been used. Log in and request a new one."
          : "We sent a verification link to your email. Open it to activate your account."}
      </p>
      {msg && (
        <p role="status" className="text-sm text-ok">
          {msg}
        </p>
      )}
      <Button onClick={resend} variant="secondary" className="w-full">
        Send a new link
      </Button>
      <p className="text-center text-sm">
        <Link href="/login" className="text-royal-700 hover:underline">
          Back to log in
        </Link>
      </p>
    </div>
  );
}
