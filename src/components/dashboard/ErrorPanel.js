"use client";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";

/** Body of every dashboard error.js. Shows a safe message (never a stack trace) and a retry. */
export function ErrorPanel({ error, reset }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-red-50 text-danger">
        <TriangleAlert className="size-6" aria-hidden />
      </span>
      <h2 className="text-xl">We could not load this page</h2>
      <p className="text-sm text-ink-500">
        Something went wrong on our side. Your data is safe. Try again, and contact support if it keeps
        happening.
      </p>
      {error?.digest && <p className="text-xs text-ink-500">Reference: {error.digest}</p>}
      <Button onClick={() => reset()}>Try again</Button>
    </div>
  );
}
