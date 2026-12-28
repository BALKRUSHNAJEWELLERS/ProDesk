import { describe, expect, it } from "vitest";
import { z } from "zod";
import { isGstin, maskPan, PAN, panOfGstin } from "@/lib/tax-ids";
import { nextOccurrence } from "@/lib/recurrence";
import { endOfDay, istDate } from "@/lib/dates";
import { mergeChecklist, patchOf } from "@/server/schema";
import { taskPatch } from "@/server/modules/tasks";
import { clientPatch } from "@/server/modules/clients";
import { categoryPatch, offeringPatch, servicePatch } from "@/server/modules/catalogue";
import { appointmentPatch } from "@/server/modules/appointments";
import { templateCreate, templatePatch } from "@/server/modules/workflows";
import { engagementPatch } from "@/server/modules/engagements";
import { starterTemplates } from "@/data/workflow-templates";

describe("tax ids", () => {
  it("checks the GSTIN format and its check digit", () => {
    expect(isGstin("27AAPFU0939F1ZV")).toBe(true);
    expect(isGstin("27AAPFU0939F1ZW")).toBe(false); // wrong check digit
    expect(isGstin("27AAPFU0993F1ZV")).toBe(false); // two digits swapped
    expect(isGstin("27AAPFU0939F1Z")).toBe(false);
  });
  it("reads the PAN inside a GSTIN and masks PANs", () => {
    expect(panOfGstin("27AAPFU0939F1ZV")).toBe("AAPFU0939F");
    expect(PAN.test("AAPFU0939F")).toBe(true);
    expect(PAN.test("AAPFU0939")).toBe(false);
    expect(maskPan("AAPFU0939F")).toBe("••••••939F");
    expect(maskPan(null)).toBeNull();
  });
});

describe("recurrence", () => {
  const series = (rec, first, n) => {
    const anchor = endOfDay(first);
    const out = [];
    for (let d = anchor; out.length < n;) out.push(istDate((d = nextOccurrence(rec, anchor, d))));
    return out;
  };
  it("keeps month-end dates and returns to the 31st", () => {
    expect(series("MONTHLY", "2027-01-31", 4)).toEqual([
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
    ]);
  });
  it("handles every period, leap days and year ends", () => {
    expect(series("WEEKLY", "2026-12-28", 2)).toEqual(["2027-01-04", "2027-01-11"]);
    expect(series("QUARTERLY", "2026-11-30", 2)).toEqual(["2027-02-28", "2027-05-30"]);
    expect(series("HALF_YEARLY", "2026-09-30", 2)).toEqual(["2027-03-30", "2027-09-30"]);
    expect(series("YEARLY", "2028-02-29", 4)).toEqual([
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2032-02-29",
    ]);
  });
  it("keeps the time of day", () => {
    const a = new Date("2027-01-31T20:00:00Z"); // 1 February, 01:30 in India
    expect(nextOccurrence("MONTHLY", a, a).toISOString()).toBe("2027-02-28T20:00:00.000Z");
  });
});

describe("partial updates", () => {
  it("never bring back defaults for fields that were left out", () => {
    for (const s of [
      taskPatch,
      clientPatch,
      categoryPatch,
      servicePatch,
      offeringPatch,
      appointmentPatch,
      templatePatch,
      engagementPatch,
    ])
      expect(s.parse({})).toEqual({});
  });
  it("still validate what is sent", () => {
    const s = patchOf(z.object({ n: z.number().min(1).default(5) }));
    expect(s.parse({ n: 2 })).toEqual({ n: 2 });
    expect(s.safeParse({ n: 0 }).success).toBe(false);
  });
});

it("editing a checklist keeps the ticks of unchanged items", () => {
  const before = [
    { title: "A", done: true },
    { title: "B", done: true },
  ];
  expect(mergeChecklist(["B", "C"], before)).toEqual([
    { title: "B", done: true },
    { title: "C", done: false },
  ]);
});

it("built-in templates are valid and unique", () => {
  for (const { name, description, items } of starterTemplates)
    expect(templateCreate.safeParse({ name, description, items }).success, name).toBe(true);
  expect(new Set(starterTemplates.map((t) => t.key)).size).toBe(starterTemplates.length);
});
