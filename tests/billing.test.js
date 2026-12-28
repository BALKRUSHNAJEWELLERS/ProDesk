import { describe, it, expect } from "vitest";
import {
  addMonths,
  changeKind,
  endsAt,
  fmtLimit,
  fmtPaise,
  isCurrent,
  nextRenewal,
  planLimits,
} from "@/lib/billing";
import { financialYears } from "@/lib/financial-year";
import { billingEnabled, gateway, requireGateway } from "@/server/billing";

const d = (s) => new Date(`${s}T10:00:00Z`);
const day = (x) => x.toISOString().slice(0, 10);

describe("renewal dates", () => {
  it("stay inside the month and do not drift", () => {
    expect(day(addMonths(d("2027-01-31"), 1))).toBe("2027-02-28");
    expect(day(addMonths(d("2028-01-31"), 1))).toBe("2028-02-29");
    let end = nextRenewal(d("2027-01-31"), d("2027-01-31"), "MONTHLY");
    expect(day(end)).toBe("2027-02-28");
    end = nextRenewal(d("2027-01-31"), end, "MONTHLY");
    expect(day(end)).toBe("2027-03-31"); // not 28 March
    expect(day(nextRenewal(d("2027-01-31"), end, "MONTHLY"))).toBe("2027-04-30");
  });
  it("annual plans renew a year later, also from 29 February", () => {
    expect(day(nextRenewal(d("2028-02-29"), d("2028-02-29"), "ANNUAL"))).toBe("2029-02-28");
    expect(day(nextRenewal(d("2028-02-29"), d("2031-02-28"), "ANNUAL"))).toBe("2032-02-29");
  });
  it("refuses an unknown interval", () => {
    expect(() => nextRenewal(d("2027-01-01"), d("2027-01-01"), "WEEKLY")).toThrow();
  });
});

describe("does a subscription count", () => {
  const paid = { status: "ACTIVE", source: "GATEWAY", currentPeriodEnd: d("2027-03-10") };
  it("a paid plan has a few days of grace, a cancelled or given one ends on its day", () => {
    expect(isCurrent(paid, d("2027-03-16"))).toBe(true);
    expect(isCurrent({ ...paid, status: "PAST_DUE" }, d("2027-03-16"))).toBe(true);
    expect(isCurrent(paid, d("2027-03-18"))).toBe(false);
    expect(isCurrent({ ...paid, cancelAtPeriodEnd: true }, d("2027-03-11"))).toBe(false);
    expect(isCurrent({ ...paid, source: "MANUAL" }, d("2027-03-11"))).toBe(false);
    expect(day(endsAt(paid))).toBe("2027-03-17");
  });
  it("no subscription, an ended one, and one without an end", () => {
    expect(isCurrent(null)).toBe(false);
    expect(isCurrent({ ...paid, status: "EXPIRED" }, d("2027-01-01"))).toBe(false);
    expect(isCurrent({ status: "ACTIVE", source: "MANUAL", currentPeriodEnd: null }, d("2099-01-01"))).toBe(
      true,
    );
  });
});

describe("plans", () => {
  it("rank decides what is an upgrade", () => {
    expect(changeKind({ rank: 0 }, { rank: 10 })).toBe("upgrade");
    expect(changeKind({ rank: 20 }, { rank: 10 })).toBe("downgrade");
    expect(changeKind({ rank: 10, interval: "MONTHLY" }, { rank: 10, interval: "ANNUAL" })).toBe("interval");
    expect(changeKind({ rank: 10, interval: "ANNUAL" }, { rank: 10, interval: "ANNUAL" })).toBeNull();
  });
  it("shows limits and prices", () => {
    expect(planLimits({ maxMembers: 1, maxStorageMb: 1024, maxClients: null })).toEqual({
      members: 1,
      storageMb: 1024,
      clients: null,
    });
    expect(fmtLimit("storageMb", 20480)).toBe("20 GB");
    expect(fmtLimit("storageMb", 0)).toBe("0 MB");
    expect(fmtLimit("clients", null)).toBe("Unlimited");
    expect(fmtPaise(99900)).toBe("₹999");
    expect(fmtPaise(null)).toBe("Not set");
  });
});

describe("billing is off", () => {
  it("there is no payment provider, and everything that needs one refuses", () => {
    expect(gateway()).toBeNull();
    expect(billingEnabled()).toBe(false);
    expect(() => requireGateway()).toThrow("not on sale");
  });
});

describe("financial years", () => {
  it("change on 1 April India time", () => {
    expect(financialYears(new Date("2027-03-31T18:29:00Z"))[0]).toBe("2026-27");
    expect(financialYears(new Date("2027-03-31T18:31:00Z"))[0]).toBe("2027-28");
    expect(financialYears(d("2026-12-26"))).toEqual(["2026-27", "2025-26", "2024-25", "2023-24"]);
    expect(financialYears(d("2099-12-26"))[0]).toBe("2099-00");
  });
});
