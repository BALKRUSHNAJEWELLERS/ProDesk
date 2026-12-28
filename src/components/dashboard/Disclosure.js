"use client";
import { useState } from "react";

/**
 * A titled section that opens in place, for edit forms next to the thing they edit.
 * The content is built when it is first opened: a list of 50 tasks would otherwise carry 50 full forms.
 */
export function Disclosure({ label, open = false, children }) {
  const [used, setUsed] = useState(open);
  return (
    <details
      className="rounded-lg border border-ink-200"
      open={open}
      onToggle={(e) => e.currentTarget.open && setUsed(true)}
    >
      <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-royal-700">{label}</summary>
      {used && <div className="border-t border-ink-100 p-4">{children}</div>}
    </details>
  );
}
