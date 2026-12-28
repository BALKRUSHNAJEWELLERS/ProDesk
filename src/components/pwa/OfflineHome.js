"use client";
import { useEffect, useRef, useState } from "react";
import { CloudOff, Wifi } from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { fmtDateTime } from "@/lib/format";
import { readCopy, resumeOffline, savedPerson, sync, useOfflineState } from "@/pwa/offline";
import { withPending } from "@/pwa/overlay";
import { safeNext } from "@/lib/redirect";
import { sectionsFor } from "./offline-sections";
import { PendingList } from "./PendingList";

/** What can be read and prepared without a connection, and what is waiting to be sent. */
export function OfflineHome() {
  const s = useOfflineState();
  const [copy, setCopy] = useState({ loading: true });
  const [from, setFrom] = useState(null);
  const [tab, setTab] = useState(null);
  const [checking, setChecking] = useState(false);
  const tabRow = useRef(null);

  useEffect(() => resumeOffline(), []);
  // Runs again when a newer copy was saved
  useEffect(() => {
    let stopped = false;
    const person = savedPerson();
    (async () => {
      const saved = person && (await readCopy(person.id));
      if (stopped) return;
      setCopy({ loading: false, person, saved });
      setFrom(safeNext(new URLSearchParams(window.location.search).get("from")) ?? null);
    })();
    return () => {
      stopped = true;
    };
  }, [s.savedAt, s.needsLogin, s.on]);

  const { person, saved } = copy;
  const data = withPending(saved?.data, s.ops);
  const sections = person && data ? sectionsFor(person.kind, data) : [];
  const tabs = [
    ...sections.map((x) => ({ id: x.id, label: x.label, count: x.count })),
    ...(s.on ? [{ id: "waiting", label: "Waiting to be sent", count: s.ops.length }] : []),
  ];
  const wanted = tab ?? tabFor(from, s.ops, tabs);
  const active = tabs.find((t) => t.id === wanted)?.id ?? tabs[0]?.id;
  const section = sections.find((x) => x.id === active);
  // The row of tabs is wider than a phone: bring the chosen one into view
  useEffect(() => {
    tabRow.current
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active, tabs.length]);
  const back = from ?? "/open";

  async function retry() {
    setChecking(true);
    const reachable = await fetch("/api/health", { cache: "no-store" }).then(
      () => true,
      () => false,
    );
    if (reachable) {
      await sync().catch(() => {});
      return window.location.assign(back);
    }
    setChecking(false);
  }

  return (
    <div className="mx-auto min-h-dvh max-w-3xl px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center justify-between gap-4">
        <Logo href={person ? `/${person.kind}` : "/"} />
        {s.online && !copy.loading ? (
          // A normal link: the whole page is loaded again from the server
          <a
            href={back}
            className="inline-flex h-10 items-center rounded-lg bg-royal-600 px-4 text-sm font-medium text-white hover:bg-royal-700"
          >
            Continue online
          </a>
        ) : (
          <Button type="button" variant="secondary" onClick={retry} disabled={checking}>
            {checking ? "Checking…" : "Try again"}
          </Button>
        )}
      </header>
      <Card
        role="status"
        className={`mb-4 flex items-start gap-3 p-4 text-sm ${s.online ? "" : "border-amber-200! bg-amber-50!"}`}
      >
        {s.online ? (
          <Wifi className="mt-0.5 size-5 shrink-0 text-ok" aria-hidden />
        ) : (
          <CloudOff className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
        )}
        <div className="space-y-1">
          <h1 className="font-sans text-base font-semibold tracking-normal">
            {s.online ? "Saved on this device" : "You are offline"}
          </h1>
          <Explanation copy={copy} state={s} />
        </div>
      </Card>
      {tabs.length > 0 && (
        <div
          ref={tabRow}
          role="tablist"
          aria-label="Saved information"
          className="mb-4 flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none]"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === active}
              onClick={() => setTab(t.id)}
              className={`h-10 shrink-0 rounded-full border px-4 text-sm font-medium ${
                t.id === active
                  ? "border-royal-600 bg-royal-600 text-white"
                  : "border-ink-300 bg-white text-ink-700"
              }`}
            >
              {t.label}
              {t.count > 0 && ` (${t.count})`}
            </button>
          ))}
        </div>
      )}
      {section?.render({ data, person })}
      {active === "waiting" && <PendingList />}
    </div>
  );
}

function Explanation({ copy, state }) {
  if (copy.loading) return <p>Looking for saved information…</p>;
  if (state.needsLogin)
    return (
      <p>
        Please{" "}
        <a href="/login?next=/offline" className="font-medium text-royal-700 underline">
          log in again
        </a>
        . {state.ops.length > 0 && "Your waiting changes are still here and will be sent after that."}
      </p>
    );
  if (copy.saved)
    return (
      <p>
        Showing what was saved on {fmtDateTime(copy.saved.savedAt)}. It may have changed since. Files,
        messages and notes are not kept here.
      </p>
    );
  return (
    <p>
      {state.on
        ? "There is no saved information yet. It is stored the next time you open the app with a connection."
        : "This page needs an internet connection. To read your lists offline, log in and switch on “Use without internet” in Settings."}
    </p>
  );
}

const PATHS = [
  [/\/tasks/, "tasks"],
  [/\/(appointments|calendar)/, "appointments"],
  [/\/consultations/, "consultations"],
  [/\/document-requests/, "requests"],
  [/\/documents/, "documents"],
  [/\/notifications/, "notifications"],
];
/** The part that belongs to the page the person was trying to open; without one, problems come first. */
function tabFor(from, ops, tabs) {
  const match = PATHS.find(([path]) => path.test(from ?? ""))?.[1];
  if (match && tabs.some((t) => t.id === match)) return match;
  return ops.some((o) => o.state !== "waiting") || (!from && ops.length) ? "waiting" : null;
}
