import { describe, it, expect } from "vitest";
import { CATEGORY_IDS, REQUEST_TITLES, requestState, waitsForClient } from "@/lib/documents";
import { canPreview, FILE_TYPES, typeFromName } from "@/lib/file-types";
import { ALLOWED_TYPES } from "@/server/storage/rules";
import { DocumentCategory } from "@/generated/prisma/enums";

describe("document vocabulary", () => {
  it("matches the database and the storage rules", () => {
    expect(CATEGORY_IDS).toEqual(Object.values(DocumentCategory));
    expect(Object.keys(REQUEST_TITLES)).toEqual(CATEGORY_IDS.filter((c) => c !== "OTHER"));
    expect(Object.keys(FILE_TYPES)).toEqual(Object.keys(ALLOWED_TYPES));
  });
  it("works out where a request stands", () => {
    const got = (reviewStatus, deletedAt = null) =>
      requestState({ status: "FULFILLED", fulfilledBy: { reviewStatus, deletedAt } });
    expect(requestState({ status: "OPEN" })).toBe("OPEN");
    expect(["PENDING", "APPROVED", "REJECTED", "NOT_REQUIRED"].map((s) => got(s))).toEqual([
      "SUBMITTED",
      "DOC_APPROVED",
      "REJECTED",
      "FULFILLED",
    ]);
    expect(got("REJECTED", new Date())).toBe("FULFILLED");
    expect(waitsForClient("REJECTED")).toBe(true);
    expect(waitsForClient("SUBMITTED")).toBe(false);
  });
  it("goes by extension and previews only safe types", () => {
    expect(typeFromName("Bank.CSV")).toBe("text/csv");
    expect(typeFromName("scan.JPEG")).toBe("image/jpeg");
    for (const n of ["a.svg", "a.html", "a.docm", "a.pdf.exe", "pdf", ""]) expect(typeFromName(n)).toBeNull();
    expect(canPreview("application/pdf")).toBe(true);
    expect(canPreview("text/csv")).toBe(false);
  });
});
