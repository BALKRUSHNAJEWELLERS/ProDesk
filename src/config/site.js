// Single source of truth for brand. Rename here only.
export const site = {
  name: "ProDesk",
  tagline: "Find a verified professional. Run your practice in one place.",
  description:
    "A trusted marketplace for CAs, accountants, advocates, tax consultants and company secretaries, with office-management software built in.",
};

// The one list of professions. ids match the Profession enum in prisma/schema.prisma.
// needsRegistration: a regulator (or tax authority) issues a number, asked for at sign-up.
// informational: professional-conduct rules restrict advertising and soliciting work, so no fee is published
//   and the profession is left out of the open service-request board. See docs/06-decisions.md.
export const professions = [
  {
    id: "CHARTERED_ACCOUNTANT",
    label: "Chartered Accountant",
    plural: "Chartered Accountants",
    needsRegistration: true,
  },
  { id: "ACCOUNTANT", label: "Accountant", plural: "Accountants" },
  { id: "ADVOCATE", label: "Advocate", plural: "Advocates", needsRegistration: true, informational: true },
  { id: "LAWYER", label: "Lawyer", plural: "Lawyers", needsRegistration: true, informational: true },
  { id: "TAX_CONSULTANT", label: "Tax Consultant", plural: "Tax Consultants" },
  {
    id: "COMPANY_SECRETARY",
    label: "Company Secretary",
    plural: "Company Secretaries",
    needsRegistration: true,
  },
  { id: "BUSINESS_CONSULTANT", label: "Business Consultant", plural: "Business Consultants" },
  {
    id: "FINANCIAL_ADVISOR",
    label: "Financial Advisor",
    plural: "Financial Advisors",
    needsRegistration: true,
  },
  { id: "OTHER_PROFESSIONAL", label: "Other Professional", plural: "Other Professionals" },
];
export const PROFESSION_IDS = professions.map((p) => p.id);
export const needsRegistration = (id) => professions.some((p) => p.id === id && p.needsRegistration);
export const isInformational = (id) => professions.some((p) => p.id === id && p.informational);

/** Absolute site origin for canonical URLs, sitemap and Open Graph. Set APP_URL in production. */
export const siteUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
