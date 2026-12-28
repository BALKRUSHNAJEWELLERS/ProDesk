import {
  BadgePercent,
  BookOpen,
  BriefcaseBusiness,
  Building2,
  Calculator,
  CalendarCheck,
  ClipboardCheck,
  FilePenLine,
  FileSearch,
  FileText,
  Handshake,
  Landmark,
  Lightbulb,
  PiggyBank,
  Presentation,
  ReceiptIndianRupee,
  Scale,
  Store,
  Target,
  Wallet,
} from "lucide-react";

const categories = {
  "gst-indirect-tax": BadgePercent,
  "income-tax": ReceiptIndianRupee,
  "accounting-bookkeeping": Calculator,
  "business-setup": Building2,
  "audit-assurance": ClipboardCheck,
  "legal-advisory": Scale,
  "business-advisory": Lightbulb,
  "financial-planning": PiggyBank,
};
const services = {
  "gst-registration": Store,
  "gst-returns": BadgePercent,
  "itr-filing": FileText,
  "tax-planning": ReceiptIndianRupee,
  bookkeeping: BookOpen,
  payroll: Wallet,
  "company-registration": Landmark,
  "llp-registration": Handshake,
  "roc-compliance": CalendarCheck,
  "tax-audit": FileSearch,
  "business-plan": Presentation,
  "financial-plan": Target,
  "contract-review": FilePenLine,
};

/** Administrators can add categories and services: one without its own icon gets its category's, or a briefcase. */
export const categoryIcon = (slug) => categories[slug] ?? BriefcaseBusiness;
export const serviceIcon = (slug, categorySlug) => services[slug] ?? categoryIcon(categorySlug);
