import { describe, expect, it } from "vitest";
import { formatDays, istDayStart, minToTime, openSlots, timeToMin } from "@/lib/slots";
import { bookingActions } from "@/lib/booking-actions";

// Monday 6 Jan 2031, 00:00 IST
const MON = new Date("2031-01-05T18:30:00Z");
const day = (n) => new Date(+MON + n * 86400_000);
const starts = (o) => openSlots({ busy: [], minutes: 60, ...o }).map((s) => s.startsAt.toISOString());

describe("openSlots", () => {
  const rules = [{ weekday: 1, startMin: 600, endMin: 780 }]; // Mon 10:00-13:00 IST

  it("places weekly hours on the India calendar day", () => {
    expect(starts({ rules, from: MON, to: day(7) })).toEqual([
      "2031-01-06T04:30:00.000Z",
      "2031-01-06T05:30:00.000Z",
      "2031-01-06T06:30:00.000Z",
    ]);
    expect(starts({ rules, from: day(1), to: day(7) })).toEqual([]);
  });
  it("handles hours before 05:30 IST, which fall on the previous UTC day", () => {
    expect(starts({ rules: [{ weekday: 1, startMin: 0, endMin: 60 }], from: MON, to: day(1) })).toEqual([
      "2031-01-05T18:30:00.000Z",
    ]);
  });
  it("drops a trailing part-slot", () => {
    expect(starts({ rules, minutes: 50, from: MON, to: day(1) })).toHaveLength(3);
    expect(starts({ rules, minutes: 120, from: MON, to: day(1) })).toHaveLength(1);
  });
  it("removes slots that touch a busy period, but not back-to-back ones", () => {
    const busy = [{ startsAt: "2031-01-06T05:15:00Z", endsAt: "2031-01-06T05:30:00Z" }];
    expect(starts({ rules, busy, from: MON, to: day(1) })).toEqual([
      "2031-01-06T05:30:00.000Z",
      "2031-01-06T06:30:00.000Z",
    ]);
  });
  it("starts from `from` even in the middle of the day", () => {
    expect(starts({ rules, from: new Date("2031-01-06T05:00:00Z"), to: day(1) })[0]).toBe(
      "2031-01-06T05:30:00.000Z",
    );
  });
  it("day start is stable within a day", () => {
    expect(istDayStart(+MON + 5 * 3600_000)).toBe(+MON);
    expect(istDayStart(+MON - 1)).toBe(+MON - 86400_000);
  });
});

describe("formatting", () => {
  it("collapses runs of weekdays", () => {
    expect(formatDays([1, 2, 3, 4, 5])).toBe("Mon–Fri");
    expect(formatDays([0, 6, 5])).toBe("Fri–Sun");
    expect(formatDays([1, 3])).toBe("Mon, Wed");
    expect(formatDays([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
  });
  it("round-trips times", () => {
    expect(minToTime(605)).toBe("10:05");
    expect(timeToMin("10:05")).toBe(605);
  });
});

describe("bookingActions", () => {
  const now = new Date("2031-01-06T00:00:00Z");
  const names = (b, side) => bookingActions(b, side, now).map((a) => a.action);
  it("offers each side only what it may do", () => {
    const pending = { status: "PENDING", startsAt: "2031-01-07T00:00:00Z", proposedBy: null };
    expect(names(pending, "CLIENT")).toEqual(["PROPOSE_TIME", "CANCEL"]);
    expect(names(pending, "PROFESSIONAL")).toEqual(["ACCEPT", "DECLINE", "PROPOSE_TIME"]);
    const booked = { ...pending, status: "ACCEPTED", proposedBy: "CLIENT" };
    expect(names(booked, "PROFESSIONAL")).toEqual(["ACCEPT_TIME", "DECLINE_TIME", "PROPOSE_TIME", "CANCEL"]);
    expect(names(booked, "CLIENT")).toEqual(["PROPOSE_TIME", "CANCEL"]);
    const past = { status: "ACCEPTED", startsAt: "2031-01-05T00:00:00Z", proposedBy: null };
    expect(names(past, "PROFESSIONAL")).toEqual(["COMPLETE", "NO_SHOW"]);
    expect(names(past, "CLIENT")).toEqual([]);
    expect(names({ ...past, status: "CANCELLED" }, "CLIENT")).toEqual([]);
  });
});
