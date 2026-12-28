import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysInView, isDay, step, weekStart } from "@/lib/calendar";
import { fromIstInput, istInput } from "@/lib/dates";
import { buildIcs } from "@/lib/ics";
import { categoryOf, dueReminder } from "@/lib/notifications";
import { timeOffSchema } from "@/server/modules/availability";
import { isPushEndpoint } from "@/server/push";

const at = (iso) => new Date(iso);

describe("appointment reminders", () => {
  const a = {
    startsAt: at("2027-01-10T10:00:00Z"),
    timeSetAt: at("2027-01-01T00:00:00Z"),
    leads: [1440, 60],
  };
  it("picks the closest lead time that has been reached", () => {
    expect(dueReminder(a, at("2027-01-09T09:59:00Z"))).toBe(null);
    expect(dueReminder(a, at("2027-01-09T10:00:00Z"))).toBe(1440);
    expect(dueReminder(a, at("2027-01-10T08:59:00Z"))).toBe(null); // the day-before one is long overdue
    expect(dueReminder(a, at("2027-01-10T09:00:00Z"))).toBe(60);
    expect(dueReminder(a, at("2027-01-10T10:00:00Z"))).toBe(null); // started
  });
  it("sends nothing for a lead time that had passed when the time was agreed", () => {
    const late = { ...a, timeSetAt: at("2027-01-10T09:10:00Z") };
    expect(dueReminder(late, at("2027-01-10T09:15:00Z"))).toBe(null);
    expect(dueReminder({ ...late, leads: [60, 15] }, at("2027-01-10T09:45:00Z"))).toBe(15);
  });
  it("respects people who want none", () => {
    expect(dueReminder({ ...a, leads: [] }, at("2027-01-10T09:30:00Z"))).toBe(null);
  });
  it("sorts every type into a category", () => {
    expect(categoryOf("reminder.appointment")).toBe("reminders");
    expect(categoryOf("consultation.accept")).toBe("bookings");
    expect(categoryOf("verification.decided")).toBe("other");
  });
});

describe("calendar arithmetic", () => {
  it("shows whole weeks from Monday", () => {
    const jan = daysInView("month", "2027-01-15");
    expect([jan[0], jan.at(-1), jan.length]).toEqual(["2026-12-28", "2027-01-31", 35]);
    const feb = daysInView("month", "2027-02-10");
    expect([feb[0], feb.at(-1), feb.length]).toEqual(["2027-02-01", "2027-02-28", 28]);
    expect(daysInView("week", "2027-01-03")).toHaveLength(7);
    expect(weekStart("2027-01-03")).toBe("2026-12-28"); // a Sunday
  });
  it("moves by month, week and day across year ends", () => {
    expect(step("month", "2027-01-31", 1)).toBe("2027-02-01");
    expect(addMonths("2027-01-15", -1)).toBe("2026-12-01");
    expect(step("week", "2026-12-30", 1)).toBe("2027-01-06");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
  it("rejects dates that do not exist", () => {
    for (const d of ["2027-02-30", "2027-1-1", "x", undefined, "9999-01-01"]) expect(isDay(d)).toBe(false);
    expect(isDay("2027-02-28")).toBe(true);
  });
  it("reads and writes form times as India time wherever the browser is", () => {
    expect(fromIstInput("2027-01-01T10:00").toISOString()).toBe("2027-01-01T04:30:00.000Z");
    expect(istInput("2027-01-01T04:30:00.000Z")).toBe("2027-01-01T10:00");
    expect(fromIstInput("")).toBeUndefined();
  });
});

describe("time off", () => {
  it("covers whole India days, or the times given", () => {
    const whole = timeOffSchema.parse({ from: "2031-03-01", to: "2031-03-02" });
    expect(whole.startsAt.toISOString()).toBe("2031-02-28T18:30:00.000Z");
    expect(whole.endsAt.toISOString()).toBe("2031-03-02T18:30:00.000Z");
    const half = timeOffSchema.parse({ from: "2031-03-01", startTime: "13:00" });
    expect(half.endsAt - half.startsAt).toBe(11 * 3600_000);
  });
  it("rejects periods that are reversed, over, or longer than a year", () => {
    for (const v of [
      { from: "2031-03-02", to: "2031-03-01" },
      { from: "2031-03-01", startTime: "15:00", endTime: "14:00" },
      { from: "2020-01-01" },
      { from: "2031-01-01", to: "2032-06-01" },
      { from: "2031-02-30" },
    ])
      expect(timeOffSchema.safeParse(v).success).toBe(false);
  });
});

describe("calendar file", () => {
  const ics = buildIcs({
    uid: "a@b",
    title: "GST, review; part 1\nATTENDEE:evil",
    startsAt: at("2027-01-01T04:30:00Z"),
    endsAt: at("2027-01-01T05:00:00Z"),
    location: "ऑफिस ".repeat(30),
    updatedAt: at("2026-12-25T00:00:00Z"),
  });
  it("escapes text so it cannot add lines of its own", () => {
    expect(ics).toContain("SUMMARY:GST\\, review\\; part 1\\nATTENDEE:evil");
    expect(ics).not.toMatch(/^ATTENDEE/m);
    expect(ics).toContain("DTSTART:20270101T043000Z\r\n");
  });
  it("keeps every line within 75 bytes", () => {
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, "")).toContain("ऑफिस ".repeat(30).trimEnd());
  });
});

describe("push addresses", () => {
  it("accepts only real push services", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://wns2-bl2p.notify.windows.com/w/?token=x",
      "https://web.push.apple.com/abc",
    ])
      expect(isPushEndpoint(ok)).toBe(true);
    for (const bad of [
      "http://fcm.googleapis.com/x",
      "https://localhost/x",
      "https://169.254.169.254/latest",
      "https://fcm.googleapis.com.evil.com/x",
      "https://evil.com/fcm.googleapis.com",
      "https://fcm.googleapis.com:8443/x",
      "https://user@fcm.googleapis.com/x",
      "https://evilnotify.windows.com/x",
      "nonsense",
    ])
      expect(isPushEndpoint(bad)).toBe(false);
  });
});
