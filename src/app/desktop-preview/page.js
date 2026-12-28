import {
  LayoutDashboard,
  Users,
  FileText,
  ListChecks,
  CalendarDays,
  Settings,
  Search,
  Minus,
  Square,
  X,
  Wifi,
  FolderOpen,
} from "lucide-react";
import { LogoMark } from "@/components/layout/Logo";
import { Badge } from "@/components/ui/Badge";
import { Avatar } from "@/components/ui/Extras";
import { clients, tasks, documents } from "@/data/sample";

export const metadata = { title: "Desktop preview", robots: { index: false } };
const nav = [
  [LayoutDashboard, "Dashboard"],
  [Users, "Clients", true],
  [FileText, "Documents"],
  [ListChecks, "Tasks"],
  [CalendarDays, "Calendar"],
  [Settings, "Settings"],
];

// Static mock of the Windows desktop shell. In the real app this chrome is native (Electron);
// the content area is the same web UI as /pro.
export default function DesktopPreview() {
  const c = clients[0];
  return (
    <main className="min-h-dvh bg-ink-200 p-3 md:p-8">
      <p className="mx-auto mb-3 max-w-6xl text-xs text-ink-700">
        <strong>Prototype:</strong> mock of the planned Windows desktop interface (denser, keyboard-first).
        Sample data; nothing is functional.
      </p>
      <div className="mx-auto flex h-[40rem] max-w-6xl flex-col overflow-hidden rounded-xl border border-ink-300 bg-white shadow-2xl">
        {/* title bar */}
        <div className="flex h-9 items-center gap-2 bg-navy-950 pl-3 text-xs text-sky-200">
          <LogoMark className="size-4" /> <span>ProDesk, Sharma Traders</span>
          <div className="mx-auto flex w-80 items-center gap-2 rounded-md bg-navy-800 px-2 py-1 text-sky-300">
            <Search className="size-3.5" aria-hidden />
            Search or run command <kbd className="ml-auto rounded bg-navy-700 px-1">Ctrl K</kbd>
          </div>
          <div className="flex h-full">
            {[Minus, Square, X].map((I, i) => (
              <span
                key={i}
                className={`grid w-11 place-items-center ${i === 2 ? "hover:bg-danger" : "hover:bg-navy-800"}`}
              >
                <I className="size-3.5" aria-hidden />
              </span>
            ))}
          </div>
        </div>
        <div className="flex min-h-0 flex-1">
          {/* sidebar */}
          <aside className="flex w-48 shrink-0 flex-col bg-navy-900 p-2 text-sm">
            <ul className="space-y-0.5">
              {nav.map(([I, l, a]) => (
                <li
                  key={l}
                  className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 ${a ? "bg-royal-600 text-white" : "text-sky-200"}`}
                >
                  <I className="size-4" aria-hidden />
                  {l}
                </li>
              ))}
            </ul>
            <div className="mt-auto flex items-center gap-2 border-t border-navy-700 p-2 text-xs text-sky-200">
              <Avatar name="Asha Verma" size="size-7" />
              Asha Verma
            </div>
          </aside>
          {/* master list */}
          <section className="flex w-72 shrink-0 flex-col border-r border-ink-200">
            <div className="flex items-center justify-between border-b border-ink-100 px-3 py-2">
              <h2 className="font-sans text-sm font-semibold">
                Clients <span className="font-normal text-ink-500">({clients.length})</span>
              </h2>
              <span className="rounded bg-royal-600 px-2 py-0.5 text-xs text-white">+ New</span>
            </div>
            <ul className="flex-1 divide-y divide-ink-100 overflow-auto text-sm">
              {clients.map((x, i) => (
                <li
                  key={x.id}
                  className={`flex items-center gap-2 px-3 py-2.5 ${i === 0 ? "bg-sky-100" : ""}`}
                >
                  <Avatar name={x.name} size="size-8" />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{x.name}</p>
                    <p className="truncate text-xs text-ink-500">
                      {x.type} · due {x.due}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          {/* detail */}
          <section className="flex min-w-0 flex-1 flex-col overflow-auto bg-sky-50 p-5 text-sm">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-2xl">{c.name}</h1>
                <p className="text-ink-500">
                  {c.type} · {c.contact}
                </p>
              </div>
              <Badge tone="info">{c.status}</Badge>
            </div>
            <div className="mt-4 flex gap-1 border-b border-ink-200 text-sm">
              {["Overview", "Tasks", "Documents", "Notes", "Activity"].map((t, i) => (
                <span
                  key={t}
                  className={`px-3 py-2 ${i === 0 ? "border-b-2 border-royal-600 font-medium text-royal-700" : "text-ink-500"}`}
                >
                  {t}
                </span>
              ))}
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="rounded-lg border border-ink-200 bg-white p-3">
                <h3 className="mb-2 font-sans text-sm font-semibold">Open tasks</h3>
                <ul className="space-y-1.5">
                  {tasks.slice(0, 2).map((t) => (
                    <li key={t.id} className="flex justify-between">
                      <span>{t.title}</span>
                      <span className="text-xs text-ink-500">{t.due}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-dashed border-royal-500 bg-sky-100 p-3 text-center text-ink-700">
                <FolderOpen className="mx-auto size-6 text-royal-600" aria-hidden />
                <p className="mt-1 font-medium">Drop files here to upload</p>
                <p className="text-xs">Native drag-and-drop from Explorer (desktop only)</p>
              </div>
              <div className="rounded-lg border border-ink-200 bg-white p-3 lg:col-span-2">
                <h3 className="mb-2 font-sans text-sm font-semibold">Recent documents</h3>
                <ul className="space-y-1.5">
                  {documents.map((d) => (
                    <li key={d.id} className="flex justify-between">
                      <span>{d.name}</span>
                      <span className="text-xs text-ink-500">{d.updated}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>
        {/* status bar */}
        <div className="flex h-6 items-center gap-4 bg-navy-900 px-3 text-[11px] text-sky-200">
          <span className="inline-flex items-center gap-1">
            <Wifi className="size-3" aria-hidden />
            Online · synced 2 min ago
          </span>
          <span>0 pending changes</span>
          <span className="ml-auto">v0.1.0 (prototype)</span>
        </div>
      </div>
    </main>
  );
}
