"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { api } from "@/lib/api-client";
import { fmtDateTime } from "@/lib/format";

const EVERY_MS = 5_000;
const byTime = (a, b) => new Date(a.createdAt) - new Date(b.createdAt) || a.id.localeCompare(b.id);
/** Adds messages without duplicates. Returns the same array when nothing is new, so nothing re-renders. */
const merge = (old, more) => {
  const ids = new Set(old.map((m) => m.id));
  const fresh = more.filter((m) => !ids.has(m.id));
  return fresh.length ? [...old, ...fresh].sort(byTime) : old;
};

/**
 * One conversation that stays up to date while it is open. `endpoint` is the conversation's API address; the
 * page passes `key={id}` so switching conversations starts afresh.
 */
export function ChatThread({ title, subject, initial, meId, endpoint, workspaceId, canWrite = true }) {
  const router = useRouter();
  const [messages, setMessages] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [text, setText] = useState("");
  const [state, setState] = useState({ busy: false, error: null });
  const box = useRef(null);
  const atEnd = useRef(true);
  const lastRead = useRef(null);
  const newest = messages.at(-1);

  // Keep the newest message in view, unless the reader has scrolled up
  useLayoutEffect(() => {
    if (atEnd.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [messages]);

  const markRead = useCallback(async () => {
    if (!newest || lastRead.current === newest.id || document.visibilityState !== "visible") return;
    lastRead.current = newest.id;
    try {
      await api(`${endpoint}/read`, {
        method: "POST",
        body: { messageId: newest.id },
        workspaceId,
        background: true,
      });
      router.refresh(); // unread marks in the list and the header
    } catch {
      lastRead.current = null;
    }
  }, [newest, endpoint, workspaceId, router]);
  useEffect(() => {
    markRead();
    document.addEventListener("visibilitychange", markRead);
    return () => document.removeEventListener("visibilitychange", markRead);
  }, [markRead]);

  useEffect(() => {
    let timer,
      stopped = false;
    async function poll() {
      clearTimeout(timer);
      if (document.visibilityState === "visible")
        try {
          const r = await api(`${endpoint}/messages?limit=30`, { workspaceId, background: true });
          if (!stopped) setMessages((old) => merge(old, r.items));
        } catch (e) {
          if ([401, 403, 404].includes(e.status)) return;
        }
      if (!stopped) timer = setTimeout(poll, EVERY_MS);
    }
    timer = setTimeout(poll, EVERY_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [endpoint, workspaceId]);

  async function earlier() {
    const el = box.current;
    const fromEnd = el.scrollHeight - el.scrollTop;
    atEnd.current = false;
    try {
      const r = await api(`${endpoint}/messages?limit=30&cursor=${cursor}`, { workspaceId });
      setMessages((old) => merge(old, r.items));
      setCursor(r.nextCursor);
      requestAnimationFrame(() => (el.scrollTop = el.scrollHeight - fromEnd)); // stay at the same message
    } catch (e) {
      setState({ busy: false, error: e.message });
    }
  }

  async function send(e) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || state.busy) return;
    setState({ busy: true, error: null });
    try {
      const { message } = await api(`${endpoint}/messages`, { method: "POST", body: { body }, workspaceId });
      atEnd.current = true;
      setMessages((old) => merge(old, [{ ...message, sender: { name: "You" } }]));
      setText("");
      setState({ busy: false, error: null });
    } catch (err) {
      setState({ busy: false, error: err.message }); // the text stays, so nothing typed is lost
    }
  }

  return (
    <Card className="flex min-w-0 flex-col">
      <CardHeader title={title} description={subject} />
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="h-[min(28rem,55dvh)] overflow-y-auto p-5"
        tabIndex={0}
        role="log"
        aria-label={`Messages with ${title}`}
      >
        {cursor && (
          <p className="mb-4 text-center">
            <Button type="button" variant="ghost" size="sm" onClick={earlier}>
              Show earlier messages
            </Button>
          </p>
        )}
        <ul className="space-y-3">
          {messages.map((m) => {
            const mine = m.senderId === meId;
            return (
              <li key={m.id} className={`flex ${mine ? "justify-end" : ""}`}>
                <div
                  className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${mine ? "bg-royal-600 text-white" : "bg-ink-100"}`}
                >
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.body}</p>
                  <p className={`mt-1 text-xs ${mine ? "text-sky-200" : "text-ink-500"}`}>
                    {mine ? "You" : m.sender.name} · {fmtDateTime(m.createdAt)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {canWrite && (
        <form method="post" onSubmit={send} className="space-y-2 border-t border-ink-100 p-4">
          <div className="flex items-end gap-2">
            <Textarea
              aria-label="Your message"
              placeholder="Write a message"
              className="min-h-11"
              rows={2}
              maxLength={5000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
              }}
            />
            <Button type="submit" disabled={state.busy || !text.trim()} aria-label="Send">
              <Send className="size-4" aria-hidden />
              <span className="hidden sm:inline">{state.busy ? "Sending…" : "Send"}</span>
            </Button>
          </div>
          {state.error && (
            <p role="alert" className="text-sm text-danger">
              {state.error}
            </p>
          )}
        </form>
      )}
    </Card>
  );
}
