// The starting list of categories and services. Administrators change it later under Admin > Categories.
// `npm run db:catalogue` fills an EMPTY catalogue only, so it can run with every release and never undoes their work.
import "dotenv/config";
import { pathToFileURL } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";

export const categories = [
  {
    slug: "gst-indirect-tax",
    name: "GST & indirect tax",
    description: "Registration, returns, notices and refunds.",
    sortOrder: 1,
  },
  {
    slug: "income-tax",
    name: "Income tax",
    description: "ITR filing, planning, assessments and notices.",
    sortOrder: 2,
  },
  {
    slug: "accounting-bookkeeping",
    name: "Accounting & bookkeeping",
    description: "Books, payroll and MIS reports.",
    sortOrder: 3,
  },
  {
    slug: "business-setup",
    name: "Business setup",
    description: "Company, LLP and proprietorship registration and compliance.",
    sortOrder: 4,
  },
  {
    slug: "audit-assurance",
    name: "Audit & assurance",
    description: "Statutory, tax and internal audits.",
    sortOrder: 5,
  },
  {
    slug: "legal-advisory",
    name: "Legal advisory",
    description: "Information about advocates and legal practice areas.",
    sortOrder: 6,
    listingMode: "INFORMATIONAL",
  },
  {
    slug: "business-advisory",
    name: "Business advisory",
    description: "Business plans, processes and growth.",
    sortOrder: 7,
  },
  {
    slug: "financial-planning",
    name: "Financial planning",
    description: "Personal and business financial plans.",
    sortOrder: 8,
  },
];
export const services = [
  ["gst-indirect-tax", "gst-registration", "GST registration", "Apply for a new GST registration."],
  ["gst-indirect-tax", "gst-returns", "GST return filing", "Monthly and quarterly GST returns."],
  ["income-tax", "itr-filing", "Income tax return filing", "Salaried, business and capital-gains returns."],
  ["income-tax", "tax-planning", "Tax planning", "Plan investments and structure income."],
  ["accounting-bookkeeping", "bookkeeping", "Bookkeeping", "Monthly books and reconciliations."],
  ["accounting-bookkeeping", "payroll", "Payroll processing", "Salary, PF and ESI compliance."],
  [
    "business-setup",
    "company-registration",
    "Private limited company registration",
    "Incorporation with PAN, TAN and bank-ready documents.",
  ],
  [
    "business-setup",
    "llp-registration",
    "LLP registration",
    "Form and register a limited liability partnership.",
  ],
  [
    "business-setup",
    "roc-compliance",
    "ROC annual compliance",
    "Annual filings with the Registrar of Companies.",
  ],
  ["audit-assurance", "tax-audit", "Tax audit", "Audit under section 44AB."],
  ["business-advisory", "business-plan", "Business plan", "Plans and projections for lenders or partners."],
  [
    "financial-planning",
    "financial-plan",
    "Financial plan",
    "A written plan covering goals, cash flow and risk.",
  ],
  ["legal-advisory", "contract-review", "Contract review", "Information on contract drafting and review."],
];

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const added = await db.$transaction(async (tx) => {
      if (await tx.category.count()) return false;
      const id = {};
      for (const c of categories) id[c.slug] = (await tx.category.create({ data: c })).id;
      await tx.service.createMany({
        data: services.map(([category, slug, name, summary]) => ({
          categoryId: id[category],
          slug,
          name,
          summary,
        })),
      });
      return true;
    });
    console.log(added ? "Categories and services added." : "The catalogue already exists. Nothing changed.");
  } finally {
    await db.$disconnect();
  }
}
