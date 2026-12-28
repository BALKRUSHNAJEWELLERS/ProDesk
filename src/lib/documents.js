// Document vocabulary shared by the API, the pages and the browser. Mirrors the enums in prisma/schema.prisma.
export const DOCUMENT_CATEGORIES = [
  ["PAN", "PAN"],
  ["AADHAAR", "Aadhaar"],
  ["BANK_STATEMENT", "Bank statements"],
  ["GST", "GST"],
  ["BUSINESS_REGISTRATION", "Business registration"],
  ["INVOICE", "Invoices"],
  ["TAX", "Tax documents"],
  ["LEGAL", "Legal documents"],
  ["FINANCIAL_STATEMENT", "Financial statements"],
  ["OTHER", "Other"],
];
export const CATEGORY_IDS = DOCUMENT_CATEGORIES.map(([id]) => id);
export const categoryLabel = (id) => DOCUMENT_CATEGORIES.find(([c]) => c === id)?.[1] ?? "Other";

export const REVIEW_STATUSES = [
  ["PENDING", "To review"],
  ["APPROVED", "Approved"],
  ["REJECTED", "Rejected"],
  ["NOT_REQUIRED", "No review needed"],
];

/**
 * Where a document request really stands. The stored status says whether a file has arrived; the review of
 * that file decides the rest. OPEN and REJECTED both wait for the client.
 */
export function requestState({ status, fulfilledBy: doc }) {
  if (status !== "FULFILLED" || !doc || doc.deletedAt) return status;
  return { PENDING: "SUBMITTED", APPROVED: "DOC_APPROVED", REJECTED: "REJECTED" }[doc.reviewStatus] ?? status;
}
export const waitsForClient = (state) => state === "OPEN" || state === "REJECTED";

/** What to ask for, per category. Aadhaar: only a masked copy, see docs/06-decisions.md. */
export const REQUEST_TITLES = {
  PAN: "PAN card",
  AADHAAR: "Aadhaar card (masked copy, last four digits only)",
  BANK_STATEMENT: "Bank statements",
  GST: "GST documents",
  BUSINESS_REGISTRATION: "Business registration certificate",
  INVOICE: "Invoices",
  TAX: "Tax documents",
  LEGAL: "Legal documents",
  FINANCIAL_STATEMENT: "Financial statements",
};
